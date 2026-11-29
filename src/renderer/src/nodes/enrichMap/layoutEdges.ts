/** The enrichment map's edges: how a node's genes are ordered down one of its edges so the
 *  ribbons there leave or arrive whole and uncrossed — the edge's gene groups (edgeGroups), their
 *  search (edgeOrder), what an order costs (split ribbons, crossings), and where each ribbon's
 *  genes end up sitting on the edge (endOf). Used by the column search (layoutOrder) and the
 *  geometry (layoutGeometry). */

/** A split ribbon's pieces off its main one cost this much per gene, plus a gene per gene they lie
 *  in from the end of the bar they gather at (piecesOf); a crossing, the two ribbons' genes (their geometric
 *  mean); a ribbon's slope, this much per gene per gene-height of drop. */
const SPLIT_COST = 3
/** …and this much per gene between it and the main piece (its strand's way back to the band). */
const APART_COST = 0.25

/** A ribbon's pieces on an edge `total` genes long (each [start, length], in order), gathered at
 *  the bar's `end`: its place — the middle of its main piece (the longest; of equals, the one
 *  furthest from that end), which is where its band runs — and what its other pieces cost: their
 *  genes, each by how far it lies from that end and from the main piece. So when overlap leaves no
 *  order that keeps every ribbon whole, the pieces gather together at one end of the bar, their
 *  strands peeling off beside the whole ribbons rather than through them — whichever ribbons it
 *  takes, big or small; and splitting a ribbon never moves its place, so it never pays just to move
 *  it toward where it goes. */
function piecesOf(
  pieces: readonly (readonly [number, number])[],
  total: number,
  end: End['end']
): { mid: number; cost: number } {
  const depth = (r: readonly [number, number]): number =>
    end === 'top' ? r[0] : total - r[0] - r[1]
  let main = 0
  for (let i = 1; i < pieces.length; i++) {
    const r = pieces[i]
    const m = pieces[main]
    if (r[1] > m[1] || (r[1] === m[1] && depth(r) > depth(m))) main = i
  }
  const [m0, mLen] = pieces[main]
  let cost = 0
  pieces.forEach((r, i) => {
    if (i === main) return
    const apart = r[0] < m0 ? m0 - r[0] - r[1] : r[0] - m0 - mLen
    cost += r[1] * (SPLIT_COST + depth(r) + APART_COST * apart)
  })
  return { mid: pieces[main][0] + pieces[main][1] / 2, cost }
}
/** An edge's gene groups searched in full up to this many, briefly up to the next, else not. */
const SEARCH_FULL = 30
const SEARCH_MAX = 60
/** Shuffled starts for an edge that can't be untangled. */
const RESTARTS = 6

/** One edge's gene order: `genes` grouped by the ribbons at that edge they belong to (genes in
 *  just the same ribbons move as one), the groups ordered so each ribbon's genes lie together and
 *  in the order of the nodes the ribbons reach (`ends`, each its genes and that node's place) — a
 *  first order by the highest and lowest of them a group reaches, then (with `search`) each group
 *  tried at every place, kept where the edge scores best, until nothing improves. */
export function edgeOrder(
  genes: readonly string[],
  ends: readonly { genes: ReadonlySet<string>; at: number }[],
  search: boolean
): string[] {
  return orderGroups(
    edgeGroups(genes, ends),
    ends.map((e) => e.at),
    search
  )
}

/** An edge's genes grouped by the ribbons there they belong to (`ends`' gene sets) — which genes
 *  move together; it depends on the ribbons alone, not on where their nodes sit. */
export interface EdgeGroup {
  ends: number[]
  genes: string[]
}
export function edgeGroups(
  genes: readonly string[],
  ends: readonly { genes: ReadonlySet<string> }[]
): EdgeGroup[] {
  const groups = new Map<string, EdgeGroup>()
  for (const gene of genes) {
    const es: number[] = []
    ends.forEach((e, i) => e.genes.has(gene) && es.push(i))
    const key = es.join(',')
    const gr = groups.get(key) ?? groups.set(key, { ends: es, genes: [] }).get(key)!
    gr.genes.push(gene)
  }
  return [...groups.values()]
}

/** The groups ordered for the ribbons' nodes' places (`at`): first by the highest and lowest place a
 *  group reaches, then (with `search`) each tried at every place and kept where the edge scores
 *  best, until nothing improves — budgeted on a crowded edge (a hub of a big map), where the first
 *  order stands more on its own. */
