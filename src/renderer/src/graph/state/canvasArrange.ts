/** The canvas slice's arrangement part: frames (named groups of tiles) — making, editing, folding,
 *  renaming — selecting tiles, moving a step or item in the list order, and tidy / cascade layouts. */
import { dropOrder } from '../canvas/frameOrder'
import { editMembers, groupInto, ungroupFrom } from '../canvas/frames'
import { frameId } from '../ids'
import type { Getter, GraphState, StoreSet } from '../store'
import { estimatedTileHeight, tidyLayout } from '../canvas/tidy'
import { isStep, type PlotGroupConfig, type StepNode } from '../types'
import { nextGroupName, sortStepsByWiring } from './canvasHelpers'

/** Frames, multi-selection, list order and layout of tiles. */
export function canvasArrangeSlice(
  set: StoreSet,
  get: Getter
): Pick<
  GraphState,
  | 'frameNodes'
  | 'unframeNodes'
  | 'editFrame'
  | 'selectTiles'
  | 'setFrameFolded'
  | 'renameFrame'
  | 'moveStep'
  | 'moveItem'
  | 'tidyNodes'
  | 'cascadeNodes'
> {
  return {
    frameNodes: (ids) => {
      const { nodes, frames, nextId } = get()
      const steps = new Set(nodes.filter(isStep).map((n) => n.id))
      const frameIds = new Set(frames.map((f) => f.id))
      const next = groupInto(frames, ids, (id) => steps.has(id) || frameIds.has(id), {
        id: frameId(nextId),
        // Named Group 1, Group 2, …: the first number no frame in this workflow is using.
        label: nextGroupName(frames)
      })
      if (next === frames) return
      get().commit()
      set({
        frames: next,
        nextId: nextId + 1,
        nodes: sortStepsByWiring(nodes, get().edges, next)
      })
    },
    unframeNodes: (ids) => {
      const next = ungroupFrom(get().frames, ids)
      if (next === get().frames) return
      get().commit()
      set({ frames: next, nodes: sortStepsByWiring(get().nodes, get().edges, next) })
    },
    editFrame: (id, add, remove) => {
      const next = editMembers(get().frames, id, add, remove)
      if (next === get().frames) return
      get().commit()
      set({ frames: next, nodes: sortStepsByWiring(get().nodes, get().edges, next) })
    },
    selectTiles: (ids, additive = false) => {
      const pick = new Set(ids)
      set((s) => {
        const nodes = s.nodes.map((n) => {
          const on = pick.has(n.id) || (additive && !!n.selected)
          return !!n.selected === on ? n : { ...n, selected: on }
        })
        const sel = new Set(nodes.filter((n) => n.selected).map((n) => n.id))
        const edges = s.edges.map((e) => {
          const on = sel.has(e.source) && sel.has(e.target)
          return !!e.selected === on ? e : { ...e, selected: on }
        })
        // Mirrors React Flow's onSelectionChange, which doesn't run while the canvas isn't shown.
        const canvasSelection = nodes.filter((n) => isStep(n) && n.selected).map((n) => n.id)
        return { nodes, edges, canvasSelection }
      })
    },
    setFrameFolded: (id, folded) =>
      set((s) => ({
        frames: s.frames.map((f) => (f.id === id ? { ...f, folded } : f)),
        dirty: true
      })),
    renameFrame: (id, label) => {
      const f = get().frames.find((x) => x.id === id)
      // An emptied name keeps the frame's current one.
      const name = label.trim() || f?.label || ''
      if (!f || f.label === name) return
      get().commit()
      set((s) => ({ frames: s.frames.map((x) => (x.id === id ? { ...x, label: name } : x)) }))
    },
    moveStep: (id, beforeId) => {
      if (id === beforeId) return
      const nodes = get().nodes
      const moved = nodes.find((n) => n.id === id)
      if (!moved) return
      const rest = nodes.filter((n) => n.id !== id)
      const at = beforeId === null ? rest.length : rest.findIndex((n) => n.id === beforeId)
      if (at === -1) return
      // Normalised, not just inserted: the rule that a step never precedes its input holds for every
      // caller, so a move that would break it is corrected rather than trusted. The form's drag
      // already refuses such a drop (see canMoveBefore); this is what makes it true regardless.
      const next = sortStepsByWiring(
        [...rest.slice(0, at), moved, ...rest.slice(at)],
        get().edges,
        get().frames
      )
      // A move that lands where it started changes nothing, and must not take an undo step with it.
      if (next.every((n, i) => n.id === nodes[i].id)) return
      get().commit()
      set(() => ({ nodes: next }))
    },
    moveItem: (item, slot) => {
      const { nodes, edges, frames } = get()
      const next = dropOrder(
        nodes.map((n) => n.id),
        edges,
        frames,
        item,
        slot
      )
      if (!next) return
      get().commit()
      const byId = new Map(nodes.map((n) => [n.id, n]))
      set({ nodes: next.map((id) => byId.get(id)!) })
    },
    tidyNodes: (ids) => {
      const sel = ids
        .map((id) => get().nodes.find((n) => n.id === id))
        .filter((n): n is StepNode => !!n && isStep(n))
      if (sel.length < 2) return
      get().commit()
      // Height as last drawn; one never drawn on the canvas (made in the form) is estimated — a
      // plot group grows a row per plot.
      const height = (n: StepNode): number =>
        n.measured?.height ??
        estimatedTileHeight(
          n.data.kind === 'plotGroup'
            ? ((n.data.config as PlotGroupConfig).children?.length ?? 0)
            : 0
        )
      const pos = tidyLayout(
        sel.map((n) => ({ id: n.id, x: n.position.x, y: n.position.y, h: height(n) })),
        get().edges
      )
      set((s) => ({
        nodes: s.nodes.map((n) => (pos.has(n.id) ? { ...n, position: pos.get(n.id)! } : n))
      }))
    },
    cascadeNodes: (ids) => {
      const sel = ids
        .map((id) => get().nodes.find((n) => n.id === id))
        .filter((n): n is StepNode => !!n && isStep(n))
      if (sel.length < 2) return
      get().commit()
      const x0 = Math.min(...sel.map((n) => n.position.x))
      const y0 = Math.min(...sel.map((n) => n.position.y))
      // Keep current visual order (top→bottom, then left→right) so the cascade feels stable.
      const ordered = [...sel].sort(
        (a, b) => a.position.y - b.position.y || a.position.x - b.position.x
      )
      // Same tight cascade the ungroup spread uses (see ungroupNodes: i*28 / i*46).
      const pos = new Map(ordered.map((n, i) => [n.id, { x: x0 + i * 28, y: y0 + i * 46 }]))
      set((s) => ({
        nodes: s.nodes.map((n) => (pos.has(n.id) ? { ...n, position: pos.get(n.id)! } : n))
      }))
    }
  }
}
