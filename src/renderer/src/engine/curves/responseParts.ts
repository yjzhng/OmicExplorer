/**
 * The pieces a response surface run is assembled from: one detector run per axis or one surface
 * run over the pair (each a Part with its label and context), the surface's plan (axes, models,
 * detector shapes), and turning a detector's row into the table's fit (fitOf) — with the 4PL
 * description where it applies and the drift / shape split of a surface's change.
 */
import {
  axisModelFor,
  type AxisShape,
  baseLevelOf,
  driftsByDefault,
  surfacePinsOf
} from './axisModel'
import { NO_PROGRESS, type ProgressTracker } from '../runtime/progress'
import { condValue, numValue } from '../compare/compare'
import {
  type CompareInput,
  type ConditionKey,
  condLabel,
  type CondSelector,
  numericConds,
  type ResponseFit,
  type StandardRow
} from '../types'
import { DESCRIBE_Q } from './curveFit'
import { baselineText, selectorMatch } from '../compare/compareSelectors'
import { describeCurve, describeSurface, type SurfaceMethod } from './splineDescribe'
import { type SurfaceDescribe, surfaceMaps } from './splineCurve'
import { runSliceShift, type SliceStat } from './sliceShift'
import { runSplineFit, type SplineRow, type SplineRun } from './splineFit'
import { runSurfaceFit, type SurfacePlan } from './splineSurface'
import type { JointFit } from './surfaceJoint'
import type { ResponseInput } from './responseSurface'
import { NULL_SIMS } from './responseJoint4pl'

/** One run's rows, with what every row of it shares: the compared condition, a fallback label,
 *  and context values (surfaces: the conditions the run was split on). */
interface Part {
  run: SplineRun
  cmpCond: string
  label: string
  context: Record<string, string | number | null>
}

/** The control's samples stand in a surface run under this compound name, so a control that is
 *  the treatment's own compound at dose 0 (or t₀) can't be mistaken for a treated sample. */
const CONTROL = '\u0000control'

export function oneAxisPart(
  input: CompareInput,
  axis: ConditionKey,
  progress: ProgressTracker
): Part {
  const run = runSplineFit({ ...input, curveAxis: axis }, progress)
  return { run, cmpCond: run.cmpCond ?? 'cmpd', label: `${condLabel(axis)} curve`, context: {} }
}

/** A surface run's axes: the pair (dose × time unless set), each one's model — its scale as set,
 *  else detected from its levels; its baseline as set, else its preset — and its detector's shape
 *  (as set, else the method's: the 4PL detector's, or the spline). The spline surface's columns
 *  along a 4PL axis are the spline's (the joint model then tests it). */
export function surfacePlanOf(input: ResponseInput): SurfacePlan {
  const [a, b] = input.surfacePair ?? ['dose', 'time']
  const model = (c: ConditionKey) => {
    const levels = input.rows.map((r) => numValue(r, c)).filter((v): v is number => v != null)
    return axisModelFor(c, undefined, input.axisScales?.[c], levels, input.axisBaselines?.[c])
  }
  const det = planDetect(input, { a, b } as SurfacePlan)
  const basis = (sh: AxisShape): AxisShape => (sh === '4pl' ? 'spline' : sh)
  // The baseline (surfacePinsOf): the level the pick pins on each axis, or none. The second
  // axis's base (its log offset): its first point over the whole dataset (a pin may filter t₀ out
  // of the runs).
  const pins = surfacePinsOf(input.den, a, b)
  const bBase = baseLevelOf(input.rows.map((r) => numValue(r, b)))
  return {
    a,
    b,
    models: [model(a), model(b)],
    detect: [basis(det[0]), basis(det[1])],
    bBase,
    pins
  }
}
/** Each surface axis's detector shape, as set, else the method's. */
export function planDetect(
  input: ResponseInput,
  plan: Pick<SurfacePlan, 'a' | 'b'>
): [AxisShape, AxisShape] {
  const method: AxisShape = input.detector === '4pl' ? '4pl' : 'spline'
  return [input.axisFits?.[plan.a]?.detect ?? method, input.axisFits?.[plan.b]?.detect ?? method]
}
/** The joint model's shapes for a surface — its detector's ('detect': a spline axis takes the 4PL
 *  in the non-linear model) or its descriptor's — and the couplings (unset: as each axis's baseline
 *  gives, driftsByDefault). */
