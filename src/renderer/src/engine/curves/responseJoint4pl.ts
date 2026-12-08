/**
 * The 4PL surface detector (scoreJoint4pl): each surface's joint dose × time 4PL tested against
 * flat, its p read off flat surfaces simulated on the run's own designs (NULL_SIMS per design).
 */
import { toX } from './axisModel'
import { NO_PROGRESS, type ProgressTracker } from '../runtime/progress'
import type { DecoyCurve } from './curveFdr'
import { ccEquivalentF, type CcTest } from './curveRelevance'
import { jointSpecOf } from './splineDescribe'
import { fitPrior, type SurfaceDescribe, surfaceMaps } from './splineCurve'
import type { SplineRow } from './splineFit'
import { rng } from '../compare/sam'
import { benjaminiHochberg } from '../stats/stats'
import {
  designKey,
  fitNullTail,
  jointF,
  nullF,
  nullSurfaces,
  nullSurvival,
  type NullTail,
  type SurfaceDesign
} from './surfaceNull'
import {
  jointAt,
  type JointBatch,
  type JointFit,
  jointParamCount,
  type JointSpec
} from './surfaceJoint'

/** The 4PL surface's null: simulated surfaces per design (surfaceNull.ts), for the most common
 *  designs (a design = which cells a surface has — missing values make others); a rarer design
 *  takes the simulated one nearest in cell count (the null depends on the design mostly through
 *  that). 4000 per design pin the tail's fit (benchmarked: p < 0.1% realised 0.10–0.12%). */
export const NULL_SIMS = 4000
const NULL_DESIGNS = 4

/**
 * The 4PL surface detector ("CurveCurator in 2-D"), in place of the spline surface's test, on the
 * same surfaces (runSurfaceFit's layout: each treated cell's log₂ effect vs its time's vehicle).
 * Each surface's joint model (surfaceJoint.ts — a dose 4PL whose top and midpoint change with time,
 * 6 parameters) is tested against flat (every effect 0): F = ((RSS₀ − RSS₁)/6) / s², s² the
 * residual variance of the cell effects (which carries condition-level variation that replicate
 * scatter misses), moderated toward an abundance trend across surfaces. The model is non-linear and
 * its parameters are undefined under flat, so F has no textbook null: its p is the adjusted F's —
 * F's tail among flat surfaces simulated on the run's own designs and scored the same way
 * (surfaceNull.ts; fixed seeds, so a re-run gives the same p) — and q is BH over the run. The
 * fitted cells and the peak become the 4PL's.
 *
 * Benchmarked (local/bench/surface4pl.ts, surface4pl_adjF.ts) against the spline surface: ~28% fewer
 * responders found (a third of the non-monotonic ones), about equal on sigmoid surfaces, far more
 * compute. It is the 4PL method's detector for a surface (Hybrid's is the spline). Its FDR holds
 * where the effects carry no pattern shared by every gene (a normalisation artifact inflates it,
 * as it would any per-gene test); with a vehicle at t₀ only it is conservative.
 */
export function* scoreJoint4pl(
  rows: SplineRow[],
  interpolation = false,
  how?: SurfaceDescribe,
  progress: ProgressTracker = NO_PROGRESS
): Generator<
  JointBatch,
  Array<{ cc: CcTest; decoy: DecoyCurve | null; fit: JointFit }>,
  JointFit[]
