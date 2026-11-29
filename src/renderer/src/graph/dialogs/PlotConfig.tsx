/** One plot's settings window (its kind's settings with the legend and axes sections), for a plot
 *  tile, a group's plot or a Results tile. */
import type { ReactNode } from 'react'
import { PlotWindow, type PlotWindowSlots } from '../../nodes/kit/settings/hooks'
import { clusterMinimalAxes } from '../../nodes/kit/settings/plotHooks'
import { AxesSection, PlotRowsSection } from '../../nodes/kit/settings/axesSections'
import { LegendRow } from '../../nodes/kit/settings/plotSections'
import { SETTINGS } from '../../nodes/settings'
import { ErrorBoundary } from '../../shared/ErrorBoundary'
import type { AxisDefaults } from '../../ui/plot/plotAxes'
import { NODE_SPECS, plotLabel } from '../registry'
import type { NodeConfig, NodeKind } from '../types'
import type { ClusterConfig } from '../config/cluster'
import type { LegendConfig, PlotAxes, PointStyle } from '../config/plotStyle'

/** The config sub-panel for one plotting op, with its updater already bound so it serves both
 *  a standalone plot node and a group subcard. Also mounted by a Results tile's config window
 *  (inside its own ReactFlowProvider, since the themed Selects read the canvas zoom). */
export function PlotConfig({
  kind,
  config,
  update,
  edgeNodeId,
  axisDefaults
}: {
  kind: NodeKind
  config: NodeConfig
  update: (patch: Record<string, unknown>) => void
  edgeNodeId: string
  /** what the live plot draws on each axis with no override — the Axes fields' placeholders.
   *  Only a tile can supply it (the canvas panel has no live chart), so it's optional. */
  axisDefaults?: AxisDefaults
}): ReactNode {
  const entry = SETTINGS[kind]
  const facts = NODE_SPECS[kind].plot
  // The window's own parts — the legend switch (every plot with a legend; a row of General) and
  // Axes and lines (every plot with axes; else only the plot's whole-plot rows, if it has any) —
  // handed to the plot's settings, whose PlotSections puts them in the one order (the legend in
  // General, before its palettes; Axes and lines last of all).
  const slots: PlotWindowSlots = {
    legend: facts?.legend ? (
      <LegendRow config={config as LegendConfig} update={update} />
    ) : undefined,
    axes: (plotRows) =>
      facts?.axes ? (
        <AxesSection
          config={config as { axes?: PlotAxes }}
          update={update}
          defaults={axisDefaults}
          minimal={kind === 'pca' && clusterMinimalAxes(config as ClusterConfig)}
          plotRows={plotRows}
          guides={
            facts.guides
              ? {
                  style: (config as { style?: PointStyle }).style,
                  set: (patch) =>
                    update({ style: { ...(config as { style?: PointStyle }).style, ...patch } })
                }
              : undefined
          }
        />
      ) : plotRows ? (
        <PlotRowsSection>{plotRows}</PlotRowsSection>
      ) : null
  }
  return entry && 'plot' in entry ? (
    <ErrorBoundary
      label={`${plotLabel(kind, config)} settings`}
      kind={kind}
      nodeId={edgeNodeId}
      title="These settings couldn’t be shown."
    >
      <PlotWindow.Provider value={slots}>
        <entry.plot config={config} update={update} edgeNodeId={edgeNodeId} />
      </PlotWindow.Provider>
    </ErrorBoundary>
  ) : null
}
