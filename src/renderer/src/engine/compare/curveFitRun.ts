/**
 * A dose–response curve fit as a comparison (runCurveFit / curveFitSteps): per numerator slice
 * one curve per gene over the curve's axis, fitted on ratios to the control (curveFit.ts), with
 * CurveCurator's relevance score and target–decoy FDR; the fits handed out as batches so a
 * driver can run them here or over the worker pool. Also whether a control is a baseline for the
 * curve's axis.
 */
import { condValue, finaliseCompare, numValue, type RawStatRow, setCond } from './compare'
import { NO_PROGRESS, type ProgressTracker } from '../runtime/progress'
import {
  axisMapFor,
  type AxisModel,
  axisModelFor,
  baseLevelOf,
  toX,
  treatedLevel,
  withZero
} from '../curves/axisModel'
import {
  applyCurveFdr,
  curveGroupKey,
  type DecoyCurve,
  decoyFits,
  decoyInputs,
  type TargetCurve
} from '../curves/curveFdr'
import { classifyCompareRow, curveModel } from '../curves/curveRelevance'
import { type CurveFit, DESCRIBE_Q, fitCurve, interpolationGrid } from '../curves/curveFit'
import { benjaminiHochberg, DEFAULT_THRESHOLD, type ThresholdConfig } from '../stats/stats'
import {
  type CompareInput,
  type CompareResultRow,
  type ConditionKey,
  numericConds,
  type StandardRow
} from '../types'
import { baselineText, selectorMatch } from './compareSelectors'
import type { CompareTableResult } from './direct'
import { compareSlices } from './compareExplicit'

/**
 * Whether a curve fit's control rows are a baseline for its axis — the curve's starting point. A
 * curve against one reference (dose) starts at no treatment, so every control sample must be
 * untreated (dose 0 / absent: the vehicle). A curve against a matched control — its own first
 * point (time's t₀, a TPP series' lowest temperature) — starts at the control's level of the axis
 * or at the vehicle, so a control sample may be either. Any other control (another compound at a
 * dose) is a background treatment: valid only when the curve's compound is titrated on top of it.
 * `model`: the curve's axis model (absent = the axis's preset; see axisModel.ts).
 */
export function controlIsBaseline(
  controlRows: StandardRow[],
  axis: ConditionKey,
  model: AxisModel = axisModelFor(axis)
): boolean {
  const none = (v: number | null): boolean => !(v != null && v > 0)
  const matched = model.baseline === 'matched'
  const base = baseLevelOf(controlRows.map((r) => numValue(r, axis)))
  const atBase = (v: number | null): boolean => none(v) || v === base
  return controlRows.every(
    (r) => none(numValue(r, 'dose')) || (matched && atBase(numValue(r, axis)))
  )
}

/** controlIsBaseline for a curve fit's configuration: its control is the `den` selection. */
export function curveControlIsBaseline(
  input: Pick<CompareInput, 'rows' | 'den' | 'activeConditions' | 'axisModel' | 'axisBaseline'> & {
    curveAxis: ConditionKey
  }
): boolean {
  const ctl = input.rows.filter((r) => selectorMatch(input.den, r, input.activeConditions))
  return controlIsBaseline(
    ctl,
    input.curveAxis,
    axisModelFor(input.curveAxis, input.axisModel, undefined, undefined, input.axisBaseline)
  )
}

/**
 * Dose–response curve fit (CurveCurator; see curveFit.ts): per numerator group, one curve per
 * gene over `curveAxis`. The response is each value's RATIO to the gene's mean in the denominator
 * slice (the control), on the linear values — CurveCurator's definition, whatever scale Clean data
 * presents. Levels of the axis at or below 0 aren't doses on a log axis and are left out (the
 * control is the curve's x = −∞). The row's log2FC is the curve fold change, its p the
 * recalibrated F-test; both then go through the usual FDR and threshold calls.
 */
/** A batch of curves to fit (each its treated points' log₁₀ doses and ratios) — what curveFitSteps
 *  hands out, and gets back fitted in the same order. */
export type FitBatch = Array<{
  x: number[]
  y: number[]
  grid?: number[]
  x0?: number
  /** the control among the curve's levels (a baseline picked above its lowest: dose 100) */
  among?: boolean
}>

/** Run a step generator to the end, answering each batch it yields. */
export function driveSync<Q, A, R>(gen: Generator<Q, R, A>, answer: (q: Q) => A): R {
  let r = gen.next()
  while (!r.done) r = gen.next(answer(r.value))
  return r.value
}
/** driveSync with an asynchronous answer (the worker pool). */
export async function driveAsync<Q, A, R>(
  gen: Generator<Q, R, A>,
  answer: (q: Q) => Promise<A>
): Promise<R> {
  let r = gen.next()
  while (!r.done) r = gen.next(await answer(r.value))
  return r.value
}