export function surfaceDescribeOf(
  input: ResponseInput,
  plan: Pick<SurfacePlan, 'a' | 'b' | 'models'>,
  which: 'detect' | 'describe'
): SurfaceDescribe {
  const f = (c: ConditionKey) => input.axisFits?.[c]
  const shapes: SurfaceDescribe['shapes'] =
    which === 'detect'
      ? (planDetect(input, plan).map((sh) => (sh === 'spline' ? '4pl' : sh)) as [
          AxisShape,
          AxisShape
        ])
      : [f(plan.a)?.describe ?? '4pl', f(plan.b)?.describe ?? '4pl']
  const [ba, bb] = [plan.models[0].baseline, plan.models[1].baseline]
  return {
    shapes,
    coupled: [
      f(plan.a)?.coupled ?? driftsByDefault(ba, bb),
      f(plan.b)?.coupled ?? driftsByDefault(bb, ba)
    ]
  }
}

/**
 * Two axes (dose × time, or the pair set): one surface per gene × compound. The treatments are the
 * numerator's rows and the control the denominator's, both over every level of the two (their
 * pins on them don't apply — the surface spans them). Any other condition that varies (e.g. cell
 * line) splits the run, one surface per gene × compound × its value; the control is matched to it
 * where it varies too. The control is a compound (the vehicle), or — the denominator pinned to a
 * level of the first axis (dose 0) — each compound's own at that level, at every level of the
 * second: then the first axis's pins stay and each compound is its own run, against its own. A pin
 * of the second axis on the curves is a filter: the surface spans just those levels, on both sides
 * (its baseline is still each level's own — a pin on the control alone is ignored).
 */
