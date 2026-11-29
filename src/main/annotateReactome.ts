/**
 * Reactome: the pathway hierarchy rolled up to level-3 terms with their level-2 group and top-level
 * category (memoised per session), and each accession's pathways from the UniProt2Reactome map.
 */
import {
  BULK_TIMEOUT,
  fetchT,
  REACTOME_CAT_COL,
  REACTOME_COL,
  REACTOME_GRP_COL
} from './annotateShared'

/** Reactome's accession→pathway table, all species in one file: `accession \t stId \t url \t name
 *  \t evidence \t species`. It's ~40 MB of text (a few MB gzipped on the wire) and there is no
 *  batch lookup endpoint, so one pass over it beats thousands of per-accession requests. Scanned
 *  line by line and discarded — only the requested accessions are kept. */
const REACTOME_URL = 'https://reactome.org/download/current/UniProt2Reactome.txt'
/** Reactome's pathway hierarchy (`parent stId \t child stId`, every species) and its pathway list
 *  (`stId \t name \t species`) — together, every pathway's paths from the top level down. */
const REACTOME_REL_URL = 'https://reactome.org/download/current/ReactomePathwaysRelation.txt'
const REACTOME_NAMES_URL = 'https://reactome.org/download/current/ReactomePathways.txt'
/** One pathway's level 3 / 2 / 1 names along one path from the top (the pathway itself standing in
 *  for a level it doesn't reach). */
interface ReactomeLevels {
  term: string
  grp: string
  cat: string
}
let reactomeLevelCache: Map<string, ReactomeLevels[]> | null = null
/** stId → its levels along every path from the top (a pathway can sit under two parents).
 *  Best-effort: a failure leaves the pathways unannotated rather than mislabelled. */
async function loadReactomeLevels(): Promise<Map<string, ReactomeLevels[]>> {
  if (reactomeLevelCache) return reactomeLevelCache
  const levels = new Map<string, ReactomeLevels[]>()
  try {
    const [relRes, namesRes] = await Promise.all([
      fetchT(REACTOME_REL_URL, BULK_TIMEOUT),
      fetchT(REACTOME_NAMES_URL, BULK_TIMEOUT)
    ])
    if (relRes.ok && namesRes.ok) {
      const parents = new Map<string, string[]>()
      for (const line of (await relRes.text()).split('\n')) {
        const [p, c] = line.split('\t').map((t) => t?.trim())
        if (p && c) (parents.get(c) ?? parents.set(c, []).get(c)!).push(p)
      }
      const name = new Map<string, string>()
      for (const line of (await namesRes.text()).split('\n')) {
        const [id, nm] = line.split('\t')
        if (id && nm) name.set(id.trim(), nm.trim())
      }
      // Every path from a top-level pathway down to `id`, memoised (the hierarchy is a DAG).
      const pathMemo = new Map<string, string[][]>()
      const pathsTo = (id: string, seen: Set<string>): string[][] => {
        const hit = pathMemo.get(id)
        if (hit) return hit
        const ps = (parents.get(id) ?? []).filter((p) => !seen.has(p))
        const next = new Set(seen).add(id)
        const paths = ps.length
          ? ps.flatMap((p) => pathsTo(p, next).map((path) => [...path, id]))
          : [[id]]
        pathMemo.set(id, paths)
        return paths
      }
      for (const id of name.keys()) {
        const seen = new Set<string>()
        const out: ReactomeLevels[] = []
        for (const path of pathsTo(id, new Set())) {
          const at = (i: number): string => name.get(path[Math.min(i, path.length - 1)]) ?? ''
          const lv = { term: at(2), grp: at(1), cat: at(0) }
          const key = `${lv.term}\t${lv.grp}\t${lv.cat}`
          if (lv.term && !seen.has(key)) {
            seen.add(key)
            out.push(lv)
          }
        }
        levels.set(id, out)
      }
    }
  } catch {
    /* best-effort */
  }
  reactomeLevelCache = levels
  return levels
}
/** Forget the memoised Reactome hierarchy (see resetReferenceMemos). */
export function resetReactomeMemo(): void {
  reactomeLevelCache = null
}

export async function addReactomePathways(
  accs: string[],
  byId: Record<string, Record<string, string>>
): Promise<void> {
  if (accs.length === 0) return
  const need = new Set(accs)
  const [res, levels] = await Promise.all([
    fetchT(REACTOME_URL, BULK_TIMEOUT),
    loadReactomeLevels()
  ])
  if (!res.ok) throw new Error(`Reactome HTTP ${res.status}`)
  const text = await res.text()
  // accession → the stIds of its (lowest-level) pathways
  const hits: Record<string, Set<string>> = {}
  for (let pos = 0; pos < text.length;) {
    let end = text.indexOf('\n', pos)
    if (end < 0) end = text.length
    const tab = text.indexOf('\t', pos)
    // Check the accession before slicing the rest of the line — most lines are other species.
    if (tab > pos && tab < end && need.has(text.slice(pos, tab))) {
      const cells = text.slice(pos, end).split('\t')
      const id = cells[1]?.trim()
      if (id) (hits[cells[0]] ??= new Set()).add(id)
    }
    pos = end + 1
  }
  for (const [acc, ids] of Object.entries(hits)) {
    // Roll each pathway up to its level-3 term; a term reached along two paths keeps both parents.
    const terms = new Map<string, { grp: Set<string>; cat: Set<string> }>()
    for (const id of ids)
      for (const lv of levels.get(id) ?? []) {
        const t =
          terms.get(lv.term) ?? terms.set(lv.term, { grp: new Set(), cat: new Set() }).get(lv.term)!
        t.grp.add(lv.grp)
        t.cat.add(lv.cat)
      }
    if (terms.size === 0) continue
    const rec = (byId[acc] ??= {})
    rec[REACTOME_COL] = [...terms.keys()].join('; ')
    rec[REACTOME_GRP_COL] = [...terms.values()].map((t) => [...t.grp].join(' / ')).join('; ')
    rec[REACTOME_CAT_COL] = [...terms.values()].map((t) => [...t.cat].join(' / ')).join('; ')
  }
}
