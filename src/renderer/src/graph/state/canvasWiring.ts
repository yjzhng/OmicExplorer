/** The canvas slice's wiring part: React Flow's node / edge changes, connecting and reconnecting
 *  tiles (type-checked, held to each step's input count), removing links, and whether a drag may
 *  connect. A changed input marks its target stale. */
import { addEdge, applyEdgeChanges, applyNodeChanges, reconnectEdge } from '@xyflow/react'
import { canConnect, maxInputsFor, wiredKindOf } from '../registry'
import type { Getter, GraphState, StoreSet } from '../store'
import { isStep } from '../types'
import { sortStepsByWiring } from './canvasHelpers'

/** Wiring tiles together on the canvas. */
export function canvasWiringSlice(
  set: StoreSet,
  get: Getter
): Pick<
  GraphState,
  | 'onNodesChange'
  | 'onEdgesChange'
  | 'onConnect'
  | 'onReconnect'
  | 'onEdgesDelete'
  | 'removeEdge'
  | 'isValidConnection'
> {
  return {
    onNodesChange: (changes) => {
      if (changes.some((c) => c.type === 'remove')) get().commit()
      set((s) => ({ nodes: applyNodeChanges(changes, s.nodes) }))
    },
    onEdgesChange: (changes) => {
      if (changes.some((c) => c.type === 'remove')) get().commit()
      set((s) => ({ edges: applyEdgeChanges(changes, s.edges) }))
    },
    onConnect: (conn) => {
      const { nodes, edges } = get()
      const src = nodes.find((n) => n.id === conn.source)
      const tgt = nodes.find((n) => n.id === conn.target)
      if (!src || !tgt || !conn.source || !conn.target) return
      if (!isStep(src) || !isStep(tgt) || !canConnect(wiredKindOf(get(), src.id)!, tgt.data.kind))
        return
      // contrast and compare take two inputs; every other node takes one.
      const maxInputs = maxInputsFor(tgt.data.kind)
      const existing = edges.filter((e) => e.target === conn.target)
      if (existing.some((e) => e.source === conn.source)) return // no duplicate input
      get().commit()
      // keep the most recent (maxInputs-1) inputs; drop older ones so we stay at capacity
      const keep = maxInputs > 1 ? existing.slice(existing.length - (maxInputs - 1)) : []
      const pruned = edges.filter((e) => e.target !== conn.target || keep.includes(e))
      const next = addEdge({ ...conn, id: `e-${conn.source}-${conn.target}` }, pruned)
      set({ edges: next, nodes: sortStepsByWiring(get().nodes, next, get().frames) })
      // Only the tile that gained an input (and what it feeds) is out of date. Staling everything
      // downstream of the SOURCE also cleared its other branches — wiring a second Compare from
      // Clean data emptied the first Compare and its plots.
      get().markStale(conn.target)
    },
    onReconnect: (oldEdge, conn) => {
      const { nodes, edges } = get()
      const src = nodes.find((n) => n.id === conn.source)
      const tgt = nodes.find((n) => n.id === conn.target)
      if (!src || !tgt || !conn.source || !conn.target) return
      if (!isStep(src) || !isStep(tgt) || !canConnect(wiredKindOf(get(), src.id)!, tgt.data.kind))
        return
      const maxInputs = maxInputsFor(tgt.data.kind)
      const others = edges.filter((e) => e.id !== oldEdge.id && e.target === conn.target)
      if (others.some((e) => e.source === conn.source)) return // no duplicate input
      get().commit()
      // keep the moved edge + the most recent (maxInputs-1) other inputs to the new target
      const keep = maxInputs > 1 ? others.slice(others.length - (maxInputs - 1)) : []
      const pruned = edges.filter(
        (e) => e.id === oldEdge.id || e.target !== conn.target || keep.includes(e)
      )
      const moved = reconnectEdge(oldEdge, conn, pruned)
      set({ edges: moved, nodes: sortStepsByWiring(get().nodes, moved, get().frames) })
      // both the previous and new target lost/changed their input
      for (const t of new Set([oldEdge.target, conn.target])) get().markStale(t)
    },
    onEdgesDelete: (deleted) => {
      for (const e of deleted) get().markStale(e.target)
    },
    removeEdge: (id) => {
      const edge = get().edges.find((e) => e.id === id)
      if (!edge) return
      get().commit()
      set((s) => ({ edges: s.edges.filter((e) => e.id !== id) }))
      get().markStale(edge.target)
    },
    isValidConnection: (conn) => {
      const { nodes } = get()
      const src = nodes.find((n) => n.id === conn.source)
      const tgt = nodes.find((n) => n.id === conn.target)
      return (
        !!src &&
        !!tgt &&
        isStep(src) &&
        isStep(tgt) &&
        canConnect(wiredKindOf(get(), src.id)!, tgt.data.kind)
      )
    }
  }
}
