/** The pathway map laid out by the Eclipse Layout Kernel (elkjs): its layered algorithm —
 *  network simplex layers, crossings cut by layer sweeps, Brandes–Köpf places, right-angled
 *  routes with each edge's ends spread along its box — then every corner cut at 45° (chamfer.ts).
 *  Disconnected parts are packed toward the tile's shape. Asynchronous (elkjs's API is).
 *
 *  Coordinates px, a node's x / y its centre. */
import type { ElkNode } from 'elkjs/lib/elk-api'
import ELK from 'elkjs/lib/elk.bundled.js'

import { chamfer } from './chamfer'

/** A node to lay out: its box, px. */
export interface LNode {
  id: string
  w: number
  h: number
}

export interface LEdge {
  from: string
  to: string
}

export interface Laid {
  /** each node's centre */
  pos: Map<string, { x: number; y: number }>
  /** each edge's route, aligned with the edges given: from its source's box to its target's,
   *  through its turns (empty for an edge onto itself) */
  paths: { x: number; y: number }[][]
  width: number
  height: number
}

/** A corner's 45° cut, px. */
const CHAMFER = 8
/** The parts' packing aims at the tile's width over this height, px. */
const ASPECT_H = 700

let elk: InstanceType<typeof ELK> | null = null

export async function elkLayout(
  nodes: readonly LNode[],
  edges: readonly LEdge[],
  o: { rowWidth: number; nodeGap: number; layerGap: number }
): Promise<Laid> {
  elk ??= new ELK()
  const ids = new Set(nodes.map((n) => n.id))
  const usable = edges
    .map((e, i) => ({ ...e, i }))
    .filter((e) => e.from !== e.to && ids.has(e.from) && ids.has(e.to))
  const input: ElkNode = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'DOWN',
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.layered.layering.strategy': 'NETWORK_SIMPLEX',
      'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
      'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP',
      'elk.layered.highDegreeNodes.treatment': 'true',
      'elk.layered.thoroughness': '20',
      'elk.spacing.nodeNode': String(o.nodeGap),
      'elk.layered.spacing.nodeNodeBetweenLayers': String(o.layerGap),
      'elk.layered.spacing.edgeNodeBetweenLayers': '10',
      'elk.spacing.edgeEdge': '6',
      'elk.layered.spacing.edgeEdgeBetweenLayers': '6',
      'elk.separateConnectedComponents': 'true',
      'elk.spacing.componentComponent': String(o.layerGap),
      'elk.aspectRatio': String(Math.max(0.5, o.rowWidth / ASPECT_H))
    },
    children: nodes.map((n) => ({ id: n.id, width: n.w, height: n.h })),
    edges: usable.map((e) => ({ id: `e${e.i}`, sources: [e.from], targets: [e.to] }))
  }
  const out = await elk.layout(input)
  const pos = new Map<string, { x: number; y: number }>()
  for (const c of out.children ?? [])
    pos.set(c.id, { x: (c.x ?? 0) + (c.width ?? 0) / 2, y: (c.y ?? 0) + (c.height ?? 0) / 2 })
  const paths: { x: number; y: number }[][] = edges.map(() => [])
  for (const e of out.edges ?? []) {
    const i = Number(e.id.slice(1))
    const pts: { x: number; y: number }[] = []
    for (const s of e.sections ?? []) pts.push(s.startPoint, ...(s.bendPoints ?? []), s.endPoint)
    paths[i] = chamfer(pts, CHAMFER)
  }
  return { pos, paths, width: out.width ?? 0, height: out.height ?? 0 }
}
