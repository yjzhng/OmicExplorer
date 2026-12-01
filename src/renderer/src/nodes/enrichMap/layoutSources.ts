/** The enrichment map across several term sets: a column per set, its enriched terms as nodes, and
 *  between neighbouring columns a ribbon for every pair of terms that share hit genes — so how far
 *  one set's terms cover another's reads straight off the ribbons (a term's genes no ribbon leaves
 *  with are the ones the next set's terms don't hold), and a column of the gene modules gathering
 *  the sets' terms, where asked. A set with no terms drawn leaves no column.
 *  Its order within columns and its geometry are the one-set map's. */
import {
  type MapGraph,
  type MapInput,
  type MapLink,
  type MapNode,
  moduleNodeId,
  termKey,
  termNodeId
} from './layout'
import { optimiseOrder, seedOrder } from './layoutOrder'

/** The column order that shows the most overlap: ribbons run between neighbours only, so of every
 *  order of the sets (at most 6! — tried in full) the one whose neighbouring columns share the most
 *  hit genes (each column's genes: those of all its terms). Ties keep the order given. */
export function bestColumnOrder<T>(
  sets: readonly T[],
  genesOf: (s: T) => ReadonlySet<string>
): T[] {
  const n = sets.length
  if (n < 3) return [...sets]
  const shared: number[][] = sets.map((a) =>
    sets.map((b) => {
      const [small, big] = genesOf(a).size <= genesOf(b).size ? [a, b] : [b, a]
      let k = 0
      for (const g of genesOf(small)) if (genesOf(big).has(g)) k++
      return k
    })
  )
  let best: number[] = sets.map((_, i) => i)
  let bestScore = -1
  const path: number[] = []
  const taken = new Array<boolean>(n).fill(false)
  const walk = (score: number): void => {
    if (path.length === n) {
      if (score > bestScore) {
        bestScore = score
        best = [...path]
      }
      return
    }
    for (let i = 0; i < n; i++) {
      if (taken[i]) continue
      taken[i] = true
      const prev = path[path.length - 1]
      path.push(i)
      walk(score + (prev === undefined ? 0 : shared[prev][i]))
      path.pop()
      taken[i] = false
    }
  }
  walk(0)
  return best.map((i) => sets[i])
}

const blank = (id: string, kind: MapNode['kind'], label: string): MapNode => ({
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
})

/** The modules column's heading. */
export const MODULES_TITLE = 'modules'

export function buildSourceColumns(
  input: MapInput,
  sets: readonly { source: string; name: string }[]
): MapGraph {
  // a column per set, of its terms; then the modules' column, where there are modules — each the
  // terms (of every set) carried by largely the same genes, as tall as their genes together
  const columns: { title: string; nodes: MapNode[] }[] = sets.map((s) => ({
    title: s.name,
    nodes: []
  }))
  const at = new Map(sets.map((s, i) => [s.source, columns[i]]))
  const modules = new Map<string, MapNode>()
  for (const t of input.terms) {
    const col = at.get(t.source ?? '')
    if (!col) continue
    const key = termKey(t)
    const n = blank(termNodeId(key), 'term', t.term)
    n.term = t
    n.top = t.category
    n.genes = [...new Set(t.genes)]
    col.nodes.push(n)
    const m = input.modules?.get(key)
    if (m === undefined) continue
    const mod = modules.get(m) ?? modules.set(m, blank(moduleNodeId(m), 'module', m)).get(m)!
    ;(mod.members ??= []).push(t)
  }
  for (const m of modules.values()) m.genes = [...new Set(m.members!.flatMap((t) => t.genes))]
  if (modules.size) columns.push({ title: MODULES_TITLE, nodes: [...modules.values()] })
  const genesOf = new Map(columns.map((c) => [c, new Set(c.nodes.flatMap((n) => n.genes))]))
  const cols = bestColumnOrder(
    columns.filter((c) => c.nodes.length),
    (c) => genesOf.get(c)!
  )
  const nodes = new Map<string, MapNode>()
  cols.forEach((c, i) =>
    c.nodes.forEach((n) => {
      n.col = i
      nodes.set(n.id, n)
    })
  )
  const links: MapLink[] = []
  for (let c = 0; c + 1 < cols.length; c++)
    for (const a of cols[c].nodes) {
      const own = new Set(a.genes)
      for (const b of cols[c + 1].nodes) {
        const shared = b.genes.filter((g) => own.has(g))
        if (!shared.length) continue
        a.children.push(b.id)
        b.parents.push(a.id)
        links.push({
          id: `${a.id}\u0001${b.id}`,
          source: a.id,
          target: b.id,
          genes: shared,
          src: [],
          tgt: []
        })
      }
    }
  const g: MapGraph = { nodes, links, columns: cols.length, titles: cols.map((c) => c.title) }
  seedOrder(g, input)
  optimiseOrder(g)
  return g
}
