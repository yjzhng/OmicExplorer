/**
 * The n-way ANOVA's linear contrasts of fitted cell means: each contrast's weights over a slice's
 * cells, its model rows (with a slope side, its change per unit of x), the cells it reads and
 * whether a gene's measured cells support it — and, for the preview, whether a contrast can run on
 * a set of cells.
 */
import {
  type AnovaContrast,
  type AnovaFactor,
  type AnovaTerm,
  type ContrastSide,
  isSlopeSide,
  type SharedBaseline
} from './anova'
import { buildDesign, type Design } from './anovaDesign'

/** A contrast's weights over a slice's cells (by index): its sides' cells, averaged equally over
 *  every other factor's levels present at all of them. Empty when a cell it needs is absent. */
export function contrastWeights(
  factors: AnovaFactor[],
  ct: AnovaContrast,
  cells: number[][]
): Array<{ cell: number; weight: number }> {
  const sides = (ct.kind === 'main' ? [ct.a] : [ct.a, ct.b, ...(ct.rest ?? [])]).filter(
    (sd): sd is { factor: number; num: string; den: string } => !isSlopeSide(sd)
  )
  const lv = sides.map((sd) => ({
    f: sd.factor,
    num: factors[sd.factor].levels.indexOf(sd.num),
    den: factors[sd.factor].levels.indexOf(sd.den)
  }))
  if (lv.some((s) => s.num < 0 || s.den < 0)) return []
  // the corners: each side at num (+1) or den (−1); the sign is their product
  const corners: Array<{ at: Array<[number, number]>; sign: number }> = [{ at: [], sign: 1 }]
  for (const s of lv)
    corners.splice(
      0,
      corners.length,
      ...corners.flatMap((c) => [
        { at: [...c.at, [s.f, s.num] as [number, number]], sign: c.sign },
        { at: [...c.at, [s.f, s.den] as [number, number]], sign: -c.sign }
      ])
    )
  const fixedF = new Set(lv.map((s) => s.f))
  const others = factors.map((_, i) => i).filter((i) => !fixedF.has(i))
  // the other factors' level combinations present at every corner
  const otherKey = (c: number[]): string => others.map((i) => c[i]).join(',')
  const at = (c: number[], corner: (typeof corners)[number]): boolean =>
    corner.at.every(([f, l]) => c[f] === l)
  const combos = corners
    .map((corner) => new Set(cells.filter((c) => at(c, corner)).map(otherKey)))
    .reduce((a, b) => new Set([...a].filter((k) => b.has(k))))
  if (!combos.size) return []
  const out: Array<{ cell: number; weight: number }> = []
  for (const corner of corners)
    cells.forEach((c, i) => {
      if (at(c, corner) && combos.has(otherKey(c)))
        out.push({ cell: i, weight: corner.sign / combos.size })
    })
  return out
}

/**
 * A contrast as model rows with weights (Σ weight · row · coefficients is its estimate), the cells
 * it reads, and whether a gene's measured cells support it. Over levels only, the fitted means of
 * its cells (contrastWeights). With a slope side, its change per unit of x: the model row at the
 * slope's centre + 1 against at its centre (its per-unit slope; at a shared baseline, from the
 * baseline), times the categorical sides' corners, the other factors averaged as before (another
 * slope at its centre). A gene supports it when, at every categorical corner, it was measured at
 * two or more of each slope side's levels — under a shared baseline the control's cells (the
 * slope's lowest level) count for every level, and the control's own corner drops out (it has no
 * slope: a level's contrast against it is the level's own slope from the baseline).
 */
