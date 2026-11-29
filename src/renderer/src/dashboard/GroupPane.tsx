/** One results tab's pane: its plot group's panels (each subcard its own) in the dashboard grid,
 *  laid out `plotsPerRow` across until arranged by hand, all reading the group's shared facet
 *  selection. */
import type { ReactNode } from 'react'
import type { Edge } from '@xyflow/react'
import { type AnalysisGroup, expandMembers, parsePanelId } from '../graph/results/groups'
import type { NodeResult, PanelLayoutItem, PlotGroupConfig, StepNode } from '../graph/types'
import { useAppSettings } from '../ui/app/useAppSettings'
import { DashboardGrid } from './DashboardGrid'
import { useGroupFacets } from './facet'
import { autoLayout, geometryChanged, type PanelLayout, reconcileLayout } from './panels'
import { PanelTile } from './PanelTile'

export function GroupPane({
  group,
  nodeById,
  edges,
  results,
  saved,
  onLayout
}: {
  group: AnalysisGroup
  nodeById: Map<string, StepNode>
  edges: Edge[]
  results: Record<string, NodeResult>
  saved: PanelLayout | undefined
  onLayout: (id: string, layout: PanelLayoutItem[]) => void
}): ReactNode {
  // Group tiles are transparent in Results: each subcard becomes its own panel.
  const nodes = [...nodeById.values()]
  const panelIds = expandMembers(group.memberIds, nodes)
  // Laid out `plotsPerRow` across (Settings) until arranged by hand; new plots join that way too.
  const perRow = useAppSettings((s) => s.plotsPerRow)
  const layout = reconcileLayout(saved ?? autoLayout(panelIds, perRow), panelIds, perRow)
  // The shared facet selection for this group as the header control resolves it (every dim's level
  // on show, picked or not); every faceted plot reads it in place of its own tabs.
  const facetSel = useGroupFacets(group, results).resolved
  return (
    <DashboardGrid
      ids={panelIds}
      layout={layout}
      onLayoutChange={(next) => {
        // RGL emits on mount and every drag frame; only persist a real geometry change.
        if (geometryChanged(layout, next)) onLayout(group.id, next as PanelLayoutItem[])
      }}
    >
      {(panelId) => {
        const { nodeId, childId } = parsePanelId(panelId)
        const n = nodeById.get(nodeId)
        if (!n) return null
        const child = childId
          ? (n.data.config as PlotGroupConfig).children.find((c) => c.id === childId)
          : undefined
        // A stale child id (subcard removed after the layout was saved) → skip.
        if (childId && !child) return null
        return (
          <PanelTile
            node={n}
            edges={edges}
            results={results}
            // The dashboard is always editable: tiles drag by the header and resize at any edge.
            editing
            child={child}
            facetSel={facetSel}
          />
        )
      }}
    </DashboardGrid>
  )
}
