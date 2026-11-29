/** The enrichment map's geometry: the built map placed in px (layoutMap) — columns spread across
 *  the width, nodes sized at one scale and pulled toward what they connect to, and every ribbon's
 *  strands where it leaves and arrives. */
import type { MapGraph, MapLink, MapNode, Strand } from './layout'
import { endOf } from './layoutEdges'

// ── geometry ──────────────────────────────────────────────────────────────────────────────────

export interface MapGeometry {
  /** the plot's height, px — more than asked for when the nodes can't fit it legibly (it scrolls) */
  height: number
  /** px per gene */
  scale: number
}

/** The least share of the visible height a column's genes get between them: where labels can't
 *  all fit, the map grows (and scrolls) rather than shrinking the bars to slivers to make room. */
const SCALE_FLOOR_SHARE = 0.5

/** How many passes pull the nodes toward what they connect to, and how far each moves them. */
const RELAX_PASSES = 8
const RELAX_PULL = 0.6

/** Where a ribbon can't leave a node in one piece (its genes apart on that edge, overlapping terms
 *  allowing no better): 'split' — strands off each run of its genes, merging soon after; 'stack' —
 *  that node's ribbons on that edge stacked in the order they go, each thinned so together they
 *  fill the bar exactly, widening to their full size by the far end. */
export type OverlapFallback = 'split' | 'stack'

/** Place the map in a `width` × `height` px area: columns spread across it (`nodeW` wide), the
 *  order searched in buildMap, every node at least `minSlot` px of its column (its label's line)
 *  with `gap` between. Each node then moves toward where its ribbons leave and arrive (a few passes
 *  each way, keeping the order). Sets every node's x / y0 / y1 and every ribbon's strands. */
