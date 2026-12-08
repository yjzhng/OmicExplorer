/**
 * KEGG: each accession's pathways (gene → pathway links, named from the organism's pathway list),
 * with their pathway category and group from the br08901 BRITE hierarchy, and the organism-level
 * pathway → category map used to group enrichment terms.
 */
import { fetchT, KEGG_CAT_COL, KEGG_COL, KEGG_GRP_COL } from './annotateShared'

/** map number (5 digits) → its pathway category and pathway group, parsed from the br08901 BRITE
 *  hierarchy. Organism-independent (keyed by the shared map number), so it's fetched + memoised once. */
export interface BriteLevels {
  cat: string
  grp: string
}

/** br08901's htext → map number → its levels. A = pathway category, B = pathway group, C =
 *  "<mapNumber>  <pathway name>"; A/B lines may be "A<b>Metabolism</b>" or "A09100 Metabolism" —
 *  markup and any code stripped. */
export function parseBrite(text: string): Record<string, BriteLevels> {
  const out: Record<string, BriteLevels> = {}
  let cat = ''
  let grp = ''
  const label = (line: string): string =>
    line
      .slice(1)
      .replace(/<[^>]+>/g, '')
      .trim()
      .replace(/^\d+\s+/, '')
      .trim()
  for (const line of text.split('\n')) {
    if (!line) continue
    if (line[0] === 'A') {
      cat = label(line)
      grp = ''
    } else if (line[0] === 'B') grp = label(line)
    else if (line[0] === 'C') {
      const m = line
        .slice(1)
        .trim()
        .match(/^(\d{5})\s+(.*)$/)
      if (m && cat) out[m[1]] = { cat, grp }
    }
  }
  return out
}

let briteCache: Record<string, BriteLevels> | null = null
async function loadBrite(): Promise<Record<string, BriteLevels>> {
  if (briteCache) return briteCache
  let out: Record<string, BriteLevels> = {}
  try {
    const res = await fetchT('https://rest.kegg.jp/get/br:br08901')
    if (res.ok) out = parseBrite(await res.text())
  } catch {
    /* best-effort — no levels just means ungrouped pathways */
  }
  briteCache = out
  return out
}
/** Forget the memoised BRITE levels (see resetReferenceMemos). */
export function resetBriteMemo(): void {
  briteCache = null
}

/** Clean one KEGG pathway name ("… - Homo sapiens (human)") to the bare name, alone: from its last
 *  hyphen — wrong where the organism's name holds one ("E. coli K-12"); keggPathwayNames, which
 *  sees the whole list, does better. */
const cleanPathwayName = (name: string): string => name.replace(/\s*-\s*[^-]+$/, '').trim()

/** KEGG's `list/pathway/<org>` reply → each pathway id's bare name. Every name there ends in the
 *  organism's (" - Escherichia coli K-12 MG1655", " - Homo sapiens (human)"), so the suffix they
 *  all share, from its " - ", is cut — not from the last hyphen, which an organism's name can hold
 *  ("K-12"), nor the first, which a pathway's can ("… - chondroitin sulfate / dermatan sulfate").
 *  A one-pathway list has nothing to compare: it falls back to cleanPathwayName. Both
 *  addKeggPathways and buildKeggCategories name pathways through this, so their keys line up. */
export function keggPathwayNames(text: string): Map<string, string> {
  const rows: [string, string][] = []
  for (const line of text.split('\n')) {
    const [p, name] = line.split('\t')
    if (p?.trim() && name?.trim()) rows.push([p.trim(), name.trim()])
  }
  let common = rows.length > 1 ? rows[0][1] : ''
  for (const [, name] of rows) while (common && !name.endsWith(common)) common = common.slice(1)
  const at = common.indexOf(' - ')
  const suffix = at >= 0 ? common.slice(at) : ''
  return new Map(
    rows.map(([p, name]) => [
      p,
      suffix && name.length > suffix.length && name.endsWith(suffix)
        ? name.slice(0, -suffix.length).trim()
        : cleanPathwayName(name)
    ])
  )
}

/** KEGG pathway names for each accession's KEGG gene id: link genes→pathways, then name them —
 *  each with its pathway category and group from BRITE, in aligned columns. */
