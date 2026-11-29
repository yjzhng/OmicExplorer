/**
 * Curve fit by the response surface method: the spline detector (splineFit.ts) turned into the app's
 * comparison table. Over one axis (dose or time) one row per curve — gene × compound × context, as
 * the CurveCurator method's rows; over dose × time one row per surface — gene × compound ×
 * context, tested once. Each row carries the standard columns (log2FC = the fitted peak, pP = the
 * moderated F's p, pQ = its q: BH × Storey's π₀ over the run), so the table, the volcano and the
 * threshold's calls work as for any comparison, and its fit in `rs`: the levels, the spline, and —
 * for curves within the describe cutoff — the 4PL description.
 */
import { NO_PROGRESS, type ProgressTracker } from '../runtime/progress'
import { finaliseCompare, type RawStatRow, setCond } from '../compare/compare'
import type { CompareInput, CompareResultRow, ConditionKey, ResponseFit } from '../types'
import { descPeakOf } from './modelView'
import { applyCurveFdr, curveGroupKey, type DecoyCurve } from './curveFdr'
import { classifyCompareRow } from './curveRelevance'
import { DESCRIBE_Q } from './curveFit'
import type { CompareTableResult } from '../compare/direct'
import { driveSync } from '../compare/curveFitRun'
import type { SurfaceMethod } from './splineDescribe'
import type { SliceStat } from './sliceShift'
import type { SplineRow } from './splineFit'
import { DEFAULT_THRESHOLD, type ThresholdConfig, thresholdLabel } from '../stats/stats'
import { fitJointBatch, type JointBatch, type JointFit } from './surfaceJoint'
import {
  fitOf,
  oneAxisPart,
  planDetect,
  surfaceDescribeOf,
  surfaceParts,
  surfacePlanOf
} from './responseParts'
import { scoreJoint4pl } from './responseJoint4pl'

/** The response surface method's default call: the hyperbolic boundary on q — P asymptote
 *  q = 5%, FC asymptote |peak log₂FC| = 0.5 (stored s0 = −0.5), b = 1. */
export const RESPONSE_THRESHOLD: ThresholdConfig = {
  ...DEFAULT_THRESHOLD,
  type: 'non-linear',
  statType: 'pQ',
  statMin: -Math.log10(0.05),
  b: 1,
  s0: -0.5,
  fcLow: -0.5,
  fcHigh: 0.5
}

export { DESCRIBE_Q }

export interface ResponseInput extends Omit<CompareInput, 'curveAxis'> {
  /** the curve's axis, or 'surface' for one two-axis surface per gene × compound */
  curveAxis: ConditionKey | 'surface'
  /** surfaces: the two numeric conditions — the first runs from the vehicle (dose), the vehicle is
   *  measured at levels of the second (time). Absent: dose × time. */
  surfacePair?: [ConditionKey, ConditionKey]
  /** surfaces: describe slice by slice (default) or by one joint model */
  surfaceDescription?: SurfaceMethod
  /** surfaces: detect with the spline surface (default) or with the 4PL surface — the joint model
   *  vs flat, its adjusted F (see scoreJoint4pl) */
  detector?: 'spline' | '4pl'
  /** surfaces: what the fit is for — capture the response's shape (default: the surface against
   *  flat, described by the joint model) or test response changes (the curves along the response
   *  axis compared across the other: runSliceShift, described slice by slice) */
  intent?: 'shape' | 'changes'
  /** test response changes: the axis the curves run along, as the user picked it (required) */
  responseAxis?: ConditionKey
  /** test response changes with a 4PL along the response axis: the F's null — the adjusted F
   *  (default) or NPARC's df */
  changesStat?: SliceStat
}

export function runResponseSurface(
  input: ResponseInput,
  progress: ProgressTracker = NO_PROGRESS
): CompareTableResult {
  // the joint fits one by one, each counted (progress)
  return driveSync(responseSurfaceSteps(input, progress), (b) =>
    b.map((j) => {
      const f = fitJointBatch([j])[0]
      progress.add(1)
      return f
    })
  )
}

/** runResponseSurface as steps: the 4PL surface detector's fits (its surfaces', then its decoys')
 *  handed out as batches (JointBatch) to be fitted wherever the driver likes — in place, or over
 *  the worker pool. The fits are pure, so either way the result is the same. */