export function surfaceParts(
  input: CompareInput,
  plan: SurfacePlan,
  progress: ProgressTracker = NO_PROGRESS,
  nonlinear = false,
  /** test response changes, along this axis; absent: the surface */
  changes?: ConditionKey,
  /** …with a 4PL along it: the F's null */
  changesStat?: SliceStat,
  /** …its shape along the response axis */
  responseShape?: AxisShape
): Part[] {
  const { a: A, b: B } = plan
  const active = input.activeConditions
  // The control is the compound's own wherever the baseline pins a level of the pair (dose 0,
  // dose 100, time 360): then each compound is its own run, against its own.
  const zeroRef = !!(input.den[A]?.length || input.den[B]?.length)
  const position = !!plan.pins && plan.pins.a != null && plan.pins.b != null
  // The surface spans both axes, so their pins don't select the curves' rows — the control's are
  // its own pins (the baseline picked). Testing changes takes a vehicle compound's whole curve (its
  // level at every level of the pair: the reference slice). The curves keep the first axis's pins
  // (their filter) only while the control is a level of it at each level of the second.
  const free = (sel: CondSelector, control: boolean): CondSelector => {
    const rest: CondSelector = { ...sel }
    if (control) {
      if (changes !== undefined && sel.cmpd?.length) {
        delete rest[A]
        delete rest[B]
      }
      return rest
    }
    delete rest[A]
    delete rest[B]
    return input.den[A]?.length && sel[A] && !position ? { ...rest, [A]: sel[A] } : rest
  }
  const kept = input.num[B]?.length ? new Set(input.num[B]!.map(String)) : null
  const inTime = (r: StandardRow): boolean => !kept || kept.has(String(condValue(r, B) ?? ''))
  const numRows = input.rows.filter(
    (r) => inTime(r) && selectorMatch(free(input.num, false), r, active)
  )
  const denRows = input.rows.filter(
    (r) => inTime(r) && selectorMatch(free(input.den, true), r, active)
  )
  const splitOn = active.filter(
    (c) =>
      (c !== 'cmpd' || zeroRef) &&
      c !== A &&
      c !== B &&
      new Set(numRows.map((r) => String(condValue(r, c) ?? ''))).size > 1
  )
  const keyOf = (r: StandardRow): string =>
    splitOn.map((c) => String(condValue(r, c) ?? '')).join('\u0001')
  const groups = new Map<string, StandardRow[]>()
  for (const r of numRows) {
    const k = keyOf(r)
    const g = groups.get(k)
    if (g) g.push(r)
    else groups.set(k, [r])
  }
  // the baseline's name: its pins on the pair (dose 100, time 360, dose 0 · time 30), else the
  // control compound
  const pinned = [A, B].filter((c) => input.den[c]?.length === 1)
  const denLabel = pinned.length
    ? pinned.map((c) => `${condLabel(c)} ${input.den[c]![0]}`).join(' · ')
    : [...new Set(denRows.map((r) => r.cmpd))].join('/') || 'control'
  const out: Part[] = []
  const genes = [...groups.values()].map((g) => new Set(g.map((r) => r.uniqID)).size)
  progress.stage('Fitting spline surfaces')
  progress.plan(genes.reduce((a, n) => a + n, 0))
  // the 4PL detector's fits to come after (re-set exactly once known — scoreJoint4pl): about one
  // surface per gene × compound, twice (its fit and its decoy), and the null's simulations
  if (nonlinear) {
    const surfaces = [...groups.values()].reduce(
      (a, g, i) => a + genes[i] * new Set(g.map((r) => r.cmpd)).size,
      0
    )
    progress.plan(2 * surfaces + NULL_SIMS)
  }
  // The conditions the control varies on, worked out once (per group and control row it was
  // quadratic in the control's rows: minutes on a large dataset, before the first fit).
  const ctlVaries = splitOn.filter(
    (c) => new Set(denRows.map((x) => String(condValue(x, c) ?? ''))).size > 1
  )
  // The control's samples at every level of the second axis, not only the baseline's (its pinned
  // level there): against one position (dose 0 at t₀) the control compound's own dose 0 at every
  // other time is a cell like the rest — the vehicle's response against that one position. Which
  // of them are the reference is the fit's to say (surfaceFrame), not the row selection's.
  const ctlCmpds = new Set(denRows.map((r) => r.cmpd))
  const denAcross: CondSelector = { ...free(input.den, true) }
  delete denAcross[B]
  const ctlRows = input.rows.filter(
    (r) => ctlCmpds.has(r.cmpd) && inTime(r) && selectorMatch(denAcross, r, active)
  )
  for (const grp of groups.values()) {
    const rep = grp[0]
    // The control at this context where it varies with it; all of it where it doesn't.
    const want = ctlVaries.map((c) => String(condValue(rep, c) ?? ''))
    const ctl = ctlRows.filter((d) =>
      ctlVaries.every((c, i) => String(condValue(d, c) ?? '') === want[i])
    )
    if (ctl.length === 0) continue
    const cmpds = [...new Set(grp.map((r) => r.cmpd))]
    const runInput = {
      rows: [...grp, ...ctl.map((r) => ({ ...r, cmpd: CONTROL }))],
      num: { cmpd: cmpds },
      den: { cmpd: [CONTROL] }
    }
    const run =
      changes !== undefined
        ? runSliceShift(runInput, plan, changes, progress, changesStat, responseShape)
        : runSurfaceFit(runInput, plan, progress)
    const baseline = baselineText(ctl, grp, numericConds(input.numericConditions))
    for (const r of run.rows) {
      r.comparison = `${r.cmpd} | ${denLabel}`
      r.baseline = baseline
    }
    out.push({
      run,
      cmpCond: 'cmpd',
      label: `${condLabel(A)} × ${condLabel(B)} | ${denLabel}`,
      context: Object.fromEntries(
        splitOn.filter((c) => c !== 'cmpd').map((c) => [c, condValue(rep, c)])
      )
    })
  }
  return out
}

/** What a response change mostly is, by the share of the slices' difference that is consistent
 *  offset: drift (≥ ⅔), a change of shape (≤ ⅓ — a stability change in TPP), or both. Untuned. */
export const shiftKind = (driftShare: number): 'drift' | 'shape' | 'both' =>
  driftShare >= 2 / 3 ? 'drift' : driftShare <= 1 / 3 ? 'shape' : 'both'

/** A row's fit for the table: the levels and the spline (a 4PL surface: its joint 4PL), plus the
 *  description when its q is within DESCRIBE_Q (or every row's, with describeAll). `detected` is
 *  the 4PL surface detector's fit, handed to the description to reuse. */