export function contrastRows(
  factors: AnovaFactor[],
  ct: AnovaContrast,
  cells: number[][],
  design: Pick<Design, 'rowOf' | 'centre'>,
  shared?: SharedBaseline
): {
  rows: Array<{ row: number[]; weight: number }>
  cells: number[]
  measured: (seen: Set<number>) => boolean
} {
  const all: ContrastSide[] = ct.kind === 'main' ? [ct.a] : [ct.a, ct.b, ...(ct.rest ?? [])]
  const slopes = all.filter(isSlopeSide).map((sd) => sd.factor)
  if (!slopes.length) {
    const w = contrastWeights(factors, ct, cells)
    return {
      rows: w.map(({ cell, weight }) => ({ row: design.rowOf(cells[cell]), weight })),
      cells: w.map((x) => x.cell),
      measured: (seen) => w.every(({ cell }) => seen.has(cell))
    }
  }
  const cat = all.filter(
    (sd): sd is { factor: number; num: string; den: string } => !isSlopeSide(sd)
  )
  const lv = cat.map((sd) => ({
    f: sd.factor,
    num: factors[sd.factor].levels.indexOf(sd.num),
    den: factors[sd.factor].levels.indexOf(sd.den)
  }))
  const none = { rows: [], cells: [], measured: () => false }
  if (lv.some((x) => x.num < 0 || x.den < 0)) return none
  const ctrl = shared ? factors[shared.factor].levels.indexOf(shared.control) : -1
  // the categorical corners, signed
  let corners: Array<{ at: Array<[number, number]>; sign: number }> = [{ at: [], sign: 1 }]
  for (const x of lv)
    corners = corners.flatMap((c) => [
      { at: [...c.at, [x.f, x.num] as [number, number]], sign: c.sign },
      { at: [...c.at, [x.f, x.den] as [number, number]], sign: -c.sign }
    ])
  const sideF = new Set([...lv.map((x) => x.f), ...slopes])
  const others = factors.map((_, i) => i).filter((i) => !sideF.has(i) && !factors[i].x)
  const otherKey = (c: number[]): string => others.map((i) => c[i]).join(',')
  const atCorner = (c: number[], corner: (typeof corners)[number]): boolean =>
    corner.at.every(([f, l]) => c[f] === l || (shared?.factor === f && c[f] === ctrl))
  // the other categorical factors' combinations present at every corner
  const combos = corners
    .map((corner) => new Set(cells.filter((c) => atCorner(c, corner)).map(otherKey)))
    .reduce((a, b) => new Set([...a].filter((k) => b.has(k))))
  if (!combos.size) return none
  const rows: Array<{ row: number[]; weight: number }> = []
  const read = new Set<number>()
  const needs: Array<{ cells: number[]; slope: number }> = []
  for (const corner of corners)
    for (const k of combos) {
      // under a shared baseline the control has no slope (it exists at the baseline only): its
      // corner adds nothing, so a level's row is its own slope from the baseline
      const isCtrl = corner.at.some(([f, l]) => shared?.factor === f && l === ctrl)
      if (isCtrl) continue
      const cell = factors.map(() => 0)
      for (const [f, l] of corner.at) cell[f] = l
      const ks = k ? k.split(',').map(Number) : []
      others.forEach((i, j) => (cell[i] = ks[j]))
      // every slope at its centre; each slope side, one up
      const base: Partial<Record<number, number>> = {}
      factors.forEach((f, i) => {
        if (f.x) base[i] = design.centre(i)
      })
      let parts: Array<{ at: Partial<Record<number, number>>; sign: number }> = [
        { at: base, sign: 1 }
      ]
      for (const f of slopes)
        parts = parts.flatMap((p) => [
          { at: { ...p.at, [f]: design.centre(f) + 1 }, sign: p.sign },
          { at: p.at, sign: -p.sign }
        ])
      for (const p of parts)
        rows.push({
          row: design.rowOf(cell, p.at),
          weight: (corner.sign * p.sign) / combos.size
        })
      const here = cells
        .map((c, i) => ({ c, i }))
        .filter(
          ({ c }) =>
            corner.at.every(([f, l]) => c[f] === l) && others.every((o, j) => c[o] === ks[j])
        )
        .map(({ i }) => i)
      {
        const baseCells = shared
          ? cells
              .map((c, i) => ({ c, i }))
              .filter(
                ({ c }) => c[shared.factor] === ctrl && others.every((o, j) => c[o] === ks[j])
              )
              .map(({ i }) => i)
          : []
        for (const f of slopes) needs.push({ cells: [...here, ...baseCells], slope: f })
      }
      here.forEach((i) => read.add(i))
    }
  return {
    rows,
    cells: [...read],
    measured: (seen) =>
      needs.every(
        (n) => new Set(n.cells.filter((i) => seen.has(i)).map((i) => cells[i][n.slope])).size >= 2
      )
  }
}

/** Whether a contrast has the cells it needs on a set of design cells (the preview's question):
 *  its rows over these cells, with a gene measured in every one of them. */
export function contrastRuns(
  factors: AnovaFactor[],
  terms: AnovaTerm[],
  ct: AnovaContrast,
  cells: number[][],
  shared?: SharedBaseline
): boolean {
  const cr = contrastRows(factors, ct, cells, buildDesign(factors, terms, shared), shared)
  return cr.rows.length > 0 && cr.measured(new Set(cells.map((_, i) => i)))
}