export function orderGroups(
  groups: readonly EdgeGroup[],
  at: readonly number[],
  search: boolean
): string[] {
  const keyed = groups.map((gr) => {
    let lo = Infinity
    let hi = Infinity
    if (gr.ends.length) {
      lo = Math.min(...gr.ends.map((i) => at[i]))
      hi = Math.max(...gr.ends.map((i) => at[i]))
    }
    return { gr, lo, hi, shared: gr.ends.length > 1 }
  })
  const byPlace = [...keyed].sort((a, b) => a.lo - b.lo || a.hi - b.hi)
  const first = byPlace.map((k) => k.gr)
  const sweeps = first.length > SEARCH_FULL ? (first.length > SEARCH_MAX ? 0 : 2) : 8
  if (!search || first.length <= 2 || sweeps === 0) return first.flatMap((a) => a.genes)
  // the search from a few first orders, as where it ends depends on where it starts: by place;
  // and the genes shared by ribbons gathered at the bottom, or the top (overlap that can't be
  // untangled is best pieced out at an end); each group — and on a small edge each run of two or
  // three — tried at every place; the best end kept
  const ends = at.map((a) => ({ at: a }))
  const small = first.length <= SEARCH_FULL
  const sharedLast = [...byPlace.filter((k) => !k.shared), ...byPlace.filter((k) => k.shared)].map(
    (k) => k.gr
  )
  const nShared = byPlace.filter((k) => k.shared).length
  const sharedFirst = [
    ...sharedLast.slice(sharedLast.length - nShared),
    ...sharedLast.slice(0, sharedLast.length - nShared)
  ]
  const climb = (start: readonly EdgeGroup[], span: number): [EdgeGroup[], number] => {
    const atoms = [...start]
    let best = edgeCost(atoms, ends)
    for (let sweep = 0; sweep < sweeps; sweep++) {
      let improved = false
      for (let len = 1; len <= span; len++)
        for (let i = 0; i + len <= atoms.length; i++) {
          const run = atoms.splice(i, len)
          let bestAt = i
          for (let j = 0; j <= atoms.length; j++) {
            atoms.splice(j, 0, ...run)
            const c = edgeCost(atoms, ends)
            if (c < best - 1e-9) {
              best = c
              bestAt = j
              improved = true
            }
            atoms.splice(j, len)
          }
          atoms.splice(bestAt, 0, ...run)
        }
      if (!improved) break
    }
    return [atoms, best]
  }
  const starts = small ? [first, sharedLast, sharedFirst] : [first]
  let [bestOrder, bestAll] = climb(first, 1)
  const consider = (start: readonly EdgeGroup[]): void => {
    const [o, c] = climb(start, 1)
    if (c < bestAll - 1e-9) [bestOrder, bestAll] = [o, c]
  }
  starts.slice(1).forEach(consider)
  // where an edge can't be untangled the search has many ends: a few more starts, shuffled (the
  // same each time, so a map lays out the same); then the best polished with runs of two or three
  if (small && splitIn(bestOrder, ends)) {
    let seed = 12345
    const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let r = 0; r < RESTARTS; r++) {
      const sh = [...first]
      for (let i = sh.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1))
        ;[sh[i], sh[j]] = [sh[j], sh[i]]
      }
      consider(sh)
    }
    bestOrder = climb(bestOrder, 3)[0]
  }
  return bestOrder.flatMap((a) => a.genes)
}

/** An edge's cost: each ribbon's pieces (piecesOf), and each pair of ribbons out of the order of
 *  the nodes they reach, how far they're out of it. */
function edgeCost(
  atoms: readonly { ends: number[]; genes: string[] }[],
  ends: readonly { at: number }[]
): number {
  const last = new Array<number>(ends.length).fill(-2)
  const pieces = ends.map((): [number, number][] => [])
  let pos = 0
  atoms.forEach((a, k) => {
    for (const e of a.ends) {
      if (last[e] !== k - 1) pieces[e].push([pos, 0])
      pieces[e][pieces[e].length - 1][1] += a.genes.length
      last[e] = k
    }
    pos += a.genes.length
  })
  const live = ends.map((_, e) => e).filter((e) => pieces[e].length > 0)
  // the pieces gathered at one end of the bar, whichever costs less
  const gathered = (end: End['end']): { mid: number; cost: number }[] =>
    live.map((e) => piecesOf(pieces[e], pos, end))
  const top = gathered('top')
  const bottom = gathered('bottom')
  const sum = (ps: { cost: number }[]): number => ps.reduce((s, p) => s + p.cost, 0)
  const side = sum(top) < sum(bottom) ? top : bottom
  let cost = sum(side)
  const mid = side.map((p) => p.mid)
  // ribbons out of order: over each pair whose nodes run one way and whose genes the other, how
  // far apart the genes are (pair by pair on a small edge — quicker there than sorting)
  const at = live.map((e) => ends[e].at)
  if (live.length <= 32) {
    for (let i = 0; i < live.length; i++)
      for (let j = 0; j < live.length; j++)
        if (at[i] < at[j] && mid[i] > mid[j]) cost += mid[i] - mid[j]
  } else inversions(at, mid, mid, (j, above, count) => (cost += above - count * mid[j]))
  return cost
}

