/** The canvas slice's plot-group part: grouping plots into one tile and splitting them apart (their
 *  results and dashboard slots carried over), adding, removing and reordering a group's plots, and
 *  folding groups. */
import { type Edge } from '@xyflow/react'
import { tileId } from '../ids'
import { childPanelId } from '../results/groups'
import { categoryOf } from '../registry'
import type { Getter, GraphState, StoreSet } from '../store'
import {
  isStep,
  type NodeConfig,
  type PlotGroupConfig,
  plotResultKey,
  type StepNode
} from '../types'
import { startingConfig } from './shared'
import { elevate, lift, makeGroupNode, remapLayouts, toChildren } from './canvasHelpers'

/** Plot group tiles and their plots. */
export function canvasGroupsSlice(
  set: StoreSet,
  get: Getter
): Pick<
  GraphState,
  | 'groupNodes'
  | 'ungroupNodes'
  | 'addGroupChild'
  | 'addGroupChildren'
  | 'removeGroupChildren'
  | 'removeGroupChild'
  | 'moveGroupChild'
  | 'setGroupsCollapsed'
> {
  return {
    groupNodes: (ids) => {
      const { nodes, edges } = get()
      const sel = ids
        .map((id) => nodes.find((n) => n.id === id))
        .filter((n): n is StepNode => !!n && isStep(n))
      // Need ≥2 plotting tiles that all share exactly one upstream (see plan: same-upstream only).
      if (sel.length < 2 || !sel.every((n) => categoryOf(n.data.kind) === 'plotting')) return
      const ups = new Set<string>()
      for (const n of sel) {
        const u = edges.filter((e) => e.target === n.id).map((e) => e.source)
        if (u.length !== 1) return
        ups.add(u[0])
      }
      if (ups.size !== 1) return
      const upstream = [...ups][0]
      get().commit()
      // Flatten: a selected group contributes its subcards; a plain plot contributes itself.
      const specs = sel.flatMap((n) =>
        n.data.kind === 'plotGroup'
          ? (n.data.config as PlotGroupConfig).children.map((c) => ({
              kind: c.kind,
              config: c.config
            }))
          : [{ kind: n.data.kind, config: n.data.config }]
      )
      // Each spec's CURRENT dashboard panel id, parallel to `specs`: a group subcard is
      // `${groupId}/${childId}`; a plain plot is its own node id. Remapped onto the new subcard
      // ids below so the tiles keep their saved grid position/size across the regroup.
      const oldPanelIds = sel.flatMap((n) =>
        n.data.kind === 'plotGroup'
          ? (n.data.config as PlotGroupConfig).children.map((c) => childPanelId(n.id, c.id))
          : [n.id]
      )
      // …and where each one's run result is held, so a plot that has run stays run in its new group.
      const oldResultKeys = sel.flatMap((n) =>
        n.data.kind === 'plotGroup'
          ? (n.data.config as PlotGroupConfig).children.map((c) => plotResultKey(n.id, c.id))
          : [n.id]
      )
      const startId = get().nextId
      const children = toChildren(specs, startId)
      const groupId = tileId(startId + specs.length)
      const layoutRemap = new Map<string, string>()
      children.forEach((c, i) => layoutRemap.set(oldPanelIds[i], childPanelId(groupId, c.id)))
      // Anchor the group at the top-left-most selected tile.
      const pos = sel.reduce(
        (best, n) =>
          n.position.y < best.y || (n.position.y === best.y && n.position.x < best.x)
            ? n.position
            : best,
        sel[0].position
      )
      const selIds = new Set(sel.map((n) => n.id))
      set((s) => {
        const results = { ...s.results }
        children.forEach((c, i) => {
          const r = s.results[oldResultKeys[i]]
          if (r) results[plotResultKey(groupId, c.id)] = r
          delete results[oldResultKeys[i]]
        })
        for (const nid of selIds) delete results[nid]
        return {
          nodes: elevate(
            [...s.nodes.filter((n) => !selIds.has(n.id)), makeGroupNode(groupId, pos, children)],
            null
          ),
          edges: [
            ...s.edges.filter((e) => !selIds.has(e.target) && !selIds.has(e.source)),
            { id: `e-${upstream}-${groupId}`, source: upstream, target: groupId }
          ],
          results,
          groupLayouts: remapLayouts(s.groupLayouts, layoutRemap),
          nextId: startId + specs.length + 1,
          // Not opened on creation (see addNode).
          selectedId: null,
          selectedSub: null
        }
      })
    },
    ungroupNodes: (ids) => {
      const { nodes, edges } = get()
      const groups = ids
        .map((id) => nodes.find((n) => n.id === id))
        .filter((n): n is StepNode => !!n && isStep(n) && n.data.kind === 'plotGroup')
        // A group of one has nothing to split.
        .filter((n) => (n.data.config as PlotGroupConfig).children.length > 1)
      if (groups.length === 0) return
      get().commit()
      let nextId = get().nextId
      const addNodes: StepNode[] = []
      const addEdges: Edge[] = []
      const removeIds = new Set<string>()
      // Each subcard becomes its own plot group of one (every visualisation tile is a group); carry
      // its saved grid slot over by remapping its `${groupId}/${childId}` panel id to the new tile's.
      const layoutRemap = new Map<string, string>()
      // Each plot's run result follows it to its new tile.
      const resultRemap = new Map<string, string>()
      for (const g of groups) {
        const upstream = edges.find((e) => e.target === g.id)?.source
        const kids = (g.data.config as PlotGroupConfig).children
        kids.forEach((c, i) => {
          const nid = tileId(nextId++)
          addNodes.push(
            makeGroupNode(nid, { x: g.position.x + i * 28, y: g.position.y + i * 46 }, [
              { ...c, config: structuredClone(c.config) }
            ])
          )
          layoutRemap.set(childPanelId(g.id, c.id), childPanelId(nid, c.id))
          resultRemap.set(plotResultKey(g.id, c.id), plotResultKey(nid, c.id))
          if (upstream) addEdges.push({ id: `e-${upstream}-${nid}`, source: upstream, target: nid })
        })
        removeIds.add(g.id)
      }
      set((s) => ({
        nodes: elevate([...s.nodes.filter((n) => !removeIds.has(n.id)), ...addNodes], null),
        edges: [
          ...s.edges.filter((e) => !removeIds.has(e.source) && !removeIds.has(e.target)),
          ...addEdges
        ],
        results: (() => {
          const r = { ...s.results }
          for (const [from, to] of resultRemap) {
            if (r[from]) r[to] = r[from]
            delete r[from]
          }
          return r
        })(),
        groupLayouts: remapLayouts(s.groupLayouts, layoutRemap),
        nextId,
        selectedId: null,
        selectedSub: null
      }))
    },
    addGroupChild: (groupId, kind, override) => {
      const group = get().nodes.find((n) => n.id === groupId)
      if (!group || !isStep(group) || group.data.kind !== 'plotGroup') return
      get().commit()
      const config = startingConfig(kind, override)
      const [child] = toChildren([{ kind, config }], get().nextId)
      set((s) => ({
        nextId: s.nextId + 1,
        selectedSub: child.id,
        nodes: s.nodes.map((n) => {
          if (n.id !== groupId || !isStep(n)) return n
          const cfg = n.data.config as PlotGroupConfig
          return {
            ...n,
            data: { ...n.data, config: { ...cfg, children: [...cfg.children, child] } }
          }
        })
      }))
    },
    addGroupChildren: (groupId, specs) => {
      const group = get().nodes.find((n) => n.id === groupId)
      if (!group || !isStep(group) || group.data.kind !== 'plotGroup' || specs.length === 0) return
      get().commit()
      const startId = get().nextId
      const added = toChildren(
        specs.map((s) => ({
          kind: s.kind,
          config: startingConfig(s.kind, s.override)
        })),
        startId
      )
      set((s) => ({
        nextId: startId + added.length,
        selectedSub: added[added.length - 1].id,
        nodes: s.nodes.map((n) => {
          if (n.id !== groupId || !isStep(n)) return n
          const cfg = n.data.config as PlotGroupConfig
          return {
            ...n,
            data: { ...n.data, config: { ...cfg, children: [...cfg.children, ...added] } }
          }
        })
      }))
    },
    removeGroupChildren: (groupId, childIds) => {
      const group = get().nodes.find((n) => n.id === groupId)
      if (!group || !isStep(group) || group.data.kind !== 'plotGroup' || childIds.length === 0)
        return
      const drop = new Set(childIds)
      const remaining = (group.data.config as PlotGroupConfig).children.filter(
        (c) => !drop.has(c.id)
      )
      get().commit()
      if (remaining.length === 0) {
        set((s) => ({
          nodes: s.nodes.filter((n) => n.id !== groupId),
          edges: s.edges.filter((e) => e.source !== groupId && e.target !== groupId),
          selectedId: s.selectedId === groupId ? null : s.selectedId,
          selectedSub: null
        }))
        return
      }
      set((s) => ({
        selectedSub: remaining[0].id,
        nodes: s.nodes.map((n) =>
          n.id === groupId && isStep(n)
            ? {
                ...n,
                data: {
                  ...n.data,
                  config: { ...(n.data.config as PlotGroupConfig), children: remaining }
                }
              }
            : n
        )
      }))
    },
    removeGroupChild: (groupId, childId) => {
      const group = get().nodes.find((n) => n.id === groupId)
      if (!group || !isStep(group) || group.data.kind !== 'plotGroup') return
      const remaining = (group.data.config as PlotGroupConfig).children.filter(
        (c) => c.id !== childId
      )
      get().commit()
      // Last subcard gone → the group has nothing to show; remove the tile entirely.
      if (remaining.length === 0) {
        set((s) => ({
          nodes: s.nodes.filter((n) => n.id !== groupId),
          edges: s.edges.filter((e) => e.source !== groupId && e.target !== groupId),
          selectedId: s.selectedId === groupId ? null : s.selectedId,
          selectedSub: null
        }))
        return
      }
      set((s) => ({
        selectedSub: remaining[0].id,
        nodes: s.nodes.map((n) =>
          n.id === groupId && isStep(n)
            ? {
                ...n,
                data: {
                  ...n.data,
                  config: { ...(n.data.config as PlotGroupConfig), children: remaining }
                }
              }
            : n
        )
      }))
    },
    moveGroupChild: (groupId, fromId, targetId, place) => {
      if (fromId === targetId) return
      const group = get().nodes.find((n) => n.id === groupId)
      if (!group || !isStep(group) || group.data.kind !== 'plotGroup') return
      get().commit()
      set((s) => ({
        nodes: s.nodes.map((n) => {
          if (n.id !== groupId || !isStep(n)) return n
          const kids = [...(n.data.config as PlotGroupConfig).children]
          const from = kids.findIndex((c) => c.id === fromId)
          if (from < 0) return n
          const [moved] = kids.splice(from, 1)
          // Target index is computed AFTER removal, so `before`/`after` land in the gap.
          let to = kids.findIndex((c) => c.id === targetId)
          if (to < 0) return n
          if (place === 'after') to += 1
          kids.splice(to, 0, moved)
          return {
            ...n,
            data: { ...n.data, config: { ...(n.data.config as PlotGroupConfig), children: kids } }
          }
        })
      }))
    },
    setGroupsCollapsed: (ids, collapsed) => {
      const want = new Set(ids)
      const hits = get().nodes.filter(
        (n) =>
          want.has(n.id) &&
          isStep(n) &&
          n.data.kind === 'plotGroup' &&
          !!(n.data.config as PlotGroupConfig).collapsed !== collapsed
      )
      if (!hits.length) return
      get().commit()
      const ok = new Set(hits.map((n) => n.id))
      // Folding or unfolding changes the tile's height, so bring it to the front of its neighbours.
      lift(ok)
      set((s) => ({
        nodes: elevate(
          s.nodes.map((n) =>
            ok.has(n.id) && isStep(n)
              ? { ...n, data: { ...n.data, config: { ...n.data.config, collapsed } as NodeConfig } }
              : n
          ),
          s.selectedId
        )
      }))
    }
  }
}
