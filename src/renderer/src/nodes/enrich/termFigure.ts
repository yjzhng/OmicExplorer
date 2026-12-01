/** The enrichment plot's diverging terms (ORA, or GSEA not as ridges): enriched terms share one
 *  y axis, down-regulated hits extending left of centre and up-regulated right — as bars
 *  (±−log₁₀ FDR) or lollipop dots (±gene ratio or |NES|, size = hits, colour = −log₁₀ FDR), the
 *  dot style with its size key and colourbars in the right margin. */
import { type EnrichTerm, moduleParts } from '../../engine'
import { measureText } from '../../ui/plot/legendChips'
import { tooltip } from '../../ui/plot/condTooltip'
import type { PlotLabel } from '../../ui/plot/PlotlyChart'
import { axisBase, PLOT_TEXT, plotFontCss } from '../../ui/app/theme'
import {
  axisTitle,
  categoryLegend,
  frame,
  hexA,
  labelTextBudget,
  legendKeys,
  MARGIN_BOTTOM,
  margins,
  minFigureHeight,
  minFigureWidth,
  moduleBars,
  moduleRoom,
  moduleTargets,
  note,
  PLAIN_RIGHT,
  termAxis,
  termGroups,
  termLabels,
  termModuleGroups
} from './chrome'
import type { FigureContext } from './figure'

