/** The STRING network's cluster legend and the layout carrying it, pure: under the network, a
 *  "modules" heading and one chip per module — in the enrichment plot's legend look (a ▌ in the
 *  module's colour, its name in the text colour) — a row each (long runs of modules with no
 *  pathway share rows), the hidden square axes, and the hover geometry completed with the legend's
 *  chips. StringView memoises it on the model, figure, theme, title
 *  and legend width. */
import { fitText, flowChips, measureText } from '../../ui/plot/legendChips'
import {
  axisBase,
  CATEGORICAL,
  PALETTES,
  PLOT_TEXT,
  plotBase,
  plotFontCss
} from '../../ui/app/theme'
import type { ThemeMode } from '../../ui/app/useUiTheme'
import { CHIP_GAP, HEAD_GAP, LEGEND_FADE, legendRow } from '../kit/views/legendLook'
import { CHIP, hexA, type HoverInfo, type LegChip } from './chrome'

/** The legend's gap under the network, px; and the network's least size (its square), px — a tile
 *  smaller than the network and its legend scrolls (StringView minSize). */
const LEGEND_GAP = 8
/** A module with no pathway: its label is its number alone (stringModel.ts). Runs of more than
 *  COMPACT_RUN of them in a row share rows; any other module has a row of its own. */
const BARE = /^module \d+$/
const COMPACT_RUN = 4
export const NET_MIN = 160
/** The figure's margins left and right of the network (the legend runs under both). */
const MARGIN_L = 6
const MARGIN_R = 60
import type { NetworkFigure, StringNetModel } from './figure'

/** The legend and layout for `model`'s figure `graph`, flowed into `legendBudget` px. */
export function legendFigure(
  model: StringNetModel,
  graph: NetworkFigure,
  mode: ThemeMode,
  title: string | undefined,
  legendBudget: number
) {
  const p = PALETTES[mode]
  const { territoryGroups } = model
  const fs = PLOT_TEXT.legend
  const row = legendRow()
  const boldFont = `bold ${fs}px ${plotFontCss()}`
  const headFont = `${fs}px ${plotFontCss()}`
  const HEAD = 'modules'
  // the heading's column, the chips right of it
  const indent = Math.ceil(measureText(HEAD, headFont)) + HEAD_GAP
  const room = Math.max(CHIP_GAP, legendBudget - indent)
  // Cluster legend (under the network, left-aligned): a row per module — its colour ▌ and ORA
  // pathway label, as long as the row allows (shortened past it, the full one on hover) — but a
  // long run of modules with no pathway (a bare "module 7") flowed side by side, several to a
  // row; the figure grows, and the tile scrolls, to hold them all. Each slot is sized for the
  // BOLD text, so bolding one on hover never moves another. A chip is clickable: it selects its
  // module's genes (onAnnotationClick), as a volcano legend click selects its group's.
  const chips: LegChip[] = territoryGroups.map((grp, ci) => ({
    ci,
    color: CATEGORICAL[ci % CATEGORICAL.length],
    label: fitText(grp.label, room - measureText('▌ ', headFont), headFont),
    boldLabel: fitText(grp.label, room - measureText('▌ ', boldFont), boldFont)
  }))
  const bare = (k: number): boolean => BARE.test(territoryGroups[chips[k].ci].label)
  const flow = { at: [] as { c: string; x: number; line: number }[], lines: 0 }
  for (let k = 0; k < chips.length;) {
    let end = k
    while (end < chips.length && bare(end)) end++
    if (end - k > COMPACT_RUN) {
      // a long bare run: side by side
      const run = flowChips(
        chips.slice(k, end).map((c, i) => ({
          c: String(k + i),
          width: Math.ceil(measureText(`▌ ${c.boldLabel}`, boldFont)) + CHIP_GAP
        })),
        room,
        CHIP_GAP
      )
      for (const a of run.at) flow.at.push({ ...a, line: flow.lines + a.line })
      flow.lines += run.lines
      k = end
    } else {
      // a row of its own (a short bare run's modules each one too)
      const stop = Math.max(end, k + 1)
      for (; k < stop; k++) flow.at.push({ c: String(k), x: 0, line: flow.lines++ })
    }
  }
  // as the enrichment plot's module chips: the ▌ in the module's colour, the name in the text's;
  // active → bold, another active → both faint
  const chipText = (c: LegChip, active: boolean, anyActive: boolean): string => {
    const off = anyActive && !active
    const n = active ? `<b>${c.boldLabel}</b>` : c.label
    return (
      `<span style="color:${off ? hexA(c.color, LEGEND_FADE) : c.color}">▌</span>` +
      `<span style="color:${off ? hexA(p.text, LEGEND_FADE) : p.text}"> ${n}</span>`
    )
  }
  // under the network, from the figure's left edge (PlotlyChart's container-left alignment)
  const place = (x: number, line: number): Record<string, unknown> => ({
    showarrow: false,
    xref: 'paper',
    yref: 'paper',
    x: 0,
    y: 0,
    xanchor: 'left',
    font: { color: p.text, size: fs },
    __oeAlignContainerLeft: true,
    xshift: x,
    yanchor: 'top',
    yshift: -LEGEND_GAP - line * row
  })
  const clusterLegend = flow.at.map(({ c, x, line }) => {
    const chip = chips[Number(c)]
    const full = territoryGroups[chip.ci].label
    return {
      ...place(indent + x, line),
      text: chipText(chip, false, false),
      // the full label when shortened
      ...(full !== chip.label ? { hovertext: full } : {}),
      // click to select its genes
      name: `${CHIP}${chip.ci}`,
      captureevents: true
    }
  })
  const heading = title ?? ''
  const top = heading ? 30 : 10
  const bottom = flow.lines ? LEGEND_GAP + flow.lines * row + 6 : 10
  const hidden = { ...axisBase(p), visible: false, showgrid: false, zeroline: false }
  const lay: Record<string, unknown> = {
    ...plotBase(p),
    showlegend: false,
    title: heading ? { text: heading, font: { size: PLOT_TEXT.heading } } : undefined,
    margin: { l: MARGIN_L, r: MARGIN_R, t: top, b: bottom },
    // one scale both ways; where the area is the wrong shape for it, the axis with room to spare
    // gives up area (its domain) rather than drawing blank range — StringView reads what the
    // network took and shrinks the figure to it
    xaxis: { ...hidden, constrain: 'domain' },
    yaxis: { ...hidden, scaleanchor: 'x', scaleratio: 1, constrain: 'domain' },
    // A node answers the cursor only on (or just off) its own marker: Plotly's default reach
    // (20px) let the nearest node take the hover — and the click — anywhere in a cluster, so its
    // hull (hovered as a whole) rarely could.
    hoverdistance: 2,
    // the heading last: annotation i is chips[i] (the hover re-texts them by index)
    annotations: flow.lines
      ? [...clusterLegend, { ...place(0, 0), text: HEAD, font: { color: p.textMuted, size: fs } }]
      : clusterLegend
  }
  const hover: HoverInfo = {
    ...graph.hoverBase,
    chips,
    chipText
  }
  // the least the figure is drawn at: the network's square and the margins round it
  const minSize = { w: NET_MIN + MARGIN_L + MARGIN_R, h: NET_MIN + top + bottom }
  // the margins round the network: over it (a title), under it (the legend), either side
  const frame = { top, bottom, side: MARGIN_L + MARGIN_R }
  return { layout: lay, hover, minSize, frame }
}