> {
  // each surface's cells on its own axes (dose × time: log₁₀ dose, log₁₀(t + offset)) and its model
  const specs: JointSpec[] = rows.map((r) => {
    const spec = jointSpecOf(r.curve.surface!, how)
    // the 4PL surface's response is 0 at its baseline along each axis (a control off it, or its
    // first point): a baseline among the levels (dose 100) it can't model
    if (!spec)
      throw new Error(
        'The 4PL surface detector needs the baseline at the start of each axis (dose 0, or its first point) — use the spline detector for this baseline.'
      )
    return spec
  })
  const ks = specs.map(jointParamCount)
  const cellsOf = rows.map((r) => {
    const c = r.curve
    const s = c.surface!
    const [ma, mb] = surfaceMaps(s)
    const nG = s.vehicle.length
    return s.treated.map((t, i) => ({
      xa: toX(ma, t.dose),
      xb: toX(mb, t.time),
      e: c.y[nG + i] - s.vehicle[t.group].mean
    }))
  })
  // CurveCurator's interpolation, when on, in every fit alike — the surfaces', their simulated
  // nulls' and their decoys' — so the null still matches how the real surfaces are fitted
  // what's left, exactly: each surface's fit, the null's simulations (one set per common design,
  // up to NULL_DESIGNS) and each surface's decoy
  const nDesigns = new Set(
    rows.map((r, i) =>
      designKey({
        treated: cellsOf[i].map((c, k) => ({
          xa: c.xa,
          xb: c.xb,
          group: r.curve.surface!.treated[k].group
        })),
        nGroups: r.curve.surface!.vehicle.length,
        spec: specs[i]
      })
    )
  ).size
  progress.remaining(2 * cellsOf.length + Math.min(nDesigns, NULL_DESIGNS) * NULL_SIMS)
  progress.stage('Fitting 4PL surfaces')
  const fitted: JointFit[] = yield cellsOf.map((cells, i) => ({
    cells,
    spec: specs[i],
    interpolation
  }))
  const raws = cellsOf.map((cells, i) => {
    const rss0 = cells.reduce((a, x) => a + x.e * x.e, 0)
    const rss1 = Math.min(rss0, fitted[i].rss)
    const d = cells.length - ks[i]
    return { rss0, rss1, n: cells.length, s2: d > 0 ? rss1 / d : 0, d }
  })
  const prior = fitPrior(
    raws.flatMap((f, i) =>
      f.d > 0 ? [{ s2: f.s2, d: f.d, abundance: rows[i].curve.abundance }] : []
    )
  )
  const stats = raws.map((f, i) =>
    jointF(f.rss0, f.rss1, f.n, prior.d0, prior.s0sq(rows[i].curve.abundance), ks[i])
  )
  // the designs, most common first; the null simulated for the first few
  const designs = new Map<string, { d: SurfaceDesign; idx: number[] }>()
  rows.forEach((r, i) => {
    const s = r.curve.surface!
    const d: SurfaceDesign = {
      treated: cellsOf[i].map((c, k) => ({ xa: c.xa, xb: c.xb, group: s.treated[k].group })),
      nGroups: s.vehicle.length,
      spec: specs[i]
    }
    const k = designKey(d)
    const g = designs.get(k)
    if (g) g.idx.push(i)
    else designs.set(k, { d, idx: [i] })
  })
  const ranked = [...designs.values()].sort((a, b) => b.idx.length - a.idx.length)
  const simulated = ranked.slice(0, NULL_DESIGNS)
  const batches = simulated.map((g, k) =>
    nullSurfaces(g.d, NULL_SIMS, 20261010 + k).map((b) => ({ ...b, interpolation }))
  )
  progress.stage('Simulating the null')
  const simFits: JointFit[] = yield batches.flat()
  const nulls = batches.map((b, k) => ({
    n: simulated[k].d.treated.length,
    tail: fitNullTail(
      nullF(b, simFits.slice(k * NULL_SIMS, (k + 1) * NULL_SIMS), prior.d0, 20261010 + k)
    )
  }))
  const p = new Array<number>(rows.length).fill(1)
  const tailOf: NullTail[] = new Array(rows.length)
  ranked.forEach((g, k) => {
    const n = g.d.treated.length
    const tail =
      k < nulls.length
        ? nulls[k].tail
        : nulls.reduce((a, b) => (Math.abs(b.n - n) < Math.abs(a.n - n) ? b : a)).tail
    for (const i of g.idx) {
      tailOf[i] = tail
      p[i] = raws[i].d > 0 ? nullSurvival(stats[i].F, tail) : 1
    }
  })
  const q = benjaminiHochberg(p)
  rows.forEach((r, i) => {
    // the row's test and fit become the 4PL's
    const s = r.curve.surface!
    const nG = s.vehicle.length
    const curveFitted = [...r.curve.fitted]
    let peak = 0
    cellsOf[i].forEach((t, k) => {
      const v = jointAt(fitted[i].params, fitted[i].ubar, t.xa, t.xb)
      curveFitted[nG + k] = s.vehicle[s.treated[k].group].mean + v
      if (Math.abs(v) > Math.abs(peak)) peak = v
    })
    r.curve = { ...r.curve, fitted: curveFitted }
    r.peak = peak
    r.F = stats[i].F
    r.df1 = ks[i]
    r.df2 = stats[i].df2
    r.p = p[i]
    r.q = q[i]
  })
  // CurveCurator's decoys, one per surface: its cells flat plus noise at its moderated variance —
  // an effect is a cell mean minus its time's vehicle mean, so each cell's own noise plus its
  // vehicle's, shared by every dose at that time, the variance split evenly between the two — then
  // fitted and scored as the real surfaces (a fixed seed, so a re-run gives the same decoys).
  const R = rng(20261010)
  const normal = (): number => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R())
  const decoyCells: JointBatch = rows.map((r, i) => {
    const s = r.curve.surface!
    const s0 = prior.s0sq(r.curve.abundance)
    const f = raws[i]
    const post =
      prior.d0 === Infinity
        ? s0
        : prior.d0 > 0 && Number.isFinite(s0)
          ? (prior.d0 * s0 + f.d * f.s2) / (prior.d0 + f.d)
          : f.s2
    const sd = Math.sqrt(Math.max(post, 0) / 2)
    const veh = s.vehicle.map(() => sd * normal())
    return {
      cells: cellsOf[i].map((t, k) => ({
        xa: t.xa,
        xb: t.xb,
        e: sd * normal() - veh[s.treated[k].group]
      })),
      spec: specs[i],
      interpolation
    }
  })
  progress.stage('Fitting decoy surfaces')
  const decoyFits: JointFit[] = yield decoyCells
  // Each on CurveCurator's scale: the F a curve of n points (cells + the vehicle) would need for
  // the same adjusted p, its fold change the fitted peak.
  return rows.map((r, i) => {
    const n = raws[i].n + 1
    const cc: CcTest = { f: ccEquivalentF(p[i], n), n }
    if (!(raws[i].d > 0)) return { cc, decoy: null, fit: fitted[i] }
    const dc = decoyCells[i]
    const rss0 = dc.cells.reduce((a, x) => a + x.e * x.e, 0)
    const dF = jointF(
      rss0,
      decoyFits[i].rss,
      dc.cells.length,
      prior.d0,
      prior.s0sq(r.curve.abundance),
      ks[i]
    ).F
    let peak = 0
    for (const c of dc.cells) {
      const v = jointAt(decoyFits[i].params, decoyFits[i].ubar, c.xa, c.xb)
      if (Math.abs(v) > Math.abs(peak)) peak = v
    }
    return {
      cc,
      decoy: { f: ccEquivalentF(nullSurvival(dF, tailOf[i]), n), log2FC: peak, n },
      fit: fitted[i]
    }
  })
}
