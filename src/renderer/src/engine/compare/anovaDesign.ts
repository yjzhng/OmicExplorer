/**
 * The n-way ANOVA's model matrix and least squares: the deviation-coded design (factors, slopes
 * and their interactions as columns), a QR basis of a set of its columns, and projecting a gene's
 * values onto it for the fitted values and residual sum of squares.
 */
import { type AnovaFactor, type AnovaTerm, factorWidth, type SharedBaseline } from './anova'

// ── design ───────────────────────────────────────────────────────────────────────────────────

/** The model matrix's columns: the intercept, then each term's (deviation-coded: a factor of L
 *  levels gives L − 1 columns, level k < L − 1 as 1 at k and −1 at the last level; a slope one
 *  column, x minus its centre; an interaction's columns are the products of its factors'). `term[c]`
 *  is column c's term (−1 = the intercept). */
export interface Design {
  term: number[]
  /** the model row of a design cell (level index per factor); `at` places slope factors at an x of
   *  their own instead (a contrast's per-unit change, between levels) */
  rowOf: (cell: number[], at?: Partial<Record<number, number>>) => number[]
  /** a slope factor's centre on x: the levels' mean, or a shared baseline's lowest level */
  centre: (f: number) => number
}

export function buildDesign(
  factors: AnovaFactor[],
  terms: AnovaTerm[],
  shared?: SharedBaseline
): Design {
  const centres = factors.map((f, i) =>
    !f.x ? 0 : shared?.slope === i ? Math.min(...f.x) : f.x.reduce((a, v) => a + v, 0) / f.x.length
  )
  // under a shared baseline the factor is coded over its treated levels; its control is all 0
  const coded = factors.map((f, i) =>
    shared?.factor === i ? f.levels.filter((l) => l !== shared.control) : f.levels
  )
  const code = (f: number, level: number, at?: number): number[] => {
    const x = factors[f].x
    if (x) return [(at ?? x[level]) - centres[f]]
    const k = coded[f].indexOf(factors[f].levels[level])
    const L = coded[f].length
    return Array.from({ length: L - 1 }, (_, j) => (k === j ? 1 : k === L - 1 ? -1 : 0))
  }
  const term: number[] = [-1]
  const width = terms.map((t) => t.factors.reduce((w, f) => w * factorWidth(factors, f, shared), 1))
  terms.forEach((_, ti) => {
    for (let k = 0; k < width[ti]; k++) term.push(ti)
  })
  return {
    term,
    centre: (f) => centres[f],
    rowOf: (cell, at) => {
      const row = [1]
      for (const t of terms) {
        let cols = [1]
        for (const f of t.factors) {
          const c = code(f, cell[f], at?.[f])
          cols = cols.flatMap((a) => c.map((b) => a * b))
        }
        row.push(...cols)
      }
      return row
    }
  }
}

/** A least-squares fit's reusable part for one model and one pattern of observed cells: the kept
 *  columns' orthonormal basis (Q, n × k) and R (k × k, upper triangular). Columns the observed
 *  cells can't separate from earlier ones are dropped (modified Gram–Schmidt with a tolerance). */
export interface Basis {
  cols: number[]
  Q: Float64Array[]
  R: number[][]
}

export function basisOf(X: number[][], cols: number[]): Basis {
  const n = X.length
  const kept: number[] = []
  const Q: Float64Array[] = []
  const R: number[][] = []
  for (const c of cols) {
    const v = new Float64Array(n)
    let norm0 = 0
    for (let i = 0; i < n; i++) {
      v[i] = X[i][c]
      norm0 += v[i] * v[i]
    }
    if (!(norm0 > 0)) continue
    const r: number[] = []
    for (let j = 0; j < Q.length; j++) {
      let d = 0
      for (let i = 0; i < n; i++) d += Q[j][i] * v[i]
      r.push(d)
      for (let i = 0; i < n; i++) v[i] -= d * Q[j][i]
    }
    let norm = 0
    for (let i = 0; i < n; i++) norm += v[i] * v[i]
    if (norm <= 1e-10 * norm0) continue
    const s = Math.sqrt(norm)
    for (let i = 0; i < n; i++) v[i] /= s
    // R gains this column: its projections on the earlier basis vectors above, its norm on the
    // diagonal
    R.forEach((row, j) => row.push(r[j]))
    R.push([...new Array<number>(kept.length).fill(0), s])
    kept.push(c)
    Q.push(v)
  }
  return { cols: kept, Q, R }
}

/** Q'y and the residual sum of squares of y on a basis. */
export function project(b: Basis, y: number[]): { qy: number[]; rss: number } {
  let yy = 0
  for (const v of y) yy += v * v
  const qy = b.Q.map((q) => {
    let d = 0
    for (let i = 0; i < y.length; i++) d += q[i] * y[i]
    return d
  })
  const rss = Math.max(0, yy - qy.reduce((s, v) => s + v * v, 0))
  return { qy, rss }
}

/** Solve R x = z (back substitution). */
export function backSolve(R: number[][], z: number[]): number[] {
  const k = z.length
  const x = new Array<number>(k).fill(0)
  for (let i = k - 1; i >= 0; i--) {
    let s = z[i]
    for (let j = i + 1; j < k; j++) s -= R[i][j] * x[j]
    x[i] = s / R[i][i]
  }
  return x
}

/** Solve Rᵀ x = g (forward substitution) — ‖x‖² is g'(X'X)⁻¹g, a fitted contrast's variance factor. */
export function forwardSolveT(R: number[][], g: number[]): number[] {
  const k = g.length
  const x = new Array<number>(k).fill(0)
  for (let i = 0; i < k; i++) {
    let s = g[i]
    for (let j = 0; j < i; j++) s -= R[j][i] * x[j]
    x[i] = s / R[i][i]
  }
  return x
}
