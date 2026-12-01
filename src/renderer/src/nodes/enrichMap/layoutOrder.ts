/** The enrichment map's column order: a first order from the source (seedOrder), then the
 *  search over every column's node order and every edge's gene order, scored on ribbons crossing,
 *  ribbons split and ribbons running steep (optimiseOrder) — plus the ordered least-squares fit
 *  (isotonic) that places nodes while keeping them in order. buildMap runs both. */
import {
  type MapGraph,
  type MapInput,
  type MapLink,
  type MapNode,
  termKey,
  termNodeId
} from './layout'
import { edgeGroups, type End, endsOf, inversions, orderGroups } from './layoutEdges'

// ── order ─────────────────────────────────────────────────────────────────────────────────────
// The map's order is two kinds of choice: each column's nodes top to bottom, and — at each edge of
// each node — its genes top to bottom, which places where every ribbon leaves or arrives. A node's
// two edges are ordered apart (nothing ties them: no ribbon passes through a bar), each by the
// nodes on that side. A clean edge has every ribbon's genes together, in the order of the nodes
// they reach, so nothing there splits or crosses; overlapping terms can make that impossible, and
// then the split falls on the smallest ribbons. The columns are searched as a whole (the top level
// too — a parent may move so its children come out clean), scored on ribbons crossing, ribbons
// split and ribbons running steep.

/** A ribbon's slope costs this much per gene per gene-height of drop (see SPLIT_COST, layoutEdges). */
const SLOPE_COST = 0.02
/** Room between nodes in a column, in genes, when placing before there's a scale. */
const GAP_UNITS = 2
/** Passes of the column search. */
const SWAP_PASSES = 4
/** Rounds of edge search and node swaps. */
const ROUNDS = 3

/** A first order to search from: the top level in the source's order, the rest by the average place
 *  of what they connect to, a few sweeps each way (the barycentre method). */
export function seedOrder(g: MapGraph, input: MapInput): void {
  const { nodes, links, columns } = g
  const sig = new Map(input.terms.map((t, i) => [termNodeId(termKey(t)), i]))
  const cols: MapNode[][] = Array.from({ length: columns }, () => [])
  for (const n of nodes.values()) cols[n.col].push(n)
  const rank = input.topRank ?? (() => 0)
  cols.forEach((c) =>
    c.sort((a, b) =>
      a.kind === 'level' && a.level === 0 && b.kind === 'level' && b.level === 0
        ? rank(a.label) - rank(b.label) || a.label.localeCompare(b.label)
        : (sig.get(a.id) ?? -1) - (sig.get(b.id) ?? -1) || b.genes.length - a.genes.length
    )
  )
  const weight = new Map(links.map((l) => [l.id, l.genes.length]))
  const pos = new Map<string, number>()
  cols.forEach((c) => c.forEach((n, i) => pos.set(n.id, (i + 0.5) / c.length)))
  const by = (others: string[], key: (o: string) => string): number | null => {
    let s = 0
    let w = 0
    for (const o of others) {
      const k = weight.get(key(o)) ?? 1
      s += (pos.get(o) ?? 0.5) * k
      w += k
    }
    return w ? s / w : null
  }
  const sweep = (c: MapNode[], key: (n: MapNode) => number | null): void => {
    const keyed = c.map((n, i) => ({ n, k: key(n) ?? (i + 0.5) / c.length, i }))
    keyed.sort((a, b) => a.k - b.k || a.i - b.i)
    c.splice(0, c.length, ...keyed.map((e) => e.n))
    c.forEach((n, i) => pos.set(n.id, (i + 0.5) / c.length))
  }
  for (let it = 0; it < 4; it++) {
    for (let ci = 1; ci < columns; ci++)
      sweep(cols[ci], (n) => by(n.parents, (p) => `${p}\u0001${n.id}`))
    for (let ci = columns - 2; ci >= 0; ci--)
      sweep(cols[ci], (n) => by(n.children, (c) => `${n.id}\u0001${c}`))
  }
  cols.forEach((c) => c.forEach((n, i) => (n.order = i)))
}