/** Over items in order of `p`, each item j told the sum of `a` over the items before it whose `q`
 *  is greater than its own, and how many — every pair out of order, in O(n log n) (a Fenwick tree
 *  over q's ranks). Items tied on p aren't counted as out of order. */
export function inversions(
  p: ArrayLike<number>,
  q: ArrayLike<number>,
  a: ArrayLike<number>,
  each: (j: number, sumA: number, count: number) => void
): void {
  const n = p.length
  if (n < 2) return
  const byP = new Int32Array(n)
  const byQ = new Int32Array(n)
  for (let i = 0; i < n; i++) byP[i] = byQ[i] = i
  byP.sort((i, j) => p[i] - p[j] || q[i] - q[j])
  byQ.sort((i, j) => q[i] - q[j])
  // q's ranks, ties sharing one
  const rank = new Int32Array(n)
  let r = 0
  for (let k = 0; k < n; k++) {
    if (k === 0 || q[byQ[k]] !== q[byQ[k - 1]]) r++
    rank[byQ[k]] = r
  }
  const sums = new Float64Array(r + 1)
  const counts = new Int32Array(r + 1)
  let totalA = 0
  let total = 0
  for (let m = 0; m < n; m++) {
    const j = byP[m]
    const rj = rank[j]
    let sa = 0
    let c = 0
    for (let k = rj; k > 0; k -= k & -k) {
      sa += sums[k]
      c += counts[k]
    }
    each(j, totalA - sa, total - c)
    for (let k = rj; k <= r; k += k & -k) {
      sums[k] += a[j]
      counts[k] += 1
    }
    totalA += a[j]
    total += 1
  }
}

/** Whether any ribbon is in pieces on an edge ordered `atoms`. */
function splitIn(atoms: readonly EdgeGroup[], ends: readonly unknown[]): boolean {
  const last = new Array<number>(ends.length).fill(-2)
  for (let k = 0; k < atoms.length; k++)
    for (const e of atoms[k].ends) {
      if (last[e] >= 0 && last[e] !== k - 1) return true
      last[e] = k
    }
  return false
}

/** A ribbon's end on an edge: its place there (in genes, from the top) and what its pieces cost
 *  (piecesOf), gathered at its edge's end of the bar. */
export interface End {
  mid: number
  cost: number
  /** the end of the bar its edge's pieces gather at */
  end: 'top' | 'bottom'
}

/** Where a ribbon's genes sit on an edge ordered `order` (`place`: its genes' places on it, shared
 *  by the edge's ribbons). */
export function endOf(
  order: readonly string[],
  genes: readonly string[],
  place: ReadonlyMap<string, number> = placesOf(order),
  end: End['end'] = 'bottom'
): End {
  const at = genes.map((g) => place.get(g)).filter((i): i is number => i !== undefined)
  if (!at.length) return { mid: 0, cost: 0, end }
  at.sort((a, b) => a - b)
  const pieces: [number, number][] = [[at[0], 1]]
  for (let i = 1; i < at.length; i++) {
    if (at[i] !== at[i - 1] + 1) pieces.push([at[i], 1])
    else pieces[pieces.length - 1][1]++
  }
  return { ...piecesOf(pieces, order.length, end), end }
}

/** The ends of an edge's ribbons (each its genes), the pieces gathered at whichever end of the bar
 *  costs less. */
export function endsOf(order: readonly string[], ribbons: readonly (readonly string[])[]): End[] {
  const place = placesOf(order)
  const top = ribbons.map((g) => endOf(order, g, place, 'top'))
  const bottom = ribbons.map((g) => endOf(order, g, place, 'bottom'))
  const sum = (es: End[]): number => es.reduce((s, e) => s + e.cost, 0)
  return sum(top) < sum(bottom) ? top : bottom
}
const placeMemo = new WeakMap<readonly string[], Map<string, number>>()
function placesOf(order: readonly string[]): Map<string, number> {
  let m = placeMemo.get(order)
  if (!m) placeMemo.set(order, (m = new Map(order.map((g, i) => [g, i]))))
  return m
}