/** Fit a batch here, one curve after another. */
export const fitBatch = (batch: FitBatch): Array<CurveFit | null> =>
  batch.map((c) => fitCurve(c.x, c.y, c.grid, c.x0, c.among))

export function runCurveFit(
  input: CompareInput & { curveAxis: ConditionKey },
  progress: ProgressTracker = NO_PROGRESS
): CompareTableResult {
  // the fits one by one, each counted (progress)
  return driveSync(curveFitSteps(input, progress), (b) =>
    b.map((c) => {
      const f = fitCurve(c.x, c.y, c.grid, c.x0, c.among)
      progress.add(1)
      return f
    })
  )
}

/** runCurveFit as steps: the comparison's set-up and bookkeeping here, the curve fits — every
 *  slice's real curves, then its decoys — handed out as batches (FitBatch) to be fitted wherever
 *  the driver likes (one by one, or shared out over the worker pool). The fits are pure, so either
 *  way the result is the same. */
export function* curveFitSteps(
  input: CompareInput & { curveAxis: ConditionKey },
  progress: ProgressTracker = NO_PROGRESS
): Generator<FitBatch, CompareTableResult, Array<CurveFit | null>> {
  const threshold: ThresholdConfig = input.threshold ?? { ...DEFAULT_THRESHOLD, statType: 'pQ' }
  const axis = input.curveAxis
  const { slices, comparisons, cmpCond, contextDims } = compareSlices(input)
  // progress: every slice's curves and as many decoys (the drivers count them as they're fitted)
  progress.stage('Fitting curves and their decoys')
  progress.plan(2 * slices.reduce((a, sl) => a + new Set(sl.grp.map((r) => r.uniqID)).size, 0))
  // The axis's model (confirmed, else detected, else the preset's): x is log₁₀ of the level, or the
  // level in steps on a linear axis. The control at −∞ against one reference (CurveCurator's); a
  // matched baseline — the curve's own first point (t₀, the lowest temperature) — a real point at
  // its level (the lowest the control sits at), the curves' midpoints at or after it.
  const levels = new Set<number>()
  for (const sl of slices)
    for (const r of sl.grp) {
      const v = numValue(r, axis)
      if (v != null) levels.add(v)
    }
  const model = axisModelFor(
    axis,
    input.axisModel,
    input.axisScale,
    [...levels],
    input.axisBaseline
  )
  const { scale } = model
  const treatedLevels = [...levels].filter((v) => treatedLevel(scale, v))
  const matched = model.baseline === 'matched'
  const b = baseLevelOf(slices.flatMap((sl) => sl.denSlice.map((r) => numValue(r, axis))))
  const base0 = matched && treatedLevels.every((v) => b < v) ? b : 0
  const map = axisMapFor(model, treatedLevels, base0)
  const x0 = matched ? toX(map, base0) : -Infinity
  const linear = scale === 'linear' ? { scale: 'linear' as const, step: map.step } : null
  const offset = map.offset ? { timeOffset: map.offset } : null
  const raw: RawStatRow[] = []
  const fits: Array<CompareResultRow['curve']> = []
  // Per slice: its decoys, and the index of its first result row (whose group key they file under).
  const sliceDecoys: Array<{ first: number; decoys: DecoyCurve[] }> = []
  for (let si = 0; si < slices.length; si++) {
    const { grp, denSlice, label, rep } = slices[si]
    // The control's mean per gene (the ratio's denominator), and its samples (for the QC).
    const ctrl = new Map<
      string,
      { sum: number; n: number; v: number[]; rep: Array<number | null> }
    >()
    for (const r of denSlice) {
      if (r.value == null || !Number.isFinite(r.value)) continue
      const c = ctrl.get(r.uniqID) ?? { sum: 0, n: 0, v: [], rep: [] }
      c.sum += r.value
      c.n++
      c.v.push(r.value)
      c.rep.push(r.rep ?? null)
      ctrl.set(r.uniqID, c)
    }
    // The baseline picked among the curve's levels (dose 100: a level below it, dose 0 too): every
    // level against the control there — those below it points like the rest (a log axis's 0
    // placed a step below its lowest), the control's ratio 1 a point at its own level.
    const ctlAt = new Set(denSlice.map((r) => numValue(r, axis) ?? 0))
    const pin = ctlAt.size === 1 ? [...ctlAt][0] : null
    const among = pin != null && grp.some((r) => (numValue(r, axis) ?? 0) < pin)
    const sMap = among ? withZero(map, [...levels, pin!]) : map
    const sx0 = among ? toX(sMap, pin!) : x0
    const sliceX0 = among ? { x0: sx0, among: true } : matched ? { x0 } : null
    // Each gene's treated points: x (log₁₀ dose) and ratio to the control.
    const pts = new Map<string, { x: number[]; y: number[]; rep: Array<number | null> }>()
    for (const r of grp) {
      const dose = among ? (numValue(r, axis) ?? 0) : numValue(r, axis)
      const c = ctrl.get(r.uniqID)
      const point = among ? dose !== pin : treatedLevel(scale, dose)
      if (!point || dose == null || !c || r.value == null) continue
      const base = c.sum / c.n
      if (!(base > 0)) continue
      let p = pts.get(r.uniqID)
      if (!p) pts.set(r.uniqID, (p = { x: [], y: [], rep: [] }))
      p.rep.push(r.rep ?? null)
      p.x.push(toX(sMap, dose))
      p.y.push(r.value / base)
    }
    const first = raw.length
    const targets: TargetCurve[] = []
    const genes = [...pts]
    // CurveCurator's interpolation, if asked for: one grid from every dose the slice tested.
    const grid = input.interpolation ? interpolationGrid(genes.flatMap(([, p]) => p.x)) : undefined
    const sliceFits: Array<CurveFit | null> = yield genes.map(([, p]) => ({
      x: p.x,
      y: p.y,
      grid,
      ...sliceX0
    }))
    for (let gi = 0; gi < genes.length; gi++) {
      const [uniqID, p] = genes[gi]
      const fit = sliceFits[gi]
      if (!fit) continue
      targets.push({ doseX: p.x, ratios: p.y, fit })
      const { log2FC, pVal, ...curve } = fit
      const row: RawStatRow = {
        uniqID,
        cmp_cond: cmpCond,
        comparison: label,
        mean1: NaN,
        mean2: NaN,
        sd1: NaN,
        sd2: NaN,
        log2FC,
        pVal,
        fcSE: NaN
      }
      for (const c of contextDims) setCond(row, c, condValue(rep, c))
      raw.push(row)
      // The measured points too (log₁₀ dose, ratio to the control, replicate), for drawing a
      // gene's curve and the per-sample QC; and the control samples' own ratios.
      const c = ctrl.get(uniqID)!
      const base = c.sum / c.n
      fits.push({
        ...curve,
        axis,
        ...linear,
        ...offset,
        baseline: baselineText(denSlice, grp, numericConds(input.numericConditions)),
        x: p.x,
        y: p.y,
        rep: p.rep,
        cy: c.v.map((v) => v / base),
        crep: c.rep
      })
    }
    // CurveCurator's null: one decoy per curve, on this slice's dose layout (the fullest curve's
    // points) and its usual number of control samples.
    if (targets.length) {
      let layout: number[] = []
      for (const p of pts.values()) if (p.x.length > layout.length) layout = p.x
      const nCtrl = new Map<number, number>()
      for (const c of ctrl.values()) nCtrl.set(c.n, (nCtrl.get(c.n) ?? 0) + 1)
      let nControls = 1
      let most = 0
      for (const [k, v] of nCtrl) if (v > most) [nControls, most] = [k, v]
      // fitted as the real curves — interpolated too, when they are (as CurveCurator does)
      const decoyFitted: Array<CurveFit | null> = yield decoyInputs(
        targets,
        layout,
        nControls,
        si + 1
      ).map((c) => ({ ...c, grid, ...sliceX0 }))
      sliceDecoys.push({ first, decoys: decoyFits(decoyFitted) })
    }
  }
  // Responders only: a curve beyond DESCRIBE_Q (BH over the run's raw p — fixed at run time, so a
  // later threshold edit still finds its calls described) keeps its test but not its description.
  const q = input.describeAll === false ? benjaminiHochberg(raw.map((r) => r.pVal)) : null
  const finals = finaliseCompare(raw, threshold).map((r, i) => ({
    ...r,
    curve: q && !(q[i] <= DESCRIBE_Q) ? { ...fits[i]!, described: false as const } : fits[i]
  }))
  const decoys: Record<string, DecoyCurve[]> = {}
  for (const { first, decoys: d } of sliceDecoys) decoys[curveGroupKey(finals[first])] = d
  // CurveCurator's calls need each row's curve, and by FDR its decoy q — so they come last.
  const withQ = applyCurveFdr(finals, decoys, threshold)
  // Under any other threshold the calls stand as finaliseCompare made them (before the curves were
  // attached) — but every curve still gets its final model (4PL, or M0 where flat isn't rejected).
  const rows =
    threshold.type === 'curvecurator'
      ? withQ.rows.map((r) => ({ ...r, ...classifyCompareRow(r, threshold) }))
      : withQ.rows.map((r) => (r.curve ? { ...r, model: curveModel(r, threshold) } : r))
  const fdr = withQ.fdr
  return {
    rows,
    comparisons,
    threshold,
    decoys,
    ...(fdr != null ? { curveFdr: fdr } : null),
    ...(withQ.alphas ? { ccAlpha: withQ.alphas } : null)
  }
}
