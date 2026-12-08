/**
 * The n-way ANOVA's run (runAnova): per slice and gene, the full model's fit, each term's type II
 * sum of squares and F-test (plain or moderated variance), the additive attribution per cell and
 * the requested contrasts — and what a saved result keeps of a run (anovaResult).
 */
import { benjaminiHochberg, studentTTwoSided } from '../stats/stats'
import { comparisonSample, condValue, minimumCoverage, replicateCoverage } from './compare'
import { fSurvival } from '../curves/curveFit'
import { fitPrior } from '../curves/splineCurve'
import type { ConditionKey } from '../types'
import { backSolve, type Basis, basisOf, buildDesign, forwardSolveT, project } from './anovaDesign'
import {
  type AnovaContrastGene,
  type AnovaFactor,
  type AnovaGene,
  type AnovaInput,
  type AnovaRun,
  type AnovaSlice,
  type AnovaTerm,
  anovaTerms,
  type AnovaVariance,
  type SharedBaseline
} from './anova'
import { slicesOf } from './anovaSlices'
import { contrastRows } from './anovaContrasts'

// ── the run ──────────────────────────────────────────────────────────────────────────────────

const log2v = (v: number | null): number => (v != null && v > 0 ? Math.log2(v) : NaN)
const linv = (v: number | null): number => (v != null && Number.isFinite(v) ? v : NaN)

interface RawGene {
  uniqID: string
  y: number[]
  cell: number[]
  full: { basis: Basis; qy: number[]; rss: number }
  ss: number[]
  df: number[]
}

