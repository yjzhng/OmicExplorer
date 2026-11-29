/** The STRING network's cluster legend and the layout carrying it, pure: one chip per module
 *  flowed into the rows that fit the tile's width (the overflow folded into a "+N more" chip), the
 *  hidden square axes, and the hover geometry completed with the legend's chips. StringView
 *  memoises it on the model, figure, theme, title and legend width. */
import { fitText, flowChips, measureText } from '../../ui/plot/legendChips'
import { axisBase, CATEGORICAL, PALETTES, PLOT_TEXT, plotBase } from '../../ui/app/theme'
import type { ThemeMode } from '../../ui/app/useUiTheme'
import {
  CHIP,
  hexA,
  type HoverInfo,
  LEG_FONT,
  LEG_FS,
  LEG_MAX_ROWS,
  LEG_PAD,
  LEG_ROW,
  type LegChip,
  MORE
} from './chrome'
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
  // Cluster legend (bottom, left-aligned): one chip per module — its colour ■ and ORA pathway
  // label — flowed into rows that fit the plot's width (legendBudget), at most LEG_MAX_ROWS of
  // them: a label longer than a row is shortened (the full one on hover), and modules past the
  // last row fold into a "+N more" chip (listing them on hover). Each slot is sized for the BOLD
  // text, so bolding one on hover never moves another. A chip is clickable: it selects its
  // module's genes (onAnnotationClick), as a volcano legend click selects its group's.
  const allChips: LegChip[] = territoryGroups.map((grp, ci) => ({
    ci,
    color: CATEGORICAL[ci % CATEGORICAL.length],
    label: fitText(grp.label, legendBudget - 20, LEG_FONT)
  }))
  // "… n modules" while folded clusters are active (moreActiveText).
  const moreActive = (n: number): string => `… ${n} module${n === 1 ? '' : 's'}`
  // A chip's slot, for its bold text — "+N more"'s for the wider of its two texts, so the swap
  // never moves a chip beside it.
  const slot = (c: LegChip): number =>
    Math.ceil(
      c.ci < 0
        ? Math.max(measureText(c.label, LEG_FONT), measureText(moreActive(c.n ?? 0), LEG_FONT))
        : measureText(`■ ${c.label}`, LEG_FONT)
    ) + LEG_PAD
  const flowOf = (cs: LegChip[]) =>
    flowChips(
      cs.map((c, k) => ({ c: String(k), width: slot(c) })),
      legendBudget
    )
  let chips = allChips
  let flow = flowOf(chips)
  if (flow.lines > LEG_MAX_ROWS) {
    // Keep the chips that fit the rows, then drop from the end until "+N more" fits too.
    let keep = flow.at.filter((a) => a.line < LEG_MAX_ROWS).length
    for (; keep >= 0; keep--) {
      const more: LegChip = {
        ci: -1,
        color: p.textMuted,
        label: `+${allChips.length - keep} more`,
        n: allChips.length - keep
      }
      const f = flowOf([...allChips.slice(0, keep), more])
      if (f.lines <= LEG_MAX_ROWS) {
        chips = [...allChips.slice(0, keep), more]
        flow = f
        break
      }
    }
  }
  const rest = allChips.slice(chips.filter((c) => c.ci >= 0).length)
  const chipText = (c: LegChip, active: boolean, anyActive: boolean): string => {
    const col = anyActive && !active ? hexA(c.color, 0.3) : c.color
    if (c.ci < 0) return `<span style="color:${col}">${c.label}</span>`
    return `<span style="color:${col}">■ ${active ? `<b>${c.label}</b>` : c.label}</span>`
  }
  const clusterLegend = flow.at.map(({ c, x, line }) => {
    const chip = chips[Number(c)]
    const full = chip.ci >= 0 ? territoryGroups[chip.ci].label : ''
    return {
      x: 0,
      xref: 'paper',
      xanchor: 'left',
      xshift: x,
      y: 0,
      yref: 'paper',
      yanchor: 'top',
      yshift: -6 - line * LEG_ROW,
      showarrow: false,
      text: chipText(chip, false, false),
      font: { size: LEG_FS },
      // the full label when shortened
      ...(chip.ci >= 0 && full !== chip.label ? { hovertext: full } : {}),
      // a module chip: click to select its genes; "+N more": click to list the folded ones
      name: chip.ci >= 0 ? `${CHIP}${chip.ci}` : MORE,
      captureevents: true
    }
  })
  // The folded clusters, for the "+N more" list: each with its full label, and the chip's
  // annotation index (where the list opens under).
  const more = {
    at: chips.findIndex((c) => c.ci < 0),
    items: rest.map((c) => ({ ...c, label: territoryGroups[c.ci].label }))
  }
  const heading = title ?? ''
  const hidden = { ...axisBase(p), visible: false, showgrid: false, zeroline: false }
  const lay: Record<string, unknown> = {
    ...plotBase(p),
    showlegend: false,
    title: heading ? { text: heading, font: { size: PLOT_TEXT.heading } } : undefined,
    margin: {
      l: 6,
      r: 60,
      t: heading ? 30 : 10,
      b: flow.lines ? 12 + flow.lines * LEG_ROW : 10
    },
    xaxis: hidden,
    yaxis: { ...hidden, scaleanchor: 'x', scaleratio: 1 },
    // A node answers the cursor only on (or just off) its own marker: Plotly's default reach
    // (20px) let the nearest node take the hover — and the click — anywhere in a cluster, so its
    // hull (hovered as a whole) rarely could.
    hoverdistance: 2,
    annotations: clusterLegend
  }
  const hover: HoverInfo = {
    ...graph.hoverBase,
    chips,
    chipText,
    restCis: rest.map((c) => c.ci),
    moreActiveText: (n: number) => `<span style="color:${p.text}"><b>${moreActive(n)}</b></span>`
  }
  return { layout: lay, hover, more }
}