export function layoutMap(
  g: MapGraph,
  o: {
    width: number
    height: number
    nodeW: number
    gap: number
    minSlot: number
    fallback?: OverlapFallback
  }
): MapGeometry {
  const cols: MapNode[][] = Array.from({ length: g.columns }, () => [])
  for (const n of g.nodes.values()) cols[n.col].push(n)
  cols.forEach((c) => c.sort((a, b) => a.order - b.order))
  const total = (c: MapNode[], k: number): number =>
    c.reduce((s, n) => s + Math.max(n.genes.length * k, o.minSlot), 0) + o.gap * (c.length - 1)
  const fits = (k: number): boolean => cols.every((c) => total(c, k) <= o.height)
  // the scale: the most at which every column fits the height asked for — but never under the
  // floor (the tallest column's genes over half the height), the map then growing to fit
  const genes = Math.max(1, ...cols.map((c) => c.reduce((s, n) => s + n.genes.length, 0)))
  const floor = (SCALE_FLOOR_SHARE * o.height) / genes
  let lo = 0
  let hi = o.height
  if (fits(0))
    for (let i = 0; i < 40; i++) {
      const m = (lo + hi) / 2
      if (fits(m)) lo = m
      else hi = m
    }
  const k = Math.max(lo, floor)
  const height = Math.max(o.height, ...cols.map((c) => total(c, k)))
  const step = g.columns > 1 ? (o.width - o.nodeW) / (g.columns - 1) : 0
  const hOf = (n: MapNode): number => Math.max(n.genes.length * k, Math.min(2, o.minSlot))
  const slotOf = (n: MapNode): number => Math.max(hOf(n), o.minSlot)
  const top = new Map<string, number>()
  for (const c of cols) {
    let y = (height - total(c, k)) / 2
    for (const n of c) {
      n.x = n.col * step
      top.set(n.id, y)
      y += slotOf(n) + o.gap
    }
  }
  const place = (c: MapNode[]): void => {
    for (const n of c) {
      const h = hOf(n)
      n.y0 = top.get(n.id)! + (slotOf(n) - h) / 2
      n.y1 = n.y0 + h
    }
  }
  // a column kept in its order, its nodes apart and inside the plot
  const settle = (c: MapNode[]): void => {
    let y = 0
    for (const n of c) {
      const t = Math.max(top.get(n.id)!, y)
      top.set(n.id, t)
      y = t + slotOf(n) + o.gap
    }
    let bottom = height
    for (let i = c.length - 1; i >= 0; i--) {
      const n = c[i]
      const t = Math.min(top.get(n.id)!, bottom - slotOf(n))
      top.set(n.id, t)
      bottom = t - o.gap
    }
  }
  const per = (n: MapNode): number => (n.y1 - n.y0) / (n.genes.length || 1)
  const midOn = (n: MapNode, order: readonly string[], genes: readonly string[]): number =>
    n.y0 + endOf(order, genes).mid * per(n)
  const linksIn = new Map<string, MapLink[]>()
  const linksOut = new Map<string, MapLink[]>()
  for (const l of g.links) {
    ;(linksIn.get(l.target) ?? linksIn.set(l.target, []).get(l.target)!).push(l)
    ;(linksOut.get(l.source) ?? linksOut.set(l.source, []).get(l.source)!).push(l)
  }
  // a node moves so its ribbons run level: each ribbon's end on it toward its end on the other
  // node, weighted by its genes
  const pull = (n: MapNode, dir: 'in' | 'out'): void => {
    const ls = (dir === 'in' ? linksIn : linksOut).get(n.id)
    if (!ls?.length) return
    let s = 0
    let w = 0
    for (const l of ls) {
      const s0 = g.nodes.get(l.source)!
      const t0 = g.nodes.get(l.target)!
      const here = dir === 'in' ? midOn(t0, t0.inGenes, l.genes) : midOn(s0, s0.outGenes, l.genes)
      const there = dir === 'in' ? midOn(s0, s0.outGenes, l.genes) : midOn(t0, t0.inGenes, l.genes)
      s += (there - here) * l.genes.length
      w += l.genes.length
    }
    if (w) top.set(n.id, top.get(n.id)! + (s / w) * RELAX_PULL)
  }
  cols.forEach(place)
  for (let it = 0; it < RELAX_PASSES; it++) {
    for (let ci = g.columns - 2; ci >= 0; ci--) {
      for (const n of cols[ci]) pull(n, 'out')
      settle(cols[ci])
      place(cols[ci])
    }
    for (let ci = 1; ci < g.columns; ci++) {
      for (const n of cols[ci]) pull(n, 'in')
      settle(cols[ci])
      place(cols[ci])
    }
  }

  // each ribbon's strands at each end: the runs of its genes on that edge — or, stacking, one
  // thinned slot in the node's stack
  const runsOn = (n: MapNode, order: readonly string[], genes: readonly string[]): Strand[] => {
    const want = new Set(genes)
    const out: Strand[] = []
    const p = per(n)
    order.forEach((gene, i) => {
      if (!want.has(gene)) return
      const last = out[out.length - 1]
      if (last && Math.abs(last.b - (n.y0 + i * p)) < 1e-6) last.b = n.y0 + (i + 1) * p
      else out.push({ a: n.y0 + i * p, b: n.y0 + (i + 1) * p })
    })
    return out.length ? out : [{ a: n.y0, b: n.y0 }]
  }
  for (const l of g.links) {
    l.src = runsOn(g.nodes.get(l.source)!, g.nodes.get(l.source)!.outGenes, l.genes)
    l.tgt = runsOn(g.nodes.get(l.target)!, g.nodes.get(l.target)!.inGenes, l.genes)
  }
  if ((o.fallback ?? 'stack') === 'stack') {
    const stack = (n: MapNode, ls: MapLink[], end: 'src' | 'tgt'): void => {
      if (!ls.some((l) => l[end].length > 1)) return
      const other = (l: MapLink): MapNode => g.nodes.get(end === 'src' ? l.target : l.source)!
      const sorted = [...ls].sort((a, b) => other(a).y0 - other(b).y0)
      const sum = sorted.reduce((s, l) => s + l.genes.length, 0)
      let y = n.y0
      for (const l of sorted) {
        const h = ((n.y1 - n.y0) * l.genes.length) / (sum || 1)
        l[end] = [{ a: y, b: y + h }]
        y += h
      }
    }
    for (const n of g.nodes.values()) {
      stack(n, linksOut.get(n.id) ?? [], 'src')
      stack(n, linksIn.get(n.id) ?? [], 'tgt')
    }
  }
  return { height, scale: k }
}
