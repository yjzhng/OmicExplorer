/** The enrichment map's layout: a flow of the enriched terms out of the levels their source files
 *  them under (KEGG category › group, GO aspect, …) into the terms — GO terms nested inside their
 *  enriched ancestors — and on into the gene modules that gather them, on the right. Pure: the
 *  graph (buildMap), then its geometry in px (layoutMap); MapView draws it.
 *
 *  - A node is as tall as its hit genes (a term's own; a level's, every term under it; a module's,
 *    every term in it), at one scale for the whole map.
 *  - A ribbon carries the genes its two nodes share. Ribbons into one node OVERLAP on its genes
 *    rather than stack, so a node keeps its true height and overlap reads as depth: a term filed
 *    under two groups takes two full-height ribbons, one over the other.
 *  - A ribbon leaves and arrives where its genes sit on each node's edge; the order of the columns
 *    and of every edge is searched for the map as a whole (see layoutOrder and layoutEdges).
 *  - A node's parents are reduced to its nearest: a term inside an enriched GO ancestor flows from
 *    that ancestor, not again from the aspect above it. */
import { optimiseOrder, seedOrder } from './layoutOrder'

export interface MapTermIn {
  term: string
  /** the hit genes (ORA: query genes in the term; GSEA: leading edge), as uniqIDs */
  genes: readonly string[]
  pAdjust: number
  direction: 'up' | 'down' | 'both'
  /** its top-level group (the colour) */
  category?: string
}

export interface MapInput {
  /** the terms to draw, most significant first */
  terms: readonly MapTermIn[]
  /** the source's levels, top first (TermLevels) */
  levels: readonly string[]
  /** term → its paths down the levels (TermLevels) */
  paths: ReadonlyMap<string, string[][]>
  /** term → its gene module (none: absent); unset = no modules column */
  modules?: ReadonlyMap<string, string>
  /** GO term → its ancestors among the tested terms (main/goHierarchy) */
  ancestors?: Readonly<Record<string, readonly string[]>>
  /** a top-level group's place in the source's fixed order (groupOrder.ts) */
  topRank?: (group: string) => number
}

export type MapNodeKind = 'level' | 'module' | 'term'
export interface MapNode {
  id: string
  kind: MapNodeKind
  label: string
  /** a level node's level (0 = the top) */
  level?: number
  /** the term behind a term node */
  term?: MapTermIn
  /** the top-level group it's coloured by (a module: none — its own colour) */
  top?: string
  /** its genes */
  genes: string[]
  /** its genes down each edge (buildMap's order search): where its ribbons arrive, and leave */
  inGenes: string[]
  outGenes: string[]
  parents: string[]
  children: string[]
  col: number
  /** its place in its column, top first */
  order: number
  /** px, set by layoutMap */
  x: number
  y0: number
  y1: number
}
export interface MapLink {
  id: string
  source: string
  target: string
  /** the genes the two nodes share */
  genes: string[]
  /** px, set by layoutMap: the ribbon's strands at its source and at its target, top to bottom —
   *  one strand where its genes lie together on that edge, one per run of them where they don't
   *  (or, stacking, its slot in the node's stack) */
  src: Strand[]
  tgt: Strand[]
}
/** A span of a node's edge, px. */
export interface Strand {
  a: number
  b: number
}
export interface MapGraph {
  nodes: Map<string, MapNode>
  links: MapLink[]
  columns: number
}

const levelId = (i: number, name: string): string => `L${i}:${name}`
export const moduleNodeId = (m: string): string => `M:${m}`
export const termNodeId = (t: string): string => `T:${t}`