/** Search the columns' order: from the seed, every neighbouring pair in every column swapped and
 *  kept swapped when the map scores better, a few passes (fewer on a big map) — the map scored on
 *  ribbons crossing, split at either end, and running steep, in gene units, with nodes stacked
 *  GAP_UNITS apart. Ribbons cross in a gap between two columns, so each gap counts every ribbon
 *  passing through it, a long one (aspect → term, past a GO ancestor's column) too. A swap moves
 *  only its two nodes, so only their neighbours' edges are re-ordered (quickly, meanwhile) — then
 *  every edge is searched in full for the order settled on. */
export function optimiseOrder(g: MapGraph): void {
  const cols: MapNode[][] = Array.from({ length: g.columns }, () => [])
  for (const n of g.nodes.values()) cols[n.col].push(n)
  cols.forEach((c) => c.sort((a, b) => a.order - b.order))
  const linksOut = new Map<string, MapLink[]>()
  const linksIn = new Map<string, MapLink[]>()
  for (const l of g.links) {
    ;(linksOut.get(l.source) ?? linksOut.set(l.source, []).get(l.source)!).push(l)
    ;(linksIn.get(l.target) ?? linksIn.set(l.target, []).get(l.target)!).push(l)
  }
  // where each node will sit (the middle of it, in gene units): the tallest column stacked; every
  // other column — shorter, so it has room to move — its nodes where their ribbons pull them (as
  // layoutMap's relaxation will), columns outward from the tallest, kept in order and apart
  const heightOf = (c: MapNode[]): number =>
    c.reduce((s, n) => s + n.genes.length, 0) + GAP_UNITS * (c.length - 1)
  const tallest = cols.reduce((b, c, i) => (heightOf(c) > heightOf(cols[b]) ? i : b), 0)
  const outward = cols
    .map((_, i) => i)
    .sort((a, b) => Math.abs(a - tallest) - Math.abs(b - tallest))
  const mids = new Map<string, number>()
  const place = (): void => {
    let y = 0
    for (const n of cols[tallest]) {
      mids.set(n.id, y + n.genes.length / 2)
      y += n.genes.length + GAP_UNITS
    }
    const placed = new Set(cols[tallest].map((n) => n.id))
    for (const ci of outward.slice(1)) {
      const c = cols[ci]
      const want = c.map((n, i) => {
        let s = 0
        let w = 0
        for (const l of [...(linksIn.get(n.id) ?? []), ...(linksOut.get(n.id) ?? [])]) {
          const o = l.source === n.id ? l.target : l.source
          if (!placed.has(o)) continue
          s += mids.get(o)! * l.genes.length
          w += l.genes.length
        }
        return w ? s / w : (mids.get(n.id) ?? i)
      })
      isotonic(
        want,
        c.map((n) => n.genes.length),
        GAP_UNITS
      ).forEach((y, i) => mids.set(c[i].id, y))
      for (const n of c) placed.add(n.id)
    }
  }
  const at = (id: string): number => mids.get(id)!
  const sets = new Map([...g.nodes.values()].map((n) => [n.id, new Set(n.genes)]))
  const ends = new Map<string, { s: End; t: End }>(
    g.links.map((l) => [
      l.id,
      { s: { mid: 0, cost: 0, end: 'bottom' }, t: { mid: 0, cost: 0, end: 'bottom' } }
    ])
  )
  // each edge's gene groups: fixed by the ribbons, whatever the order — worked out once
  const groupsOf = new Map(
    [...g.nodes.values()].map((n) => [
      n.id,
      {
        out: edgeGroups(
          n.genes,
          n.children.map((id) => ({ genes: sets.get(id)! }))
        ),
        in: edgeGroups(
          n.genes,
          n.parents.map((id) => ({ genes: sets.get(id)! }))
        )
      }
    ])
  )
  const orderNode = (n: MapNode, search: boolean): void => {
    const gr = groupsOf.get(n.id)!
    n.outGenes = n.children.length ? orderGroups(gr.out, n.children.map(at), search) : [...n.genes]
    n.inGenes = n.parents.length ? orderGroups(gr.in, n.parents.map(at), search) : [...n.genes]
    const out = linksOut.get(n.id) ?? []
    const into = linksIn.get(n.id) ?? []
    endsOf(
      n.outGenes,
      out.map((l) => l.genes)
    ).forEach((e, i) => (ends.get(out[i].id)!.s = e))
    endsOf(
      n.inGenes,
      into.map((l) => l.genes)
    ).forEach((e, i) => (ends.get(into[i].id)!.t = e))
  }

  const reorder = (): void => {
    cols.forEach((c) => c.forEach((n, i) => (n.order = i)))
    place()
  }
  reorder()
  // the ribbons through each gap between neighbouring columns: the ones that can cross there
  const L = g.links.length
  const src = g.links.map((l) => g.nodes.get(l.source)!)
  const tgt = g.links.map((l) => g.nodes.get(l.target)!)
  const weight = g.links.map((l) => l.genes.length)
  const gaps = Array.from({ length: Math.max(0, g.columns - 1) }, (_, j) => {
    const ls = g.links.map((_, i) => i).filter((i) => src[i].col <= j && j < tgt[i].col)
    return {
      ls,
      root: ls.map((i) => Math.sqrt(weight[i])),
      p: new Float64Array(ls.length),
      q: new Float64Array(ls.length)
    }
  })
  const sy = new Float64Array(L)
  const ty = new Float64Array(L)
  const score = (): number => {
    let cost = 0
    g.links.forEach((l, i) => {
      const s = src[i]
      const t = tgt[i]
      const e = ends.get(l.id)!
      cost += e.s.cost + e.t.cost
      sy[i] = mids.get(s.id)! - s.genes.length / 2 + e.s.mid
      ty[i] = mids.get(t.id)! - t.genes.length / 2 + e.t.mid
      cost += SLOPE_COST * weight[i] * Math.abs(sy[i] - ty[i])
    })
    // crossings: in each gap, each pair of ribbons whose heights either side of it run opposite
    // ways (a long ribbon's taken along the straight line between its ends), weighted by the two's
    // genes (their geometric mean — separable, so counted by sorting)
    gaps.forEach(({ ls, root, p, q }, j) => {
      if (ls.length < 2) return
      ls.forEach((i, k) => {
        const c0 = src[i].col
        const step = (ty[i] - sy[i]) / (tgt[i].col - c0)
        p[k] = sy[i] + step * (j - c0)
        q[k] = p[k] + step
      })
      inversions(p, q, root, (k, above) => (cost += above * root[k]))
    })
    return cost
  }
  // rounds: every edge searched for where the nodes are, then the nodes swapped for those edges'
  // orders (each swap judged with the edges as they are — the search inside a swap would cost too
  // much), until a round moves nothing
  const all = [...g.nodes.values()]
  const passes = g.links.length > 300 ? 1 : SWAP_PASSES
  for (let round = 0; round < ROUNDS; round++) {
    for (const n of all) orderNode(n, true)
    let best = score()
    let moved = false
    for (let pass = 0; pass < passes; pass++) {
      let improved = false
      for (const c of cols)
        for (let i = 0; i + 1 < c.length; i++) {
          ;[c[i], c[i + 1]] = [c[i + 1], c[i]]
          reorder()
          const sc = score()
          if (sc < best - 1e-9) {
            best = sc
            improved = moved = true
          } else {
            ;[c[i], c[i + 1]] = [c[i + 1], c[i]]
            reorder()
          }
        }
      if (!improved) break
    }
    if (!moved) return
  }
  for (const n of all) orderNode(n, true)
}

/** Heights as near `want` as they can be (least squares, weighted by `size`) while kept in order
 *  and apart: each item's middle at least half of each size plus `gap` below the one before — pool
 *  adjacent violators, on the wanted heights less each item's least offset. */
export function isotonic(want: readonly number[], size: readonly number[], gap: number): number[] {
  const n = want.length
  const off: number[] = []
  for (let i = 0; i < n; i++) off.push(i ? off[i - 1] + (size[i - 1] + size[i]) / 2 + gap : 0)
  const blocks: { v: number; w: number; len: number }[] = []
  for (let i = 0; i < n; i++) {
    let b = { v: want[i] - off[i], w: Math.max(size[i], 1e-6), len: 1 }
    while (blocks.length && blocks[blocks.length - 1].v > b.v) {
      const p = blocks.pop()!
      b = { v: (p.v * p.w + b.v * b.w) / (p.w + b.w), w: p.w + b.w, len: p.len + b.len }
    }
    blocks.push(b)
  }
  const out: number[] = []
  for (const b of blocks) for (let k = 0; k < b.len; k++) out.push(b.v + off[out.length])
  return out
}
