/** The enrichment plot's GSEA ridgeline: each set's member-log₂FC distribution as a stacked
 *  density ridge on the real log₂FC axis (up sets right of 0, down sets left), the all-genes
 *  reference ridge at the midline, the leading-edge genes as dots along each baseline. */
import type { EnrichData, EnrichTerm } from '../../engine'
import { tooltip } from '../../ui/plot/condTooltip'
import type { PlotLabel } from '../../ui/plot/PlotlyChart'
import { axisBase } from '../../ui/app/theme'
import {
  axisTitle,
  categoryLegend,
  frame,
  hexA,
  labelTextBudget,
  legendKeys,
  margins,
  minFigureHeight,
  minFigureWidth,
  moduleBars,
  moduleRoom,
  moduleTargets,
  PLAIN_RIGHT,
  termAxis,
  termGroups,
  termLabels,
  termModuleGroups
} from './chrome'
import type { FigureContext } from './figure'

// ── ridgeline (GSEA only): each set's member-log₂FC distribution as a stacked density ridge,
//    on the real log₂FC axis, so up sets sit right of 0 and down sets left. ──────────────────
export function ridgeFigure(c: FigureContext) {
  const {
    enrich,
    title,
    measure,
    comparison,
    upColor,
    downColor,
    noneColor,
    modules,
    byCategory,
    catRank,
    figW,
    legendBudget,
    legendOff,
    p,
    groupOpts,
    modOpts,
    main,
    chosenView,
    topFirst,
    nothing
  } = c
  // a view's sets with a distribution, ascending NES → index 0 (bottom) is the most
  // down-regulated set, top the most up
  const setsOf = (d: EnrichData): EnrichTerm[] =>
    [...d.up, ...d.down]
      .filter((t) => (t.dist?.length ?? 0) > 0)
      .sort((a, b) => (a.nes ?? 0) - (b.nes ?? 0))
  // With modules: module by module (a term in none on its own), each placed by its most
  // extreme NES, its sets within by category (if so ordered), then NES. Else by category first:
  // the categories top → bottom in the fixed order, each's sets by NES (most up at the top) —
  // index 0 is the bottom, so the last category comes first.
  const unitOf = (t: EnrichTerm): string => modules?.get(t.term) ?? `\u0000${t.term}`
  const stack = (terms: EnrichTerm[]): EnrichTerm[] => {
    const unitNes = new Map<string, number>()
    if (modules)
      for (const t of terms) {
        const u = unitOf(t)
        const v = t.nes ?? 0
        const k = unitNes.get(u)
        if (k === undefined || Math.abs(v) > Math.abs(k)) unitNes.set(u, v)
      }
    return modules
      ? [...terms].sort(
          (a, b) =>
            unitNes.get(unitOf(a))! - unitNes.get(unitOf(b))! ||
            unitOf(a).localeCompare(unitOf(b)) ||
            (byCategory ? catRank(b.category) - catRank(a.category) : 0) ||
            (a.nes ?? 0) - (b.nes ?? 0)
        )
      : byCategory
        ? [...terms].sort(
            (a, b) => catRank(b.category) - catRank(a.category) || (a.nes ?? 0) - (b.nes ?? 0)
          )
        : terms
  }
  const mainSets = stack(setsOf(main))
  if (mainSets.length === 0) return nothing
  const names = (ts: EnrichTerm[]): string[] => ts.map((t) => t.term)
  // the choice, made over the sets shown without one
  const shown = stack(
    setsOf(
      chosenView(
        termGroups(mainSets, groupOpts),
        termModuleGroups(topFirst(names(mainSets)), modules, modOpts)
      )
    )
  )
  // Every set the plot shows, with a choice or without — for the legend (its chips stay put
  // as you choose; a choice's sets can add ones of their own, after), the x range and the
  // labels' margin.
  const terms = [...new Set([...mainSets, ...shown])]
  const g = termGroups(terms, groupOpts)
  const mg = termModuleGroups(
    [...topFirst(names(mainSets)), ...topFirst(names(shown))],
    modules,
    modOpts
  )
  const room = moduleRoom(!!modules)
  const L = termLabels(g, labelTextBudget(figW, PLAIN_RIGHT + room), p)
  // Build the row list, slotting the global (all-genes) reference ridge at the NES≈0 midline —
  // between the down sets (below) and the up sets (above); stacked by category there's no
  // midline, so at the bottom.
  interface Row {
    label: string
    dist: number[]
    hue: string
    ref: boolean
    /** the term's own id (`term:` + its name — apart from any gene's): hovering its ridge or
     *  label focuses it, a click selects its genes. Null for the reference row. */
    id: string | null
    hover: string
    /** leading-edge genes to mark along the baseline (empty for the reference row); `ids` are
     *  the uniqIDs (for cross-view hover linking), aligned to names/x. */
    lead: { x: number[]; names: string[]; ids: string[] }
    /** KEGG top-level category (undefined for GO source / the reference row) */
    category?: string
  }
  const setLabel = (t: EnrichTerm): string => L.fit(`${t.term} (${t.setSize})`)
  const rows: Row[] = shown.map((t) => ({
    label: setLabel(t),
    dist: t.dist as number[],
    hue: (t.nes ?? 0) >= 0 ? upColor : downColor,
    ref: false,
    id: `term:${t.term}`,
    hover: tooltip(
      {
        title: t.term,
        values: [
          ['NES', (t.nes ?? 0).toFixed(2)],
          ['p.adj', t.pAdjust.toExponential(2)],
          ['set', t.setSize],
          [`median ${measure}`, med(t.dist as number[]).toFixed(2)]
        ]
      },
      p.textMuted
    ),
    lead: { x: t.leadingDist ?? [], names: t.genes, ids: t.geneIds ?? t.genes },
    category: t.category
  }))
  const globalDist = enrich.ranked && enrich.ranked.length > 1 ? enrich.ranked : null
  if (globalDist) {
    const nDown = byCategory || modules ? 0 : shown.filter((t) => (t.nes ?? 0) < 0).length
    rows.splice(nDown, 0, {
      label: L.fit(`all genes (${globalDist.length})`),
      dist: globalDist,
      hue: noneColor,
      ref: true,
      id: null,
      hover: tooltip(
        {
          title: 'all genes',
          conds: [['set', 'reference']],
          values: [
            ['genes', globalDist.length],
            [`median ${measure}`, med(globalDist).toFixed(2)]
          ]
        },
        p.textMuted
      ),
      lead: { x: [], names: [], ids: [] }
    })
  }

  // The x range over every set shown (and the reference), with a choice or without (`terms`) —
  // so choosing never rescales or moves the axis, but for a chosen set reaching past it.
  let lo = Infinity
  let hi = -Infinity
  for (const dist of [...terms.map((t) => t.dist as number[]), ...(globalDist ? [globalDist] : [])])
    for (const v of dist) {
      if (v < lo) lo = v
      if (v > hi) hi = v
    }
  if (!(hi > lo)) {
    hi = lo + 1
    lo -= 1
  }
  const pad = (hi - lo) * 0.08
  lo -= pad
  hi += pad
  const G = 128
  const grid = Array.from({ length: G }, (_, i) => lo + ((hi - lo) * i) / (G - 1))
  const dens = rows.map((row) => kde(row.dist, grid))
  const maxD = Math.max(1e-9, ...dens.flat())
  const step = 1
  const overlap = 1.9
  // The top of the drawn ridges: each one's own peak above its baseline (the tallest any could
  // reach, overlap, is the highest density of all — usually not the top row's, which left an
  // empty band over the plot up to it).
  const ridgeTop = Math.max(
    ...dens.map((d, r) => r * step + (Math.max(0, ...d) / maxD) * overlap * step)
  )
  const data: Record<string, unknown>[] = rows.map((row, r) => {
    const base = r * step
    const topY = dens[r].map((v) => base + (v / maxD) * overlap * step)
    return {
      type: 'scatter',
      mode: 'lines',
      __oeNoLabel: true,
      x: [...grid, ...[...grid].reverse()],
      y: [...topY, ...grid.map(() => base)],
      fill: 'toself',
      fillcolor: hexA(row.hue, 0.32),
      line: { width: 0 },
      // Hovered as a whole, with no tooltip of its own (a fill's floats off its shape): it
      // focuses its term — the other ridges fade, its label bolds, its genes light — and a
      // click selects those genes. Its id on every point, for the focus layer (__oeOwnIds).
      ...(row.id
        ? {
            hoveron: 'fills',
            hoverinfo: 'none',
            __oeOwnIds: true,
            __oeId: row.id,
            customdata: grid.map(() => row.id).concat(grid.map(() => row.id))
          }
        : { hoverinfo: 'skip' })
    }
  })
  // Overlay the leading-edge genes as dots along each ridge's baseline (drawn after all fills
  // so they sit on top). A thin white edge keeps them legible over the coloured density.
  // Density-managed labels for the leading-edge dots: PlotlyChart's collision layer places the
  // highest-|log₂FC| ones that fit the current view (crowded ones hide; zooming in surfaces more).
  const labels: PlotLabel[] = []
  rows.forEach((row, r) => {
    if (row.ref || row.lead.x.length === 0) return
    data.push({
      type: 'scatter',
      mode: 'markers',
      __oeNoLabel: true,
      x: row.lead.x,
      y: row.lead.x.map(() => r * step),
      // customdata = uniqID drives the shared hover link (volcano/MA/etc.); the name is in `text`.
      customdata: row.lead.ids,
      text: row.lead.names,
      hovertemplate: tooltip({ title: '%{text}', values: [['log₂FC', '%{x:.2f}']] }, p.textMuted, {
        template: true
      }),
      marker: { size: 5, color: row.hue, line: { width: 0.5, color: p.bg }, opacity: 0.95 }
    })
    // Leading-edge genes are shown as dots only (names appear on hover); no baseline labels.
  })
  const legend = categoryLegend(g, legendOff, legendBudget, p, mg)
  const tickLabel = (i: number, active: boolean, anyActive: boolean): string =>
    L.tick(rows[i].label, rows[i].category, active, anyActive)
  // The left margin over every set shown, with a choice or without (`terms`), so choosing
  // keeps the plot in place; the reference's label too.
  const margin = margins(
    L.marginLeft([
      ...terms.map((t) => ({ fitted: setLabel(t), category: t.category })),
      ...(globalDist ? [{ fitted: L.fit(`all genes (${globalDist.length})`) }] : [])
    ]) + room,
    legend
  )
  // up to the highest ridge, with the top row's label clear of the edge
  const yTop = Math.max((rows.length - 1) * step + 0.6, ridgeTop + 0.15)
  const lay: Record<string, unknown> = {
    ...frame(p, title),
    margin,
    annotations: [
      // the measure and the comparison it's of ("interaction log₂FC · KO|WT × Amk|H2O"); the
      // measure alone when the facet holds several comparisons
      axisTitle(comparison ? `${measure} · ${comparison}` : measure, legendBudget, margin, p),
      ...legend.annotations
    ],
    xaxis: {
      ...axisBase(p),
      zeroline: true,
      zerolinecolor: p.axis,
      showgrid: true,
      // Fixed to the ridges' padded span: autorange pads for marker size, so a hovered (enlarged)
      // gene dot at the far left/right — the top or bottom of the ranking — widened the range and
      // nudged the whole plot.
      range: [lo, hi]
    },
    yaxis: termAxis(p, {
      tickvals: rows.map((_, r) => r * step),
      ticktext: rows.map((_, i) => tickLabel(i, false, false)),
      range: [-0.6, yTop],
      standoff: room
    }),
    shapes: modules
      ? moduleBars(
          rows.map((r) => (r.id ? modules.get(r.id.slice('term:'.length)) : undefined)),
          (i) => i * step,
          mg.color
        )
      : []
  }
  // Bold a pathway's label (and its category legend entry) when a hovered/pinned gene is one of
  // its leading-edge genes.
  const boldTicks = {
    // bold while one of its genes is active, or the term itself (its ridge or label hovered)
    // a term's label bolds with the term itself — hovered, or selected (all its genes are) —
    // not with any one of its genes, which many terms share
    genesByTick: rows.map((r) => (r.id ? [r.id] : [])),
    tickLabel,
    // its category's and its module's chips bold with it
    categoryByTick: rows.map((r) =>
      legendKeys(r.category, r.id ? mg.of(r.id.slice('term:'.length)) : undefined)
    ),
    legendItemText: legend.itemText,
    // a label hovers / selects its term, as its ridge does
    idByTick: rows.map((r) => r.id)
  }
  // A ridge's (or label's) term id → its genes, which a click selects; a gene dot pins itself.
  const genesById = new Map<string, string[]>()
  for (const r of rows) if (r.id) genesById.set(r.id, r.lead.ids)
  // a module's bar: its sets together
  const memberIds = moduleTargets(
    rows.map((r) => (r.id ? mg.of(r.id.slice('term:'.length)) : undefined)),
    rows.map((r) => (r.id ? [r.id] : [])),
    genesById
  )
  return {
    data,
    layout: lay,
    labels,
    labelColor: p.text,
    boldTicks,
    genesById,
    memberIds,
    minWidth: minFigureWidth(PLAIN_RIGHT),
    // the y range in rows (a row `step` apart)
    minHeight: minFigureHeight(margin, (yTop + 0.6) / step)
  }
}

/** Gaussian kernel density of `values` sampled on `grid` (Silverman bandwidth, floored). */
function kde(values: number[], grid: number[]): number[] {
  const n = values.length
  const mean = values.reduce((a, b) => a + b, 0) / n
  const sd = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, n - 1))
  let h = 1.06 * sd * Math.pow(n, -1 / 5)
  if (!(h > 0)) h = (Math.max(...values) - Math.min(...values)) / 10 || 0.3
  h = Math.max(h, 1e-3)
  const c = 1 / (n * h * Math.sqrt(2 * Math.PI))
  return grid.map((x) => {
    let s = 0
    for (const v of values) {
      const z = (x - v) / h
      s += Math.exp(-0.5 * z * z)
    }
    return c * s
  })
}

/** Median of a numeric array (does not mutate). */
function med(values: number[]): number {
  const s = [...values].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