export function fitOf(
  r: SplineRow,
  input: ResponseInput,
  detected?: JointFit,
  plan?: SurfacePlan | null
): ResponseFit {
  const c = r.curve
  const base = { F: r.F, df1: r.df1, df2: r.df2 }
  const describe = !!input.describeAll || r.q <= DESCRIBE_Q
  if (c.surface) {
    const s = c.surface
    const nG = s.vehicle.length
    // How it's described: testing changes, each slice's own curve along the response axis (drawn
    // per level of the compared one); capturing the shape, the joint model — slices when an axis
    // has no shape to build it from (or a run asked for slices: tests, older configs).
    const how0 = plan ? surfaceDescribeOf(input, plan, 'describe') : undefined
    // testing changes: only the curves along the response axis are described (one per level of
    // the other) — the other direction's slices answer no question asked, so none are fitted
    const how: SurfaceDescribe | undefined =
      how0 && c.shift && plan
        ? {
            ...how0,
            shapes:
              c.shift.response === plan.b ? ['none', how0.shapes[1]] : [how0.shapes[0], 'none']
          }
        : how0
    const sliceMethod: SurfaceMethod | undefined = c.shift
      ? c.shift.response === plan?.b
        ? 'doseSlices'
        : 'slices'
      : undefined
    const method = sliceMethod ?? input.surfaceDescription ?? (input.intent ? 'joint' : undefined)
    const desc = describe
      ? (describeSurface(c, undefined, method, !!input.interpolation, detected, how) ??
        (method === 'joint'
          ? describeSurface(c, undefined, 'slices', !!input.interpolation, detected, how)
          : null))
      : null
    return {
      axis: 'surface',
      ...(detected ? { detector: '4pl' as const } : null),
      ...base,
      timeOffset: s.timeOffset,
      ...surfaceAxesOf(s),
      cells: s.treated.map((t, i) => ({
        dose: t.dose,
        time: t.time,
        y: c.y[nG + i] - s.vehicle[t.group].mean,
        fitted: c.fitted[nG + i] - s.vehicle[t.group].mean
      })),
      ...(s.samples?.length
        ? {
            controls: s.samples.map((sm) => {
              const vm = s.vehicle[sm.group].mean
              const reps = sm.v.map((v) => v - vm)
              return {
                dose: sm.dose,
                time: sm.time,
                y: reps.reduce((a, v) => a + v, 0) / reps.length,
                reps,
                ...(sm.vehicle ? { vehicle: true as const } : null)
              }
            })
          }
        : null),
      ...(c.shift ? { shift: { ...c.shift, kind: shiftKind(c.shift.driftShare) } } : null),
      ...(desc ? { surface: desc } : null)
    }
  }
  const axis = c.scale?.axis ?? (input.curveAxis as ConditionKey)
  const desc = describe
    ? describeCurve(c, undefined, !!input.interpolation, input.axisFits?.[axis]?.describe)
    : null
  return {
    axis,
    ...base,
    x: c.x,
    y: c.y,
    fitted: c.fitted,
    ...(c.line ? { line: c.line } : null),
    ...(c.scale?.offset ? { timeOffset: c.scale.offset } : null),
    ...(c.scale?.scale === 'linear' ? { scale: 'linear' as const, step: c.scale.step } : null),
    ...(desc ? { desc } : null)
  }
}

/** A surface's axes for its stored fit — the pair and how each one's levels map to x — unless
 *  they're dose × time on log axes against the vehicle at each time (every surface fitted before
 *  any pair could be, read as that). */
function surfaceAxesOf(
  s: NonNullable<SplineRow['curve']['surface']>
): Pick<ResponseFit, 'pair' | 'maps'> | null {
  const ax = s.axes
  if (!ax) return null
  const [ma, mb] = surfaceMaps(s)
  const legacy =
    !s.pins &&
    !s.position &&
    ax[0].axis === 'dose' &&
    ax[1].axis === 'time' &&
    ma.scale === 'log' &&
    ma.baseline === 'reference' &&
    ma.offset === 0 &&
    mb.scale === 'log' &&
    mb.baseline === 'matched' &&
    ax[0].detect === 'spline' &&
    ax[1].detect === 'spline'
  if (legacy) return null
  const stored = (m: typeof ma, base: number) => ({
    ...(m.scale === 'linear' ? { scale: 'linear' as const, step: m.step } : null),
    ...(m.offset ? { timeOffset: m.offset } : null),
    ...(m.zeroX != null ? { zeroX: m.zeroX } : null),
    baseline: m.baseline,
    base
  })
  return {
    pair: [ax[0].axis, ax[1].axis],
    maps: [stored(ma, ax[0].base), stored(mb, ax[1].base)]
  }
}