export function* responseSurfaceSteps(
  input: ResponseInput,
  progress: ProgressTracker = NO_PROGRESS
): Generator<JointBatch, CompareTableResult, JointFit[]> {
  const threshold = input.threshold ?? RESPONSE_THRESHOLD
  // (the detector is the surface's own business, not the comparison's)
  const { curveAxis, detector: _detector, ...cmp } = input
  void _detector
  const plan = curveAxis === 'surface' ? surfacePlanOf(input) : null
  const changes = !!plan && input.intent === 'changes'
  // the axis the curves run along is the user's pick — nothing is assumed
  if (changes && (!input.responseAxis || ![plan.a, plan.b].includes(input.responseAxis)))
    throw new Error('Pick which curves to fit (Configure curve fit › curve).')
  // a surface is detected by the joint model (non-linear: its adjusted F) when an axis's detector
  // is the 4PL; by the tensor-product spline / line / constant (moderated F) otherwise. Testing
  // response changes: the slices against their shared curve (runSliceShift).
  const nonlinear = !changes && !!plan && planDetect(input, plan).includes('4pl')
  const parts = plan
    ? surfaceParts(
        cmp,
        plan,
        progress,
        nonlinear,
        changes ? input.responseAxis : undefined,
        input.changesStat,
        // the response axis's own shape (the plan's detect holds a 4PL as the spline's columns)
        changes ? planDetect(input, plan)[input.responseAxis === plan.b ? 1 : 0] : undefined
      )
    : [oneAxisPart(cmp, curveAxis as ConditionKey, progress)]
  const cc =
    plan && nonlinear
      ? yield* scoreJoint4pl(
          parts.flatMap((p) => p.run.rows),
          !!input.interpolation,
          surfaceDescribeOf(input, plan, 'detect'),
          progress
        )
      : null
  const raw: RawStatRow[] = []
  const fits: ResponseFit[] = []
  const qs: number[] = []
  const comparisons: string[] = []
  // Describing the surfaces (4PL slices or the joint model, fitOf) is a stage of its own — on a
  // large run it takes as long as the detection did, and would otherwise sit on its last count.
  const describes = (r: SplineRow): boolean => !!input.describeAll || r.q <= DESCRIBE_Q
  const toDescribe = parts.reduce((a, p) => a + p.run.rows.filter(describes).length, 0)
  if (toDescribe) {
    progress.stage(plan ? 'Describing surfaces' : 'Describing curves')
    progress.plan(toDescribe)
  }
  for (const { run, cmpCond, label, context } of parts) {
    for (const r of run.rows) {
      // the 4PL detector's joint fit of this surface (its rows in the same order as these)
      const detected = cc?.[fits.length].fit
      const comparison = r.comparison ?? label
      if (!comparisons.includes(comparison)) comparisons.push(comparison)
      const row: RawStatRow = {
        uniqID: r.uniqID,
        cmpd: r.cmpd,
        cmp_cond: cmpCond,
        comparison,
        mean1: NaN,
        mean2: NaN,
        sd1: NaN,
        sd2: NaN,
        log2FC: r.peak,
        pVal: r.p
      }
      for (const [c, v] of Object.entries({ ...context, ...r.context }))
        setCond(row, c as ConditionKey, v)
      raw.push(row)
      const desc = fitOf(r, input, detected, plan)
      // the descriptor's fold change, kept with the fit (the model switch reads it)
      const descPeak = descPeakOf(desc)
      const fit = descPeak != null ? { ...desc, descPeak } : desc
      if (describes(r)) progress.add(1)
      fits.push(r.baseline ? { ...fit, baseline: r.baseline } : fit)
      qs.push(r.q)
    }
  }
  const label = thresholdLabel(threshold)
  const finals: CompareResultRow[] = finaliseCompare(raw, threshold).map((r, i) => {
    // q is the run's own (BH × π₀ over every curve), not finaliseCompare's per-comparison BH.
    const pQ = qs[i] > 0 ? -Math.log10(qs[i]) : Number.isFinite(qs[i]) ? 300 : null
    return { ...r, pQ, rs: cc ? { ...fits[i], cc: cc[i].cc } : fits[i] }
  })
  if (!cc) {
    const rows = finals.map((r) => ({ ...r, ...classifyCompareRow(r, threshold), thrsh: label }))
    return { rows, comparisons, threshold }
  }
  // 4PL surfaces: CurveCurator's relevance score and target–decoy FDR, as for 4PL curves — the
  // decoy surfaces filed by comparison group, and the q's re-derived before the calls (by FDR the
  // calls read them).
  const decoys: Record<string, DecoyCurve[]> = {}
  finals.forEach((r, i) => {
    const d = cc[i].decoy
    if (!d) return
    const k = curveGroupKey(r)
    ;(decoys[k] ??= []).push(d)
  })
  const withQ = applyCurveFdr(finals, decoys, threshold)
  const rows = withQ.rows.map((r) => ({ ...r, ...classifyCompareRow(r, threshold), thrsh: label }))
  return {
    rows,
    comparisons,
    threshold,
    decoys,
    ...(withQ.fdr != null ? { curveFdr: withQ.fdr } : null),
    ...(withQ.alphas ? { ccAlpha: withQ.alphas } : null)
  }
}
