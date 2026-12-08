/** A Reactome diagram as a graph, for laying out afresh (ELK: elk.ts) instead of on Reactome's
 *  own positions: each entity once (one Reactome draws twice — the same name, compartment and
 *  all — is one node), each reaction a point its inputs run into and its products out of, its
 *  catalysts, activators and inhibitors pointing at it. Pure. */
import type { PathGraph, PathEdge, PathNode } from './graph'
import { shortName, type ReactomeNode, type ReactomeReaction } from './reactomeFigure'

export function reactomeGraph(reply: {
  title?: string
  nodes?: ReactomeNode[]
  reactions?: ReactomeReaction[]
}): { graph: PathGraph; nodeOf: Map<number, string> } {
  const nodeOf = new Map<number, string>()
  const nodes = new Map<string, PathNode>()
  for (const n of reply.nodes ?? []) {
    const id = `n:${n.label}`
    nodeOf.set(n.id, id)
    if (nodes.has(id)) continue
    nodes.set(id, {
      id,
      kind: n.kind,
      label: shortName(n.label),
      names: n.kind === 'gene' ? n.accs : []
    })
  }
  const edges = new Map<string, PathEdge>()
  const link = (
    a: string | undefined,
    b: string | undefined,
    e: Omit<PathEdge, 'from' | 'to'>
  ): void => {
    if (!a || !b || a === b) return
    const key = `${a}>${b}>${e.kind}`
    if (!edges.has(key)) edges.set(key, { from: a, to: b, ...e })
  }
  for (const r of reply.reactions ?? []) {
    const rid = `rx:${r.rid}`
    nodes.set(rid, {
      id: rid,
      kind: 'reaction',
      label: r.name,
      names: []
    })
    for (const i of r.inputs) link(nodeOf.get(i), rid, { kind: 'consume', dashed: false })
    for (const o of r.outputs) link(rid, nodeOf.get(o), { kind: 'react', dashed: false })
    for (const c of r.catalysts) link(nodeOf.get(c), rid, { kind: 'bind', dashed: true })
    for (const a of r.activators) link(nodeOf.get(a), rid, { kind: 'activate', dashed: true })
    for (const h of r.inhibitors) link(nodeOf.get(h), rid, { kind: 'inhibit', dashed: true })
  }
  // an entity no reaction touches stays (it's on the diagram), a reaction always has its own
  return {
    graph: { title: reply.title ?? '', nodes: [...nodes.values()], edges: [...edges.values()] },
    nodeOf
  }
}
