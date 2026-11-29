import { type ReactNode, useContext } from 'react'
import type { LegendConfig, PointStyle } from '../../../graph/config/plotStyle'
import { OnOffSwitch } from '../../../ui/controls/ToggleSwitch'
import { Field, Section } from './controls'
import { PlotWindow } from './hooks'
import { legendShown } from './plotHooks'

/**
 * A plot's settings, in the one order every plot's settings window follows — upstream before
 * downstream, whole plot before its parts (nodes/README.md › A plot's settings):
 *   Statistic (what's computed: the upstream step's, written there, or the plot's own analysis)
 *   → General (the whole plot: what it shows, its legend, its colours) → Ranking (the finite set
 *   it focuses on — genes drawn, genes labelled, terms, features — and the metric ranking them)
 *   → its Points / Lines / Bars (each group's look) → Axes and lines (per axis, then the whole
 *   plot's rows).
 * General and Ranking are this component's sections: the plot hands General rows (`general`, then
 * `colours` — palettes last; the window adds the legend switch between them, PlotWindow, from the
 * spec's `legend` fact) and Ranking its rows (`ranking`). Axes and lines is the window's too; the plot
 * hands its whole-plot axis rows (an axis scale, a reference line) to `axes`. Each plot's Settings
 * fills the slots it has; the order is this component's, not each file's (architecture.test.ts
 * checks every plot goes through it).
 */
export function PlotSections({
  statistic,
  general,
  colours,
  ranking,
  marks,
  axes
}: {
  /** what's computed before it's drawn: the upstream step's statistic (written to that step), or
   *  the plot's own analysis (a PCA's data preparation, a heatmap's clustering) — sections */
  statistic?: ReactNode
  /** General's first rows: what the plot draws (view, metric, ordering) */
  general?: ReactNode
  /** General's colour rows: palettes and colours (ColourRows, CategoricalRows, …) */
  colours?: ReactNode
  /** the Ranking section's rows: the finite set the plot focuses on and what ranks it — the metric
   *  (a bubble's rank), then the cap (a CapRow: Max genes, Label limit, Max terms) */
  ranking?: ReactNode
  /** how points / lines / bars are drawn: a Points / Lines / Bars section */
  marks?: ReactNode
  /** whole-plot rows for the Axes and lines section (an axis scale, a reference line) */
  axes?: ReactNode
}): ReactNode {
  const win = useContext(PlotWindow)
  return (
    <>
      {statistic}
      {(general || colours || win.legend) && (
        <Section title="General">
          {general}
          {win.legend}
          {colours}
        </Section>
      )}
      {ranking && <Section title="Ranking">{ranking}</Section>}
      {marks}
      {win.axes?.(axes)}
    </>
  )
}
/** General's plot-wide legend switch: off hides the legend and the colour scale bars. Every plot
 *  with a legend has it (the point plots' per-group entries stay in their Points table). A point
 *  plot from before this switch kept it in `style.legend`: still read, and cleared when the switch
 *  is used, so one switch decides. */
export function LegendRow({
  config,
  update
}: {
  config: LegendConfig & { style?: PointStyle }
  update: (patch: Record<string, unknown>) => void
}): ReactNode {
  const style = config.style
  return (
    <Field label="show legend">
      <OnOffSwitch
        on={legendShown(config)}
        label="Show legend"
        // unset = shown, so switching back on clears the field
        onChange={(on) =>
          update({
            legend: on ? undefined : false,
            ...(style?.legend !== undefined ? { style: { ...style, legend: undefined } } : null)
          })
        }
      />
    </Field>
  )
}
/** Common props for every plotting panel. `update` is already bound to the right
 *  target (a node's config, or a subcard's config inside a group). `edgeNodeId` is the
 *  id whose incoming edge points at the plot's upstream — the plot node itself, or the
 *  group node for a subcard (a subcard has no edge of its own). */
export interface PlotPanelProps<C> {
  config: C
  update: (patch: Record<string, unknown>) => void
  edgeNodeId: string
}