/** The dot or bar figure for `c` (style 'dot' or 'bar'; 'ridge' without GSEA draws as dots). */
export function termFigure(c: FigureContext) {
  const {
    enrich,
    style,
    title,
    comparison,
    upColor,
    downColor,
    modules,
    byCategory,
    catRank,
    figW,
    legendBudget,
    heightBudget,
    legendOff,
    p,
    halves,
    gsea,
    groupOpts,
    modOpts,
    main,
    chosenView,
    topFirst,
    nothing
  } = c
  const negLog = (v: number): number => -Math.log10(Math.max(v, 1e-300))
  // Magnitude a term extends from centre. Bar: −log₁₀ FDR. Dot: gene ratio (ORA) or |NES| (GSEA).
  const mag = (t: EnrichTerm): number =>
    style === 'bar' ? negLog(t.pAdjust) : gsea ? Math.abs(t.nes ?? 0) : t.geneRatio
  const geneList = (g: string[]): string =>
    g.length <= 10 ? g.join(', ') : `${g.slice(0, 10).join(', ')} +${g.length - 10} more`
  const hover = (terms: EnrichTerm[], n: number, dir: string): string[] =>
    terms.map(
      (t) =>
        tooltip(
          {
            title: t.term,
            conds: [['direction', dir]],
            values: gsea
              ? [
                  ['NES', (t.nes ?? 0).toFixed(2)],
                  ['p.adj', t.pAdjust.toExponential(2)],
                  ['leading edge', `${t.count}/${t.setSize}`]
                ]
              : [
                  ['genes', `${t.count}/${n}`],
                  ['gene ratio', t.geneRatio.toFixed(3)],
                  ['in set', t.setSize],
                  ['fold', t.fold.toFixed(2)],
                  ['p.adj', t.pAdjust.toExponential(2)]
                ]
          },
          p.textMuted
        ) + `<br>${geneList(t.genes)}`
    )

  // Shared y order: union of both directions' terms, most significant at TOP. A category axis
  // stacks index 0 at the bottom, so sort ascending by best −log₁₀ FDR (least significant first).
  // By category first: the categories top → bottom in the fixed order (the last one first, at
  // the bottom), each's terms by significance.
  // With modules: module by module (a term in none on its own), each placed by its most
  // significant term, its terms within by category (if so ordered), then significance.
  const yOrder = (terms: EnrichTerm[]): string[] => {
    const best = new Map<string, number>()
    const rank = new Map<string, number>()
    for (const t of terms) {
      best.set(t.term, Math.max(best.get(t.term) ?? 0, negLog(t.pAdjust)))
      if (!rank.has(t.term) || t.category) rank.set(t.term, catRank(t.category))
    }
    const unit = (term: string): string => modules?.get(term) ?? `\u0000${term}`
    const unitBest = new Map<string, number>()
    for (const [term, b] of best)
      unitBest.set(unit(term), Math.max(unitBest.get(unit(term)) ?? 0, b))
    // A module's top row is the term it's named after (its most significant over every term
    // computed — the plot's cut can differ by a tie), unless stacked by category within it.
    const rep = (term: string): number => {
      const m = modules?.get(term)
      return !byCategory && m !== undefined && moduleParts(m)?.rep === term ? 1 : 0
    }
    // equally significant: the one the lists give first on top
    return [...best.entries()]
      .map(([term, b], at) => ({ term, b, at }))
      .sort(
        (a, b) =>
          (modules
            ? unitBest.get(unit(a.term))! - unitBest.get(unit(b.term))! ||
              unit(a.term).localeCompare(unit(b.term))
            : 0) ||
          rep(a.term) - rep(b.term) ||
          (byCategory ? rank.get(b.term)! - rank.get(a.term)! : 0) ||
          a.b - b.b ||
          b.at - a.at
      )
      .map((e) => e.term)
  }

  // Term group (a KEGG pathway's category, a Reactome term's top-level pathway, a COG/KOG
  // category's area): its square by each term's label, and the groups present listed above.
  const mainAll = [...main.up, ...main.down]
  if (mainAll.length === 0) return nothing
  const mainOrder = yOrder(mainAll)
  // the choice, made over the terms shown without one
  const view = chosenView(
    termGroups(mainAll, groupOpts),
    termModuleGroups(topFirst(mainOrder), modules, modOpts)
  )
  const up = view.up
  const down = view.down
  const both = [...up, ...down]
  const order = yOrder(both)
  // Every term the plot shows, with a choice or without — for the legend (its chips stay put as
  // you choose; a choice's terms can add ones of their own, after), the scales and the labels'
  // margin: so choosing never rescales or slides the plot but for a chosen term reaching past.
  const all = [...new Set([...mainAll, ...both])]
  const allOrder = [...new Set([...mainOrder, ...order])]
  const catOf = new Map<string, string>()
  for (const t of all) if (t.category && !catOf.has(t.term)) catOf.set(t.term, t.category)
  const g = termGroups(all, groupOpts)
  const mg = termModuleGroups([...topFirst(mainOrder), ...topFirst(order)], modules, modOpts)
  // Each term's highlight ids: its bar's / dot's hover text (what it sets as the hover).
  const idsByTerm = new Map<string, string[]>()
  // A dot's / bar's id (its hover text) → its term's genes, which a click on it selects.
  const genesById = new Map<string, string[]>()
  for (const [terms, n, dir] of [
    [up, enrich.querySize.up, 'up'],
    [down, enrich.querySize.down, 'down']
  ] as const)
    hover(terms, n, dir).forEach((id, k) => {
      const term = terms[k].term
      idsByTerm.set(term, [...(idsByTerm.get(term) ?? []), id])
      genesById.set(id, terms[k].geneIds ?? [])
    })
  const legend = categoryLegend(g, legendOff, legendBudget, p, mg)

  // Size and colour scales over every term shown, with a choice or without (`all`), so choosing
  // doesn't re-scale them.
  const maxCount = Math.max(1, ...all.map((t) => t.count))
  // Dot size: area ∝ hit count, the largest 24px across, none under 10px (sizemin is a radius).
  const SIZE_REF = (2 * maxCount) / 24 ** 2
  const SIZE_MIN = 5
  /** The diameter Plotly draws a count at — its area rule (see renderedSize in PlotlyChart). */
  const dotPx = (v: number): number => 2 * Math.max(Math.sqrt(v / 2 / SIZE_REF), SIZE_MIN)
  // At least to the 0.05 significance level: with nothing significant, a scale fitted to the
  // terms alone would stretch a negligible difference (p.adj 0.97 vs 1) over the whole ramp.
  const maxNegLog = Math.max(-Math.log10(0.05), ...all.map((t) => negLog(t.pAdjust)))

  // Lollipop stems: a thin line from centre (x=0) to each dot, so a dot tracks back to its term.
  // One trace per stem, carrying its dot's id (its hover text — an own id, as the dot's), so a
  // stem fades and stays with its dot when a term is hovered or selected. Its faintness is in its
  // colour, so the fade (a trace opacity) dims it further rather than resetting it.
  const stems = (
    terms: EnrichTerm[],
    n: number,
    sign: 1 | -1,
    dir: string,
    hue: string
  ): Record<string, unknown>[] => {
    const ids = hover(terms, n, dir)
    return terms.map((t, k) => ({
      type: 'scatter',
      mode: 'lines',
      __oeNoLabel: true,
      __oeOwnIds: true,
      x: [0, sign * mag(t)],
      y: [t.term, t.term],
      customdata: [ids[k], ids[k]],
      hoverinfo: 'skip',
      showlegend: false,
      line: { color: hexA(hue, 0.4), width: 1.3 }
    }))
  }

  const dots = (
    terms: EnrichTerm[],
    n: number,
    sign: 1 | -1,
    dir: string,
    scale: [number, string][],
    colorbar: Record<string, unknown> | null
  ): Record<string, unknown> => ({
    type: 'scatter',
    mode: 'markers',
    __oeNoLabel: true,
    // Its ids are the terms' (hover texts), not genes: dim only for a term (see PlotlyChart).
    __oeOwnIds: true,
    x: terms.map((t) => sign * mag(t)),
    y: terms.map((t) => t.term),
    customdata: hover(terms, n, dir),
    hovertemplate: '%{customdata}<extra></extra>',
    // The y range is fixed to the rows; a big dot on the top/bottom row may reach past it.
    cliponaxis: false,
    marker: {
      size: terms.map((t) => t.count),
      sizemode: 'area',
      sizeref: SIZE_REF,
      sizemin: SIZE_MIN,
      color: terms.map((t) => negLog(t.pAdjust)),
      colorscale: scale,
      cmin: 0,
      cmax: maxNegLog,
      line: { width: 0.5, color: p.border },
      ...(colorbar ? { colorbar } : { showscale: false })
    }
  })

  const bars = (
    terms: EnrichTerm[],
    n: number,
    sign: 1 | -1,
    dir: string,
    hue: string
  ): Record<string, unknown> => ({
    type: 'bar',
    orientation: 'h',
    __oeOwnIds: true,
    x: terms.map((t) => sign * mag(t)),
    y: terms.map((t) => t.term),
    customdata: hover(terms, n, dir),
    hovertemplate: '%{customdata}<extra></extra>',
    marker: { color: hue }
  })

  // The right margin (dot style), top to bottom, as fractions of the plot's height: the dot-size
  // key (0.2), a 0.04 gap, the up colourbar (Reds, 0.3), a 0.1 gap, the down colourbar (Blues,
  // 0.3), the rest free below — so the bars scale with the tile and the three never overlap.
  // The key's band is mostly empty under its circles, so its gap is the smaller one. A thin outline in the
  // muted text grey at half strength: visible on either theme, lighter than Plotly's dark frame.
  const KEY_BAND = 0.2
  const BAR_LEN = 0.3
  const BAND_GAP = 0.1
  const KEY_GAP_BAND = 0.04
  // The legend's text matches the x axis: its headings (genes, up, down) the axis title's size,
  // its numbers (key counts, colourbar ticks) the axis tick labels'.
  const AXIS_TITLE_FS = PLOT_TEXT.axisTitle // the axis title line (titleNote)
  const AXIS_TICK_FS = PLOT_TEXT.tick // the x tick labels: the layout font (plotBase)
  const cbar = (label: string, top: number): Record<string, unknown> => ({
    title: { text: label, side: 'top', font: { size: AXIS_TITLE_FS } },
    tickfont: { size: AXIS_TICK_FS },
    thickness: 9,
    // the bar's box (title included) exactly its band: no padding at either end
    lenmode: 'fraction',
    len: BAR_LEN,
    ypad: 0,
    x: 1.01,
    xanchor: 'left',
    y: top,
    yanchor: 'top',
    outlinewidth: 0.6,
    outlinecolor: hexA(p.textMuted, 0.5)
  })

  // The dot-size key (dot style): two hit counts (25% / 75% of the largest, below) as circles
  // drawn at the size their dots are —
  // Plotly's area rule, as the markers above (diameter = 2·max(√(v / 2 / sizeref), sizemin)) —
  // stacked down the middle of the right margin under a heading, each labelled with its count.
  // Two levels: 25% and 75% of the largest hit count — the one the dot sizes are scaled to (every
  // term, so filtering doesn't move the key). Rounded OUTWARD — the upper level up, the lower
  // down (never below one step) — to multiples of 10 once the upper level passes 20, of 5 from 5,
  // else whole numbers; a finer step where that would merge the two or lift the upper one past
  // the largest count (no dot could match it), one level only when even whole numbers merge.
  const q1 = maxCount * 0.25
  const q3 = maxCount * 0.75
  const upTo = (v: number, st: number): number => Math.max(st, Math.ceil(v / st) * st)
  const downTo = (v: number, st: number): number => Math.max(st, Math.floor(v / st) * st)
  const keyStep =
    [q3 > 20 ? 10 : 0, q3 >= 5 ? 5 : 0, 1].find(
      (st) => st > 0 && (st === 1 || (upTo(q3, st) !== downTo(q1, st) && upTo(q3, st) <= maxCount))
    ) ?? 1
  const KEY_X = 14 // px right of the plot edge to the circles' centre line
  const KEY_GAP = 5
  const KEY_HEAD = 13 // the heading's line
  const KEY_HEADING = gsea ? 'lead genes' : 'genes'
  // A key row: its circle, or its count label's line when the circle is smaller than the text.
  const keyRow = (v: number): number => Math.max(dotPx(v), AXIS_TICK_FS + 2)
  // The plot's height in px (0 before the tile is measured), for fitting the key to its band.
  const plotH = heightBudget - legend.top - MARGIN_BOTTOM
  // The key's two levels — or only the lower one when both circles (at their true dot size)
  // wouldn't fit the key's band.
  const twoCounts = [...new Set([upTo(q3, keyStep), downTo(q1, keyStep)])]
  const keyH = (cs: number[]): number => KEY_HEAD + cs.reduce((h, v) => h + KEY_GAP + keyRow(v), 0)
  const keyCounts =
    twoCounts.length > 1 && plotH > 0 && keyH(twoCounts) > KEY_BAND * plotH
      ? twoCounts.slice(1)
      : twoCounts
  // First in the right margin: from the plot's top edge, the heading, then the circles.
  const sizeKey = (() => {
    const shapes: Record<string, unknown>[] = []
    const notes: Record<string, unknown>[] = [
      {
        ...note(KEY_HEADING, 1, 1, p.textMuted, AXIS_TITLE_FS, 'left'),
        xshift: KEY_X - 10,
        yanchor: 'top'
      }
    ]
    // Top of the next circle, in px from the plot's top edge (screen-up positive, so negative).
    let top = -KEY_HEAD - KEY_GAP
    for (const v of keyCounts) {
      const d = dotPx(v)
      const cy = top - keyRow(v) / 2
      shapes.push({
        type: 'circle',
        xref: 'paper',
        yref: 'paper',
        xsizemode: 'pixel',
        ysizemode: 'pixel',
        xanchor: 1,
        yanchor: 1,
        x0: KEY_X - d / 2,
        x1: KEY_X + d / 2,
        y0: cy - d / 2,
        y1: cy + d / 2,
        line: { color: p.textMuted, width: 0.8 },
        fillcolor: 'rgba(0,0,0,0)'
      })
      notes.push({
        ...note(String(v), 1, 1, p.textMuted, AXIS_TICK_FS, 'left'),
        xshift: KEY_X + 12 + 4,
        yanchor: 'middle',
        yshift: cy
      })
      top -= keyRow(v) + KEY_GAP
    }
    return { shapes, notes }
  })()
  // The colourbars' bands, under the key's.
  const upBar = cbar('up', 1 - KEY_BAND - KEY_GAP_BAND)
  const downBar = cbar('down', 1 - KEY_BAND - KEY_GAP_BAND - BAR_LEN - BAND_GAP)

  let data: Record<string, unknown>[]
  if (style === 'bar') {
    data = [
      bars(down, enrich.querySize.down, -1, 'down', downColor),
      bars(up, enrich.querySize.up, 1, 'up', upColor)
    ]
  } else {
    data = [
      ...stems(down, enrich.querySize.down, -1, 'down', downColor),
      ...stems(up, enrich.querySize.up, 1, 'up', upColor),
      dots(down, enrich.querySize.down, -1, 'down', halves.down, down.length ? downBar : null),
      dots(up, enrich.querySize.up, 1, 'up', halves.up, up.length ? upBar : null)
    ]
  }

  // Symmetric x range with absolute-valued ticks (left side isn't shown as negative) — over every
  // term shown, with a choice or without (`all`), so choosing doesn't rescale the axis.
  const M = Math.max(1e-6, ...all.map(mag))
  const step = niceStep(M)
  const kmax = Math.max(1, Math.ceil(M / step))
  const tickvals: number[] = []
  for (let k = -kmax; k <= kmax; k++) tickvals.push(k * step)
  const bound = kmax * step
  /** The least room between two x tick labels, px. */
  const TICK_GAP = 10
  const xTitle = style === 'bar' ? '−log p.adj' : gsea ? 'NES' : 'gene ratio'
  // The right margin: the dot style's key and colourbars, wide enough for the key's heading
  // ("lead genes" overran a fixed 66px) and its counts, as measured.
  const TITLE_FONT = `${PLOT_TEXT.axisTitle}px ${plotFontCss()}`
  const TICK_FONT = `${PLOT_TEXT.tick}px ${plotFontCss()}`
  const keyed = style === 'dot' && !legendOff
  const marginR = keyed
    ? Math.ceil(
        Math.max(
          66,
          KEY_X - 10 + measureText(KEY_HEADING, TITLE_FONT) + 6,
          KEY_X + 16 + Math.max(0, ...keyCounts.map((v) => measureText(String(v), TICK_FONT))) + 6
        )
      )
    : PLAIN_RIGHT
  // The labels get what the plot can spare, past the right margin (chrome.ts labelTextBudget).
  const room = moduleRoom(!!modules)
  const L = termLabels(g, labelTextBudget(figW, marginR + room), p)
  // A term's tick in its hover state. The category values (tickvals) stay the full term names.
  const termTick = (term: string, active = false, anyActive = false): string =>
    L.tick(L.fit(term), catOf.get(term), active, anyActive)
  // The left margin over every term shown, with a choice or without (`allOrder`), so choosing
  // keeps the plot in place.
  const margin = margins(
    L.marginLeft(allOrder.map((t) => ({ fitted: L.fit(t), category: catOf.get(t) }))) + room,
    legend,
    marginR
  )
  // The x ticks thinned to what the plot's width holds across (every 2nd, 3rd… step out from 0,
  // still symmetric) — Plotly would otherwise turn crowded ticks upright, into the axis title.
  const plotW = figW - margin.l - margin.r
  const tickW =
    Math.max(...tickvals.map((v) => measureText(fmtAbs(Math.abs(v)), TICK_FONT))) + TICK_GAP
  let every = 1
  if (plotW > 0) while (every < kmax && (2 * Math.floor(kmax / every) + 1) * tickW > plotW) every++
  const xTicks = tickvals.filter((v) => Math.round(v / step) % every === 0)
  const lay: Record<string, unknown> = {
    ...frame(p, title),
    barmode: 'overlay',
    bargap: 0.35,
    margin,
    shapes: [
      ...(keyed ? sizeKey.shapes : []),
      ...(modules
        ? moduleBars(
            order.map((t) => modules.get(t)),
            (i) => i,
            mg.color
          )
        : [])
    ],
    xaxis: {
      ...axisBase(p),
      zeroline: true,
      zerolinecolor: p.axis,
      range: [-bound * 1.04, bound * 1.04],
      tickvals: xTicks,
      ticktext: xTicks.map((v) => fmtAbs(Math.abs(v))),
      tickangle: 0,
      showgrid: true
    },
    yaxis: {
      ...termAxis(p, {
        tickvals: order,
        ticktext: order.map((t) => termTick(t)),
        // Fixed to the rows: a hovered (enlarged) dot on the top or bottom term grew an autorange
        // and pushed every row. The dots draw past it (cliponaxis).
        range: [-0.6, order.length - 0.4],
        standoff: room
      }),
      type: 'category',
      categoryorder: 'array',
      categoryarray: order
    },
    annotations: [
      axisTitle(comparison ? `${xTitle} · ${comparison}` : xTitle, legendBudget, margin, p),
      ...(keyed ? sizeKey.notes : []),
      ...legend.annotations
    ]
  }
  return {
    data,
    layout: lay,
    labels: [] as PlotLabel[],
    labelColor: p.text,
    // Bold a term's label while its bar / dot is hovered or pinned (their ids are the hover
    // texts), or — where the result names them (GSEA) — one of its genes is.
    boldTicks: {
      // the term itself, hovered or selected (all its genes are) — not any one of its genes,
      // which many terms share
      genesByTick: order.map((term) => idsByTerm.get(term) ?? []),
      tickLabel: (i: number, active: boolean, anyActive: boolean) =>
        termTick(order[i], active, anyActive),
      // its group's chip bolds with it, as the ridge's
      categoryByTick: order.map((term) => legendKeys(catOf.get(term), mg.of(term))),
      legendItemText: legend.itemText,
      // a label hovers / selects its term, as its dot or bar does (a term on both sides
      // answers as its first)
      idByTick: order.map((term) => idsByTerm.get(term)?.[0] ?? null)
    },
    genesById,
    // a module's bar: its terms together (both sides' marks of each)
    memberIds: moduleTargets(
      order.map((t) => mg.of(t)),
      order.map((t) => idsByTerm.get(t) ?? []),
      genesById
    ),
    minWidth: minFigureWidth(marginR),
    // the y range's rows (−0.6 … n − 0.4)
    minHeight: minFigureHeight(margin, order.length)
  }
}

/** A "nice" tick step (~4 ticks) for a max magnitude. */
function niceStep(m: number): number {
  const raw = m / 4
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const n = raw / magnitude
  const s = n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10
  return s * magnitude
}

/** Format an absolute tick value compactly (trailing zeros trimmed). */
function fmtAbs(v: number): string {
  if (v === 0) return '0'
  return String(+v.toFixed(v < 1 ? 2 : 1))
}
