/** What the curve-fit QC checks share: the residual dots as the point plots draw them
 *  (pointTrace — per-point ids, each standing for its gene: genesByPoint), their colour per
 *  comparison, the point cap's share per trace, the tooltip's comparison and dose lines, and the
 *  axis ranges (symmetric about zero, or padded). */
import { type StoredScale, xUnits } from '../../engine'
import type { PointStyle } from '../../graph/config/plotStyle'
import { condLine } from '../../ui/plot/condTooltip'
import type { ResolvedGroup } from '../../ui/plot/pointStyle'
import { CATEGORICAL, PALETTES } from '../../ui/app/theme'

/** A trace's share of the plot's point cap: in proportion to its points among the plot's `total`
 *  (rounded down, so the shares never sum past the cap). */
export const capShare = (n: number, total: number, cap: number): number =>
  total <= cap ? n : Math.floor((cap * n) / total)

/** A tooltip's comparison line — only when several comparisons share the plot (one alone is the
 *  facet on show). Inside the tooltip, not Plotly's side box (`<extra>`): that floats beside it in
 *  the trace's colour, which every view keeps off. */
export const cmpLine = (comparisons: string[], i: number, p: { textMuted: string }): string =>
  comparisons.length > 1 ? `<br>${condLine('comparison', comparisons[i], p.textMuted)}` : ''

/** A fit's x (log₁₀ dose, or steps on a linear axis: `sc`) as the dose itself, three significant
 *  figures. */
export const doseLabel = (x: number, sc: StoredScale): string =>
  String(Number(xUnits(sc, x).toPrecision(3)))

export type Palette = (typeof PALETTES)[keyof typeof PALETTES]
export type Built = { data: Record<string, unknown>[]; layout: Record<string, unknown> }

/** One residual as a point: where it's drawn, its gene, and what the hover says of it. */
export interface DotPoint {
  x: number
  y: number
  id?: string
  where?: string
}

/** A residual trace's per-point genes (beside its own-id customdata) — see pointTrace. */
const POINT_GENES = '__oeGenes'

/** A residual dot's gene, by its own id, over the traces drawn (pointTrace's). */
export function genesByPoint(data: Record<string, unknown>[]): Map<string, string> {
  const out = new Map<string, string>()
  for (const t of data) {
    const ids = t.customdata
    const genes = t[POINT_GENES]
    if (!t.__oeOwnIds || !Array.isArray(ids) || !Array.isArray(genes)) continue
    for (let k = 0; k < ids.length; k++) {
      const g = genes[k]
      if (typeof ids[k] === 'string' && typeof g === 'string') out.set(ids[k], g)
    }
  }
  return out
}

/** A group's points as the point plots draw them (MAView, VolcanoView): an SVG scatter whose
 *  customdata are ids PlotlyChart highlights by — so it rings and labels a hovered or pinned point
 *  with its shared overlay, dims the rest, and a legend click selects the group — styled by the
 *  group (size, opacity, outline, its own highlight).
 *
 *  The ids are each POINT's own (__oeOwnIds, as the enrichment plot's terms), not its gene's: a
 *  gene has a residual at every dose and replicate, in both groups, so gene ids would light a
 *  gene's every dot on hover and make a legend click select every gene. Each point's id is the
 *  view (`scope`), the trace's name and its place in it — stable across redraws (the thinning is
 *  deterministic), and apart between views, so a pin doesn't land on another dot after a switch.
 *  Each point still stands for its gene (POINT_GENES, read by pinIdsOf): a click selects the gene
 *  — in every plot, its residuals here all lit — and a gene hovered elsewhere lights its dots. */
export function pointTrace(
  pts: DotPoint[],
  g: ResolvedGroup,
  color: string,
  name: string,
  o: {
    /** the view the points belong to (their ids' namespace) */
    scope: string
    legendgroup?: string
    hover: string
    displayMap: Record<string, string>
    p: Palette
  }
): Record<string, unknown> {
  return {
    type: 'scatter',
    mode: 'markers',
    name,
    showlegend: g.legend,
    ...(o.legendgroup ? { legendgroup: o.legendgroup } : {}),
    __oeEmph: g.highlight,
    __oeOwnIds: true,
    x: pts.map((q) => q.x),
    y: pts.map((q) => q.y),
    text: pts.map((q) => (q.id && o.displayMap[q.id]) || q.id || ''),
    hovertext: pts.map((q) => q.where ?? ''),
    customdata: pts.map((_, k) => `residual|${o.scope}|${name}|${k}`),
    // each point's gene, for pinIdsOf: a click selects it, and it lights with it in every plot
    [POINT_GENES]: pts.map((q) => q.id ?? null),
    hovertemplate: o.hover,
    marker: {
      color,
      size: g.size,
      opacity: g.opacity,
      line: { width: g.outline, color: g.outlineColor ?? o.p.text }
    }
  }
}

/** The colour a comparison's marks take: its own when several are shown (unless the group's colour
 *  was set), else the group's. */
export function markColor(
  style: PointStyle | undefined,
  g: ResolvedGroup,
  i: number,
  many: boolean
): string {
  return many && !style?.groups?.[g.key]?.color ? CATEGORICAL[i % CATEGORICAL.length] : g.color
}

/** The residual axis fitted symmetric about zero to 99.9% of the residuals (as the dose view). */
export function fitSym(res: number[]): [number, number] | undefined {
  const abs = res.map(Math.abs).sort((x, y) => x - y)
  if (!abs.length) return undefined
  const at = (abs.length - 1) * 0.999
  const lo = Math.floor(at)
  const q = abs[lo] + (abs[Math.min(lo + 1, abs.length - 1)] - abs[lo]) * (at - lo)
  const a = (q || abs[abs.length - 1] || 0.05) * 1.05
  return [-a, a]
}

/** An axis range over `vs`, padded 5% (pinned, as the point plots do, so it never re-pads when a
 *  hovered point's overlay grows at an edge). */
export function padded(vs: number[]): [number, number] | undefined {
  let lo = Infinity
  let hi = -Infinity
  for (const v of vs) {
    if (v < lo) lo = v
    if (v > hi) hi = v
  }
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return undefined
  const pad = (hi - lo || 1) * 0.05
  return [lo - pad, hi + pad]
}