export async function addKeggPathways(
  keggByAcc: Record<string, string>,
  byId: Record<string, Record<string, string>>,
  onProgress?: (done: number, total: number) => void
): Promise<void> {
  // UniProt's KEGG cross-reference is a ';'-terminated list ("hsa:7157;"), possibly of several
  // gene ids — split it, so each id matches the bare ids KEGG's own replies use.
  const genesOf = (raw: string): string[] =>
    raw
      .split(';')
      .map((g) => g.trim())
      .filter(Boolean)
  const genes = [...new Set(Object.values(keggByAcc).flatMap(genesOf))]
  if (genes.length === 0) return
  const norm = (p: string): string => p.replace(/^path:/, '').trim()
  const pathByGene: Record<string, string[]> = {}
  // One request per 100 genes — a few in flight at once (KEGG serves them one by one, and a large
  // dataset needs dozens), each reported, and a failed chunk skipped rather than sinking the rest.
  const chunks: string[][] = []
  for (let i = 0; i < genes.length; i += 100) chunks.push(genes.slice(i, i + 100))
  let done = 0
  onProgress?.(0, chunks.length)
  const linkChunk = async (chunk: string[]): Promise<void> => {
    try {
      const res = await fetchT(`https://rest.kegg.jp/link/pathway/${chunk.join('+')}`)
      if (!res.ok) return
      for (const line of (await res.text()).split('\n')) {
        const [g, p] = line.split('\t')
        if (g && p) (pathByGene[g.trim()] ??= []).push(norm(p))
      }
    } catch {
      /* this chunk's genes go without pathways */
    } finally {
      onProgress?.(++done, chunks.length)
    }
  }
  const KEGG_PARALLEL = 3
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(KEGG_PARALLEL, chunks.length) }, async () => {
      while (next < chunks.length) await linkChunk(chunks[next++])
    })
  )
  const orgs = [...new Set(genes.map((g) => g.split(':')[0]))]
  const nameByPath: Record<string, string> = {}
  for (const org of orgs) {
    try {
      const res = await fetchT(`https://rest.kegg.jp/list/pathway/${org}`)
      if (!res.ok) continue
      for (const [p, name] of keggPathwayNames(await res.text())) nameByPath[norm(p)] = name
    } catch {
      /* best-effort — unnamed pathways fall back to their id */
    }
  }
  const brite = await loadBrite()
  for (const [acc, raw] of Object.entries(keggByAcc)) {
    // One entry per distinct pathway name, its levels from the map number the pathway id carries.
    const seen = new Map<string, BriteLevels | undefined>()
    for (const p of genesOf(raw).flatMap((g) => pathByGene[g] ?? [])) {
      const name = nameByPath[p] ?? p
      if (!name || seen.has(name)) continue
      const mapNum = p.match(/(\d{5})/)?.[1]
      seen.set(name, mapNum ? brite[mapNum] : undefined)
    }
    if (seen.size === 0) continue
    const rec = (byId[acc] ??= {})
    const levels = [...seen.values()]
    rec[KEGG_COL] = [...seen.keys()].join('; ')
    if (levels.some(Boolean)) {
      rec[KEGG_CAT_COL] = levels.map((l) => l?.cat ?? '').join('; ')
      rec[KEGG_GRP_COL] = levels.map((l) => l?.grp ?? '').join('; ')
    }
  }
}

/** Pathway name → top-level KEGG category for the given organism codes. Built at the ORGANISM level
 *  (list/pathway + BRITE), so it works even when every accession was already cached and no per-gene
 *  KEGG fetch ran. Best-effort — network failures just yield fewer categories. */
export async function buildKeggCategories(orgs: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {}
  if (orgs.length === 0) return out
  const norm = (p: string): string => p.replace(/^path:/, '').trim()
  const brite = await loadBrite()
  if (Object.keys(brite).length === 0) return out
  for (const org of orgs) {
    try {
      const res = await fetchT(`https://rest.kegg.jp/list/pathway/${org}`)
      if (!res.ok) continue
      for (const [p, name] of keggPathwayNames(await res.text())) {
        const mapNum = norm(p).match(/(\d{5})/)?.[1]
        const cat = mapNum ? brite[mapNum]?.cat : undefined
        if (cat) out[name] = cat
      }
    } catch {
      /* best-effort per org */
    }
  }
  return out
}