/** The map's nodes and ribbons, columns and order — no geometry yet. */
export function buildMap(input: MapInput): MapGraph {
  const nodes = new Map<string, MapNode>()
  const geneSets = new Map<string, Set<string>>()
  const node = (
    id: string,
    kind: MapNodeKind,
    label: string,
    extra?: Partial<MapNode>
  ): MapNode => {
    let n = nodes.get(id)
    if (!n) {
      n = {
        id,
        kind,
        label,
        genes: [],
        inGenes: [],
        outGenes: [],
        parents: [],
        children: [],
        col: 0,
        order: 0,
        x: 0,
        y0: 0,
        y1: 0
      }
      Object.assign(n, extra)
      nodes.set(id, n)
      geneSets.set(id, new Set())
    }
    return n
  }
  const addGenes = (id: string, genes: Iterable<string>): void => {
    const s = geneSets.get(id)!
    for (const g of genes) s.add(g)
  }
  const edge = (p: string, c: string): void => {
    const pn = nodes.get(p)!
    const cn = nodes.get(c)!
    if (!pn.children.includes(c)) pn.children.push(c)
    if (!cn.parents.includes(p)) cn.parents.push(p)
  }
  const shown = new Set(input.terms.map((t) => t.term))
  /** each term's own parents before reduction: its last levels (its enriched GO ancestors join
   *  them below) */
  const base = new Map<string, string[]>()
  /** each term's module: the terms flow on into it, on the right */
  const moduleOf = new Map<string, string>()
  for (const t of input.terms) {
    const tid = termNodeId(t.term)
    node(tid, 'term', t.term, { term: t, top: t.category })
    addGenes(tid, t.genes)
    const lasts: string[] = []
    for (const path of input.paths.get(t.term) ?? []) {
      path.forEach((name, i) => {
        const id = levelId(i, name)
        node(id, 'level', name, { level: i, top: path[0] })
        addGenes(id, t.genes)
        if (i > 0) edge(levelId(i - 1, path[i - 1]), id)
      })
      if (path.length) lasts.push(levelId(path.length - 1, path[path.length - 1]))
    }
    const m = input.modules?.get(t.term)
    if (m !== undefined) {
      const mid = moduleNodeId(m)
      node(mid, 'module', m)
      addGenes(mid, t.genes)
      moduleOf.set(tid, mid)
    }
    base.set(tid, [...new Set(lasts)])
  }
  // every candidate edge into a term — its own parents and its enriched GO ancestors — then each
  // term keeps only its nearest (a candidate that's an ancestor of another candidate goes). An
  // ancestor counts only if it shares a hit gene with the term: annotation lists name the most
  // specific term, so an ancestor can hold none of its child's genes, and nesting with no ribbon
  // would only strand the ancestor in a column of its own
  const cand = new Map<string, string[]>()
  for (const t of input.terms) {
    const tid = termNodeId(t.term)
    const anc = (input.ancestors?.[t.term] ?? [])
      .filter((a) => shown.has(a) && t.genes.some((g) => geneSets.get(termNodeId(a))!.has(g)))
      .map(termNodeId)
    cand.set(tid, [...base.get(tid)!, ...anc])
  }
  const up = (id: string): string[] => [...(nodes.get(id)!.parents ?? []), ...(cand.get(id) ?? [])]
  const ancMemo = new Map<string, Set<string>>()
  const ancestorsOf = (id: string): Set<string> => {
    const hit = ancMemo.get(id)
    if (hit) return hit
    const out = new Set<string>()
    ancMemo.set(id, out)
    for (const p of up(id)) {
      out.add(p)
      for (const a of ancestorsOf(p)) out.add(a)
    }
    return out
  }
  for (const [tid, ps] of cand) {
    const near = ps.filter((p) => !ps.some((q) => q !== p && ancestorsOf(q).has(p)))
    for (const p of near) edge(p, tid)
  }
  // every term in a module flows into it (a GO ancestor and its child both, each with its genes)
  for (const [tid, mid] of moduleOf) edge(tid, mid)
  for (const [id, s] of geneSets) nodes.get(id)!.genes = [...s]

  // ribbons: the genes each pair shares; a term's genes no ribbon brings (a GO child's hits its
  // ancestor wasn't annotated with) come from its own parent, so every gene arrives somewhere
  const links: MapLink[] = []
  const link = (p: string, c: string, genes: string[]): void => {
    links.push({
      id: `${p}\u0001${c}`,
      source: p,
      target: c,
      genes,
      src: [],
      tgt: []
    })
  }
  for (const n of nodes.values())
    for (const c of n.children) {
      const cs = geneSets.get(c)!
      const shared = n.genes.filter((g) => cs.has(g))
      if (shared.length) link(n.id, c, shared)
    }
  for (const [tid, own] of base) {
    const n = nodes.get(tid)!
    const arrived = new Set(links.filter((l) => l.target === tid).flatMap((l) => l.genes))
    const missing = n.genes.filter((g) => !arrived.has(g))
    const from = own.find((p) => !n.parents.includes(p)) ?? null
    if (missing.length && from) {
      edge(from, tid)
      link(from, tid, missing)
    }
  }

  // columns: a level at its level, then the terms — each after its parents, the terms nothing
  // nests in at the right of them, an enriched GO ancestor just before the nearest term inside it —
  // and the modules last, on the right
  const depth = input.levels.length
  const isTerm = (id: string): boolean => nodes.get(id)!.kind === 'term'
  const colMemo = new Map<string, number>()
  const colOf = (n: MapNode): number => {
    const hit = colMemo.get(n.id)
    if (hit !== undefined) return hit
    const c =
      n.kind === 'level'
        ? n.level!
        : Math.max(depth, ...n.parents.map((p) => colOf(nodes.get(p)!) + 1))
    colMemo.set(n.id, c)
    return c
  }
  let termLast = depth
  for (const n of nodes.values()) if (n.kind === 'term') termLast = Math.max(termLast, colOf(n))
  const rightMemo = new Map<string, number>()
  const rightOf = (n: MapNode): number => {
    const hit = rightMemo.get(n.id)
    if (hit !== undefined) return hit
    const kids = n.children.filter(isTerm)
    const c = kids.length
      ? Math.max(colOf(n), Math.min(...kids.map((k) => rightOf(nodes.get(k)!))) - 1)
      : termLast
    rightMemo.set(n.id, c)
    return c
  }
  for (const n of nodes.values())
    n.col = n.kind === 'term' ? rightOf(n) : n.kind === 'module' ? termLast + 1 : colOf(n)
  // drop a term column left empty
  const used = [...new Set([...nodes.values()].map((n) => n.col))].sort((a, b) => a - b)
  const at = new Map(used.map((c, i) => [c, i]))
  for (const n of nodes.values()) n.col = at.get(n.col)!
  const columns = used.length

  const g: MapGraph = { nodes, links, columns }
  seedOrder(g, input)
  optimiseOrder(g)
  return g
}
