/** The canvas slice's tile part: adding a tile (or a placeholder the drop picker resolves into one
 *  step or a plot group), deleting, renaming and changing a tile's op, and which tile / subcard is
 *  selected. */
import { withoutTiles } from '../canvas/frames'
import { plotId, tileId } from '../ids'
import { isLonePlot, wrapPlot } from '../results/plotGroups'
import { canConnect, categoryOf, wiredKindOf } from '../registry'
import type { Getter, GraphState, StoreSet } from '../store'
import {
  isStep,
  type NodeConfig,
  type NodeKind,
  type PlaceholderNode,
  type PlotGroupConfig
} from '../types'
import { makeNode, resultHistory, startingConfig } from './shared'
import { elevate, makeGroupNode, toChildren } from './canvasHelpers'

/** Adding, removing, renaming and selecting tiles. */
export function canvasTilesSlice(
  set: StoreSet,
  get: Getter
): Pick<
  GraphState,
  | 'addNode'
  | 'addPlaceholder'
  | 'resolvePlaceholder'
  | 'cancelPlaceholder'
  | 'deleteNode'
  | 'selectNode'
  | 'selectChildCard'
  | 'setCanvasSelection'
  | 'renameNode'
  | 'changeOp'
> {
  return {
    addNode: (op, opts) => {
      get().commit()
      const id = tileId(get().nextId)
      const pos = opts?.position ?? { x: 120 + Math.min(get().nodes.length, 8) * 24, y: 340 }
      // A visualisation comes as a plot group of one (its subcard takes the next id).
      const plain = makeNode(id, op, pos)
      const lone = isLonePlot(plain)
      const node = lone ? wrapPlot(plain, plotId(get().nextId + 1)) : plain
      set((s) => ({
        nodes: [...s.nodes, node],
        nextId: s.nextId + (lone ? 2 : 1),
        // A new tile isn't opened: its settings window would cover the canvas just as it's placed.
        selectedId: null,
        selectedSub: null
      }))
      // optional: wire an edge from an upstream node (used by the node "+" affordance)
      const from = opts?.connectFrom
      if (from) {
        const src = get().nodes.find((n) => n.id === from)
        if (src && isStep(src) && canConnect(wiredKindOf(get(), src.id)!, op)) {
          set((s) => ({
            edges: [
              ...s.edges.filter((e) => e.target !== id),
              { id: `e-${from}-${id}`, source: from, target: id }
            ]
          }))
        }
      }
      return id
    },
    addPlaceholder: (source, ops, position) => {
      // No commit: a placeholder is UI-only until resolved, so it stays out of history.
      const id = tileId(get().nextId)
      const ph: PlaceholderNode = {
        id,
        type: 'placeholder',
        position,
        data: { ops, source: source ?? undefined }
      }
      set((s) => ({
        nodes: [...s.nodes, ph],
        edges: source
          ? [
              ...s.edges.filter((e) => e.target !== id),
              { id: `e-${source}-${id}`, source, target: id }
            ]
          : s.edges,
        nextId: s.nextId + 1,
        selectedId: null
      }))
      return id
    },
    resolvePlaceholder: (id, picks) => {
      const { nodes, edges, nextId, past } = get()
      const ph = nodes.find((n) => n.id === id)
      if (!ph || ph.type !== 'placeholder' || picks.length === 0) return
      // Snapshot the graph as if the placeholder never existed → one clean undo step
      // that removes the finished step and its edge together.
      const baseNodes = nodes.filter((n) => n.id !== id)
      const baseEdges = edges.filter((e) => e.target !== id)
      set({
        past: [
          ...past,
          {
            nodes: structuredClone(baseNodes),
            edges: structuredClone(baseEdges),
            nextId,
            versions: resultHistory.ref(get().results)
          }
        ].slice(-50),
        future: [],
        dirty: true
      })
      // One pick → a plain node. Multiple (all plotting) → a group tile with a subcard per pick.
      // Either way keep the placeholder's id, position, and incoming edge. A pick's `override` seeds
      // its config (e.g. a dr pick's axis = dose/time), on top of the kind's defaults.
      const configFor = (pick: {
        kind: NodeKind
        override?: Record<string, unknown>
      }): NodeConfig => startingConfig(pick.kind, pick.override)
      // A single plot is a group of one, the same as several (handled below) — every visualisation
      // tile is a plot group.
      if (picks.length === 1 && categoryOf(picks[0].kind) !== 'plotting') {
        const pick = picks[0]
        set((s) => ({
          nodes: s.nodes.map((n) => {
            if (n.id !== id) return n
            const node = makeNode(id, pick.kind, n.position)
            return { ...node, data: { ...node.data, config: configFor(pick) } }
          }),
          // Not opened on creation (see addNode); the form selects it itself.
          selectedId: null,
          selectedSub: null
        }))
        return
      }
      const children = toChildren(
        picks.map((pick) => ({ kind: pick.kind, config: configFor(pick) })),
        nextId
      )
      set((s) => ({
        nodes: s.nodes.map((n) => (n.id === id ? makeGroupNode(id, n.position, children) : n)),
        nextId: s.nextId + picks.length,
        selectedId: null,
        selectedSub: null
      }))
      // Dragged out of a step that's already done: its data is there, so the plots run straight away.
      const source = edges.find((e) => e.target === id)?.source
      const up = source ? nodes.find((n) => n.id === source) : undefined
      if (up && isStep(up) && up.data.status === 'done') void get().runNode(id)
    },
    cancelPlaceholder: (id) => {
      set((s) => ({
        nodes: s.nodes.filter((n) => n.id !== id),
        edges: s.edges.filter((e) => e.target !== id),
        selectedId: s.selectedId === id ? null : s.selectedId
      }))
    },
    deleteNode: (id) => {
      get().commit()
      set((s) => {
        const results = { ...s.results }
        delete results[id]
        return {
          nodes: s.nodes.filter((n) => n.id !== id),
          edges: s.edges.filter((e) => e.source !== id && e.target !== id),
          results,
          selectedId: s.selectedId === id ? null : s.selectedId,
          // out of its frame too; a frame left empty goes (and a parent it empties)
          frames: withoutTiles(s.frames, new Set([id]))
        }
      })
    },
    // A group tile always has a plot selected: its details panel shows one plot's settings, so the
    // tile highlights that plot — the one already selected in it, else its first.
    selectNode: (id) =>
      set((s) => {
        const node = id ? s.nodes.find((n) => n.id === id) : undefined
        const kids =
          node && isStep(node) && node.data.kind === 'plotGroup'
            ? (node.data.config as PlotGroupConfig).children
            : []
        const selectedSub = kids.some((c) => c.id === s.selectedSub)
          ? s.selectedSub
          : (kids[0]?.id ?? null)
        return { selectedId: id, selectedSub, nodes: elevate(s.nodes, id) }
      }),
    selectChildCard: (groupId, childId) =>
      set((s) => ({ selectedId: groupId, selectedSub: childId, nodes: elevate(s.nodes, groupId) })),
    setCanvasSelection: (ids) => set({ canvasSelection: ids }),
    renameNode: (id, name) => {
      get().commit()
      // File-name-safe (the name leads downloaded files); the tile's input filters as you type, this
      // is the backstop for any other caller.
      const trimmed = name.replace(/[^A-Za-z0-9 ._-]+/g, '').trim()
      set((s) => ({
        nodes: s.nodes.map((n) =>
          n.id === id && isStep(n) ? { ...n, data: { ...n.data, name: trimmed || undefined } } : n
        )
      }))
    },
    changeOp: (id, op) => {
      const node = get().nodes.find((n) => n.id === id)
      if (!node || !isStep(node) || node.data.kind === op) return
      get().commit()
      // reset the node to the new op with its default config (category is derived from op)
      set((s) => ({
        nodes: s.nodes.map((n) =>
          n.id === id && isStep(n)
            ? {
                ...n,
                data: { kind: op, config: startingConfig(op), status: 'idle', error: undefined }
              }
            : n
        )
      }))
      const results = { ...get().results }
      delete results[id]
      set({ results })
      // prune edges no longer type-valid for the new op (either direction)
      // (as wired: a Subset's output depends on what feeds it — wiredKindOf)
      const opOf = (nid: string): NodeKind | undefined => wiredKindOf(get(), nid)
      set((s) => ({
        edges: s.edges.filter((e) => {
          if (e.target === id) {
            const so = opOf(e.source)
            return !!so && canConnect(so, op)
          }
          if (e.source === id) {
            const n = get().nodes.find((x) => x.id === e.target)
            const self = wiredKindOf(get(), id)
            return !!n && isStep(n) && !!self && canConnect(self, n.data.kind)
          }
          return true
        })
      }))
      get().invalidateDownstream(id)
    }
  }
}
