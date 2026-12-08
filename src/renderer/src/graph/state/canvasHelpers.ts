/** Helpers shared by the canvas slice's parts: keeping the node list in wiring order, the selected /
 *  lifted tiles' z-order, plot-group construction (subcard ids, group nodes, remapped layouts), group
 *  names, and where a tile copy came from. */
import type { Edge } from '@xyflow/react'
import { groupedOrder } from '../canvas/frameOrder'
import { plotId } from '../ids'
import type { GraphState } from '../store'
import type {
  CanvasFrame,
  GraphNode,
  NodeConfig,
  NodeKind,
  PanelLayoutItem,
  PlotChild,
  StepNode
} from '../types'

/** Keep the node list consistent with the wiring: a step never sits before one of its inputs — and
 *  each group's steps sit together wherever the wiring allows (see frameOrder.groupedOrder). The
 *  list is the form layout's section order, so it has to agree with the edges and groups no matter
 *  which view changed them — hence this runs on every edge or group change rather than inside the
 *  form. Returns the SAME array when nothing needs moving, so an unaffected edit doesn't churn React
 *  Flow's node identity. */
export function sortStepsByWiring(
  nodes: GraphNode[],
  edges: Edge[],
  frames: CanvasFrame[]
): GraphNode[] {
  const order = nodes.map((n) => n.id)
  const sorted = groupedOrder(order, edges, frames)
  if (sorted.every((id, i) => id === order[i])) return nodes
  const byId = new Map(nodes.map((n) => [n.id, n]))
  return sorted.flatMap((id) => {
    const n = byId.get(id)
    return n ? [n] : []
  })
}
/** Raise the store-selected node's React Flow zIndex so its config-detail float (which floats to
 *  the right of the tile, over neighbours) always paints above sibling tiles — a node's own
 *  zIndex governs the whole `.react-flow__node` stacking context, which the float can't escape. */
export const SELECTED_Z = 1000000
/** Tiles brought to the front (a plot group just expanded / collapsed — it may now overlap its
 *  neighbours), each above the ones lifted before it; below the selected tile's float. */
export const lifted = new Map<string, number>()
export let liftTop = 0
export function lift(ids: Iterable<string>): void {
  for (const id of ids) lifted.set(id, ++liftTop)
}
export function elevate(nodes: GraphNode[], selId: string | null): GraphNode[] {
  return nodes.map((n) => {
    const z = n.id === selId ? SELECTED_Z : lifted.get(n.id)
    return n.zIndex === z ? n : { ...n, zIndex: z }
  })
}
/** Rewrite dashboard-layout panel ids (`PanelLayoutItem.i`) through `idMap`, preserving each
 *  tile's saved position and size. Group/ungroup mint fresh node & subcard ids, so without this
 *  the old layout entries no longer match any panel and reconcileLayout resets them to defaults. */
export function remapLayouts(
  layouts: Record<string, PanelLayoutItem[]>,
  idMap: Map<string, string>
): Record<string, PanelLayoutItem[]> {
  return Object.fromEntries(
    Object.entries(layouts).map(([rid, items]) => [
      rid,
      items.map((it) => (idMap.has(it.i) ? { ...it, i: idMap.get(it.i)! } : it))
    ])
  )
}
/** Mint stable subcard ids from the shared node counter, cloning each config. */
export function toChildren(
  specs: Array<{ kind: NodeKind; config: NodeConfig }>,
  startId: number
): PlotChild[] {
  return specs.map((s, i) => ({
    id: plotId(startId + i),
    kind: s.kind,
    config: structuredClone(s.config)
  }))
}
/** A group tile node holding the given subcards. */
export function makeGroupNode(
  id: string,
  position: { x: number; y: number },
  children: PlotChild[]
): StepNode {
  return {
    id,
    type: 'step',
    position,
    data: { kind: 'plotGroup', config: { children }, status: 'idle' }
  }
}
/** The default name for a new frame: "Group n", the lowest n not already taken. */
export function nextGroupName(frames: CanvasFrame[]): string {
  const taken = new Set(frames.map((f) => f.label))
  let n = 1
  while (taken.has(`Group ${n}`)) n++
  return `Group ${n}`
}
/** A copied group's name: its own with `_copy` — then `_copy2`, `_copy3`, … — the first not taken
 *  (a copy of a copy counts on from its original's name, not `_copy_copy`). */
export function copyGroupName(label: string, taken: Iterable<string>): string {
  const names = new Set(taken)
  const base = label.replace(/_copy\d*$/, '')
  let name = `${base}_copy`
  for (let n = 2; names.has(name); n++) name = `${base}_copy${n}`
  return name
}
/** The open workflow as a copy's origin: the project file (or this window's unsaved session) and
 *  the workflow in it. */
export const SESSION = `session-${Date.now()}-${Math.random().toString(36).slice(2)}`
export function clipOrigin(s: GraphState): string {
  return `${s.projectPath ?? SESSION}|${s.activeFolderId}|${s.activeWorkflowId}`
}
