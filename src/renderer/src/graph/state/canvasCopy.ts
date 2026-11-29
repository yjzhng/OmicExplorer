/** The canvas slice's copy part: duplicating tiles beside their originals, copying them to the
 *  clipboard and pasting a copy into the open workflow (a Load tile's inputs copied over first). */
import { diskWrite } from '../project/diskWrites'
import type { Getter, GraphState, StoreSet } from '../store'
import { copyTiles as clipOf, pasteTiles as pastePlan } from '../canvas/tileClipboard'
import { isStep, type NodeConfig, type PlotGroupConfig } from '../types'
import { type LoadConfig, resolveLoadMode } from '../config/load'
import { locationOf } from './shared'
import { clipOrigin, copyGroupName, elevate, sortStepsByWiring } from './canvasHelpers'

/** Duplicating, copying and pasting tiles. */
export function canvasCopySlice(
  set: StoreSet,
  get: Getter
): Pick<
  GraphState,
  'duplicateNode' | 'duplicateNodes' | 'copyTiles' | 'copiedHere' | 'pasteTiles'
> {
  return {
    duplicateNode: (id) => get().duplicateNodes([id]),
    duplicateNodes: (ids) => {
      // A copy pasted beside the originals: the tiles, the links between them and the groups whose
      // every tile is copied (each with its nested groups), renamed _copy, _copy2, …
      const s = get()
      const clip = clipOf(s, ids, null, null)
      if (!clip) return
      get().commit()
      const taken = new Set([...s.nodes.map((n) => n.id), ...s.frames.map((f) => f.id)])
      for (const n of s.nodes)
        if (isStep(n) && n.data.kind === 'plotGroup')
          for (const c of (n.data.config as PlotGroupConfig).children) taken.add(c.id)
      const corner = {
        x: Math.min(...clip.nodes.map((n) => n.position.x)) + 40,
        y: Math.min(...clip.nodes.map((n) => n.position.y)) + 40
      }
      const p = pastePlan(clip, { taken, nextId: s.nextId }, corner)
      const frames = [...s.frames]
      for (const f of p.frames)
        frames.push({
          ...f,
          label: copyGroupName(
            f.label,
            frames.map((g) => g.label)
          )
        })
      set((st) => {
        const edges = [...st.edges, ...p.edges]
        // Copies appended last → drawn on top; originals get deselected so only the fresh tiles
        // read as selected.
        const nodes = elevate(
          [...st.nodes.map((n) => (n.selected ? { ...n, selected: false } : n)), ...p.nodes],
          p.nodes.length === 1 ? p.nodes[0].id : null
        )
        return {
          nodes: sortStepsByWiring(nodes, edges, frames),
          edges,
          frames,
          nextId: p.nextId,
          ...(Object.keys(p.layouts).length
            ? { groupLayouts: { ...st.groupLayouts, ...p.layouts } }
            : null),
          // Copies stay selected on the canvas but aren't opened (see addNode).
          selectedId: null,
          selectedSub: null
        }
      })
    },
    copyTiles: (ids) => {
      const s = get()
      return clipOf(s, ids, locationOf(s), clipOrigin(s))
    },
    copiedHere: (clip) => clip.origin === clipOrigin(get()),
    pasteTiles: async (clip, at) => {
      // A Load tile's converted inputs live in the workflow it was copied from: copied here first
      // (renamed where this workflow reads another file by the name), so it reads them here too.
      const here = locationOf(get())
      const from = clip.from
      let src = clip
      const errors: string[] = []
      if (
        from &&
        here &&
        (from.dir !== here.dir || from.scope.base !== here.scope.base) &&
        typeof window.api.copyWorkflowInputs === 'function'
      ) {
        const fields = ['data', 'samplesheet', 'db'] as const
        const nodes = await Promise.all(
          clip.nodes.map(async (n) => {
            const cfg = n.config as LoadConfig
            if (n.kind !== 'load' || resolveLoadMode(cfg) !== 'interactive') return n
            const names = fields.flatMap((f) => (cfg[f] ? [cfg[f]] : []))
            if (!names.length) return n
            const got = await diskWrite(() => window.api.copyWorkflowInputs(from, here, names))
            errors.push(...got.errors)
            const patch = Object.fromEntries(
              fields.flatMap((f) => (cfg[f] && got.names[cfg[f]] ? [[f, got.names[cfg[f]]]] : []))
            )
            return { ...n, config: { ...cfg, ...patch } as NodeConfig }
          })
        )
        src = { ...clip, nodes }
      }
      const s = get()
      const taken = new Set([...s.nodes.map((n) => n.id), ...s.frames.map((f) => f.id)])
      for (const n of s.nodes)
        if (isStep(n) && n.data.kind === 'plotGroup')
          for (const c of (n.data.config as PlotGroupConfig).children) taken.add(c.id)
      const p = pastePlan(src, { taken, nextId: s.nextId }, at)
      // A pasted group keeps its name unless this workflow has one by it (then its _copy name).
      const frames = [...s.frames]
      for (const f of p.frames)
        frames.push(
          frames.some((g) => g.label === f.label)
            ? {
                ...f,
                label: copyGroupName(
                  f.label,
                  frames.map((g) => g.label)
                )
              }
            : f
        )
      get().commit()
      set((st) => {
        const edges = [...st.edges, ...p.edges]
        const nodes = [
          ...st.nodes.map((n) => (n.selected ? { ...n, selected: false } : n)),
          ...p.nodes
        ]
        return {
          nodes: sortStepsByWiring(elevate(nodes, null), edges, frames),
          edges,
          frames,
          nextId: p.nextId,
          ...(Object.keys(p.layouts).length
            ? { groupLayouts: { ...st.groupLayouts, ...p.layouts } }
            : null),
          selectedId: null,
          selectedSub: null
        }
      })
      if (src !== clip) await get().refreshDataFiles()
      return { tiles: p.nodes.length, groups: p.frames.length, errors }
    }
  }
}