export function runAnova(input: AnovaInput): AnovaRun {
  const { factors } = input
  const shared = input.sharedBaseline
  const terms = anovaTerms(factors, input.maxOrder ?? 2, shared)
  const design = buildDesign(factors, terms, shared)
  const allCols = design.term.map((_, c) => c)
  // per term: the type II pair — every term not containing it, without and with it
  const contains = (u: AnovaTerm, t: AnovaTerm): boolean =>
    t.factors.every((f) => u.factors.includes(f))
  const pairs = terms.map((t) => {
    const without = terms.map((u, ui) => (contains(u, t) ? -1 : ui)).filter((ui) => ui >= 0)
    const ti = terms.indexOf(t)
    const colsOf = (ts: number[]): number[] =>
      allCols.filter((c) => design.term[c] === -1 || ts.includes(design.term[c]))
    return { minus: colsOf(without), plus: colsOf([...without, ti]) }
  })
  const { slices: raw, context, fixed } = slicesOf(input)
  const logScale = input.logScale ?? true
  const valueOf = logScale ? log2v : linv
  const groupSizes = new Set<number>()

  // Fit every gene of every slice; bases are shared by genes measured in the same cells.
  const fitted = raw.map(({ rep, cellRows }) => {
    const coverage = [...cellRows.values()].map((rows) =>
      replicateCoverage(
        rows,
        (r) => comparisonSample(r, input.activeConditions),
        (r) => valueOf(r.value)
      )
    )
    for (const group of coverage) groupSizes.add(group.total)
    const cells = [...cellRows.keys()].map((k) => k.split(',').map(Number))
    const cellIndex = new Map([...cellRows.keys()].map((k, i) => [k, i]))
    const byGene = new Map<string, { y: number[]; cell: number[] }>()
    for (const [k, rs] of cellRows)
      for (const r of rs) {
        const y = valueOf(r.value)
        if (!Number.isFinite(y)) continue
        let g = byGene.get(r.uniqID)
        if (!g) byGene.set(r.uniqID, (g = { y: [], cell: [] }))
        g.y.push(y)
        g.cell.push(cellIndex.get(k)!)
      }
    const cellRow = cells.map((c) => design.rowOf(c))
    const cache = new Map<string, Basis>()
    const basis = (pattern: string, X: number[][], cols: number[], tag: string): Basis => {
      const key = `${tag}|${pattern}`
      let b = cache.get(key)
      if (!b) cache.set(key, (b = basisOf(X, cols)))
      return b
    }
    const genes: RawGene[] = []
    for (const [uniqID, g] of byGene) {
      const pattern = g.cell.join(',')
      const X = g.cell.map((ci) => cellRow[ci])
      const fb = basis(pattern, X, allCols, 'full')
      const full = { basis: fb, ...project(fb, g.y) }
      const ss: number[] = []
      const df: number[] = []
      pairs.forEach((pr, ti) => {
        const bm = basis(pattern, X, pr.minus, `m${ti}`)
        const bp = basis(pattern, X, pr.plus, `p${ti}`)
        ss.push(Math.max(0, project(bm, g.y).rss - project(bp, g.y).rss))
        df.push(bp.cols.length - bm.cols.length)
      })
      genes.push({ uniqID, y: g.y, cell: g.cell, full, ss, df })
    }
    return { rep, cellRows, cells, cellRow, genes, coverage }
  })

  // The residual variance's prior: across every gene of every slice, by abundance.
  const moderated = (input.variance ?? 'moderated') === 'moderated'
  const mean = (a: number[]): number => a.reduce((s, v) => s + v, 0) / a.length
  const all = fitted.flatMap((s) =>
    s.genes.map((g) => {
      const d = g.y.length - g.full.basis.cols.length
      return { s2: d > 0 ? g.full.rss / d : NaN, d, abundance: mean(g.y) }
    })
  )
  const prior = moderated ? fitPrior(all) : undefined

  let at = 0
  const slices: AnovaSlice[] = fitted.map((s) => {
    const genes: AnovaGene[] = s.genes.map((g) => {
      const { s2, d, abundance } = all[at++]
      const d0 = prior?.d0 ?? 0
      const s0 = prior ? prior.s0sq(abundance) : NaN
      // posterior variance: the prior's weight d0 against the gene's own d (no usable prior → own)
      const post =
        d0 === Infinity && Number.isFinite(s0)
          ? s0
          : d0 > 0 && Number.isFinite(s0)
            ? (d0 * s0 + (d > 0 ? d * s2 : 0)) / (d0 + Math.max(d, 0))
            : s2
      const dfTest =
        d0 === Infinity && Number.isFinite(s0)
          ? 1e6
          : d0 > 0 && Number.isFinite(s0)
            ? d0 + Math.max(d, 0)
            : d
      const F = g.ss.map((ss, ti) => (g.df[ti] > 0 && post > 0 ? ss / g.df[ti] / post : NaN))
      const p = F.map((f, ti) =>
        Number.isFinite(f) && dfTest > 0 ? fSurvival(f, g.df[ti], dfTest) : NaN
      )
      // the attribution: coefficients on the kept columns (a dropped column's is 0)
      const coef = new Array<number>(design.term.length).fill(0)
      const b = backSolve(g.full.basis.R, g.full.qy)
      g.full.basis.cols.forEach((c, j) => (coef[c] = b[j]))
      const seen = new Set(g.cell)
      const contribOf = (cf: number[]): number[][] =>
        terms.map((_, ti) =>
          s.cellRow.map((row, ci) =>
            seen.has(ci)
              ? row.reduce((acc, x, c) => (design.term[c] === ti ? acc + x * cf[c] : acc), 0)
              : NaN
          )
        )
      const contrib = contribOf(coef)
      const ym = mean(g.y)
      const sst = g.y.reduce((acc, v) => acc + (v - ym) ** 2, 0)
      const rmsOf = (cb: number[][]): number[] =>
        cb.map((tc) => Math.sqrt(mean(g.cell.map((ci) => tc[ci] ** 2))))
      const rms = rmsOf(contrib)
      // On linear values, the effect size on log₂: the log₂ fitted means decomposed on the same
      // basis (the fit through every observation's fitted mean, so each cell weighs by its count).
      let rmsLog2 = rms
      if (!logScale) {
        const fittedAt = g.cell.map((ci) =>
          s.cellRow[ci].reduce((acc, x, c) => acc + x * coef[c], 0)
        )
        if (fittedAt.every((m) => m > 0)) {
          const { qy } = project(g.full.basis, fittedAt.map(Math.log2))
          const cf = new Array<number>(design.term.length).fill(0)
          backSolve(g.full.basis.R, qy).forEach((v, j) => (cf[g.full.basis.cols[j]] = v))
          rmsLog2 = rmsOf(contribOf(cf))
        } else rmsLog2 = terms.map(() => NaN)
      }
      const share = contrib.map((tc) =>
        sst > 0 ? g.cell.reduce((acc, ci) => acc + tc[ci] ** 2, 0) / sst : NaN
      )
      return {
        uniqID: g.uniqID,
        coverage: minimumCoverage(s.coverage, g.uniqID),
        n: g.y.length,
        dfResid: d,
        s2,
        s2Post: post,
        dfTest,
        abundance,
        ss: g.ss,
        df: g.df,
        F,
        p,
        q: [],
        grand: coef[0],
        contrib,
        rms,
        rmsLog2,
        cellN: s.cells.map((_, ci) => g.cell.reduce((acc, c) => acc + (c === ci ? 1 : 0), 0)),
        share
      }
    })
    // q per term across this slice's genes
    terms.forEach((_, ti) => {
      const q = benjaminiHochberg(genes.map((g) => g.p[ti]))
      genes.forEach((g, i) => (g.q[ti] = q[i]))
    })
    const cellKey = (c: number[]): string => c.join(',')
    const contrasts = (input.contrasts ?? []).map((ct) => {
      const cr = contrastRows(factors, ct, s.cells, design, shared)
      const firstCell = cr.cells.length ? s.cells[cr.cells[0]] : undefined
      const rep = firstCell ? s.cellRows.get(cellKey(firstCell))?.[0] : undefined
      const ctxOf: Array<[ConditionKey, string | number | null]> = rep
        ? context.map((d) => [d, condValue(rep, d)])
        : []
      if (!cr.rows.length) return { genes: [], context: ctxOf }
      // g = Σ w·(the model row), shared by every gene
      const gAll = new Array<number>(design.term.length).fill(0)
      for (const { row, weight } of cr.rows) row.forEach((x, c) => (gAll[c] += weight * x))
      const out: AnovaContrastGene[] = []
      s.genes.forEach((g, gi) => {
        if (!cr.measured(new Set(g.cell))) return
        const fit = g.full
        const b = backSolve(fit.basis.R, fit.qy)
        // a model row restricted to this gene's kept columns
        const fit0 = (row: number[]): number[] => fit.basis.cols.map((c) => row[c])
        const gk = fit0(gAll)
        const estimate = gk.reduce((acc, v, j) => acc + v * b[j], 0)
        const v = forwardSolveT(fit.basis.R, gk).reduce((acc, x) => acc + x * x, 0)
        const gene = genes[gi]
        const se = Math.sqrt(gene.s2Post * v)
        const t = se > 0 ? estimate / se : NaN
        const p =
          Number.isFinite(t) && gene.dfTest > 0 ? studentTTwoSided(Math.abs(t), gene.dfTest) : NaN
        // the fold change: on log₂ values the estimate; on linear ones the log₂ ratio of the fitted
        // cell means, its SE by the delta method (∂/∂m of log₂ m is 1 / (m ln 2))
        let log2FC = estimate
        let fcSE = se
        if (!logScale) {
          const fit = cr.rows.map(({ row, weight }) => ({
            weight,
            row: fit0(row),
            m: fit0(row).reduce((acc, x, j) => acc + x * b[j], 0)
          }))
          if (fit.every((c) => c.m > 0)) {
            log2FC = fit.reduce((acc, c) => acc + (c.weight * Math.log(c.m)) / Math.LN2, 0)
            const G = new Array<number>(b.length).fill(0)
            for (const c of fit)
              c.row.forEach((x, j) => (G[j] += (c.weight / (c.m * Math.LN2)) * x))
            fcSE = Math.sqrt(
              gene.s2Post * forwardSolveT(g.full.basis.R, G).reduce((a, x) => a + x * x, 0)
            )
          } else {
            log2FC = NaN
            fcSE = NaN
          }
        }
        out.push({
          uniqID: g.uniqID,
          coverage: gene.coverage,
          estimate,
          se,
          log2FC,
          fcSE,
          t,
          df: gene.dfTest,
          p
        })
      })
      return { genes: out, context: ctxOf }
    })
    return {
      context: context.map(
        (d) => [d, condValue(s.rep, d)] as [ConditionKey, string | number | null]
      ),
      cells: s.cells,
      genes,
      contrasts
    }
  })
  return {
    replicateGroupSize: groupSizes.size === 1 ? [...groupSizes][0] : undefined,
    scale: logScale ? 'log2' : 'linear',
    factors,
    ...(shared ? { sharedBaseline: shared } : null),
    terms,
    slices,
    context,
    fixed,
    ...(prior ? { prior } : null)
  }
}

/** What a result keeps of a run: the model's terms and per-gene fits (tests, attribution) per
 *  slice. The contrasts are the result's rows already; the prior keeps only its df (its trend is a
 *  function). Saved with the project, where a NaN reads back as null. */
export interface AnovaResult {
  scale: 'log2' | 'linear'
  variance: AnovaVariance
  maxOrder: number
  factors: AnovaFactor[]
  sharedBaseline?: SharedBaseline
  terms: AnovaTerm[]
  context: ConditionKey[]
  fixed: ConditionKey[]
  priorD0?: number
  slices: Array<Omit<AnovaSlice, 'contrasts'>>
}

export function anovaResult(run: AnovaRun, variance: AnovaVariance, maxOrder: number): AnovaResult {
  return {
    scale: run.scale,
    variance,
    maxOrder,
    factors: run.factors,
    ...(run.sharedBaseline ? { sharedBaseline: run.sharedBaseline } : null),
    terms: run.terms,
    context: run.context,
    fixed: run.fixed,
    ...(run.prior ? { priorD0: run.prior.d0 } : null),
    slices: run.slices.map(({ context, cells, genes }) => ({ context, cells, genes }))
  }
}
