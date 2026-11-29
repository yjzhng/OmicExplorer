/**
 * COG / KOG orthologous groups: NCBI's group definitions and functional categories (memoised per
 * session), and each accession's eggNOG cross-reference resolved to group names, categories and
 * functional areas.
 */
import { BULK_TIMEOUT, fetchT, OG_COLS } from './annotateShared'

/** NCBI's orthologous-group reference tables, all Windows-1252 rather than UTF-8 (Greek letters
 *  appear in group names) and all small, static and organism-independent, so they're fetched once
 *  per session:
 *
 *    cog-24.fun.tab   the functional-category alphabet, grouped: a `n \t AREA NAME` line heads
 *                     each functional area, then `letter \t n \t colour \t description` per
 *                     category in it (COG2024's; same letters and descriptions as COG2020's
 *                     fun-20.tab, which lacks the areas)
 *    cog-20.def.tab   `COGid \t letters \t name \t gene \t pathway \t PubMed \t PDB`
 *    KOG/kog          `[letters] KOGid name`, then one indented member line per organism
 *
 *  KOG is the eukaryotic half of the same scheme and uses the very same category letters (a strict
 *  subset of COG2020's), so both tables fold into one id → name/category map. Without it every
 *  eukaryotic protein would come back bare: UniProt hands out `KOG…` there, never `COG…`. */
const COG_DEF_URL = 'https://ftp.ncbi.nlm.nih.gov/pub/COG/COG2020/data/cog-20.def.tab'
const COG_FUN_URL = 'https://ftp.ncbi.nlm.nih.gov/pub/COG/COG2024/data/cog-24.fun.tab'
const KOG_DEF_URL = 'https://ftp.ncbi.nlm.nih.gov/pub/COG/KOG/kog'
/** A COG or KOG id as UniProt's eggNOG cross-reference spells it. eggNOG's own `ENOG…` groups have
 *  no NCBI definition and are skipped. */
const COG_ID = /^[CK]OG\d{4,5}$/
const latin1 = (buf: ArrayBuffer): string => new TextDecoder('windows-1252').decode(buf)

interface CogDefs {
  /** COG/KOG id → group name */
  name: Record<string, string>
  /** COG/KOG id → its functional category description(s), '; '-joined */
  cats: Record<string, string>
  /** category description → the functional area it sits under */
  area: Record<string, string>
}
let cogCache: CogDefs | null = null
/** Load (and memoise) the COG + KOG defs. Throws on a network/HTTP failure so nothing is marked
 *  cached from a half-resolved run — only a successful load is memoised. */
async function loadCogDefs(): Promise<CogDefs> {
  if (cogCache) return cogCache
  const funRes = await fetchT(COG_FUN_URL, BULK_TIMEOUT)
  if (!funRes.ok) throw new Error(`COG HTTP ${funRes.status}`)
  const letter: Record<string, string> = {}
  const areaOf: Record<string, string> = {}
  const areaName: Record<string, string> = {}
  for (const line of latin1(await funRes.arrayBuffer()).split('\n')) {
    const cols = line.split('\t').map((c) => c.trim())
    if (!cols[0]) continue
    // An area heading: `n \t NAME` (upper case in the file; sentence case reads better in a menu).
    if (/^\d+$/.test(cols[0])) {
      if (cols[1]) areaName[cols[0]] = cols[1].charAt(0) + cols[1].slice(1).toLowerCase()
      continue
    }
    // A category: `letter \t n \t colour \t description` — the description is the last column
    // (one line, X, has no colour).
    const desc = cols[cols.length - 1]
    if (cols.length < 3 || !desc) continue
    letter[cols[0]] = desc
    areaOf[desc] = cols[1]
  }
  const area: Record<string, string> = {}
  for (const desc in areaOf) if (areaName[areaOf[desc]]) area[desc] = areaName[areaOf[desc]]
  const defs: CogDefs = { name: {}, cats: {}, area }
  // A group can sit in several categories ("EH"); keep every one we can name.
  const add = (id: string, letters: string, nm: string): void => {
    if (nm) defs.name[id] = nm
    const ds = [...new Set([...letters].map((c) => letter[c]).filter(Boolean))]
    if (ds.length) defs.cats[id] = ds.join('; ')
  }
  const defRes = await fetchT(COG_DEF_URL, BULK_TIMEOUT)
  if (!defRes.ok) throw new Error(`COG HTTP ${defRes.status}`)
  for (const line of latin1(await defRes.arrayBuffer()).split('\n')) {
    const [id, fun, nm] = line.split('\t')
    if (id?.startsWith('COG')) add(id, (fun ?? '').trim(), (nm ?? '').trim())
  }
  const kogRes = await fetchT(KOG_DEF_URL, BULK_TIMEOUT)
  if (!kogRes.ok) throw new Error(`KOG HTTP ${kogRes.status}`)
  for (const line of latin1(await kogRes.arrayBuffer()).split('\n')) {
    // Group headers only — member lines are indented, so an unanchored match would be wrong.
    const m = line.match(/^\[(\w+)\]\s+(KOG\d+)\s+(.*?)\s*$/)
    if (m) add(m[2], m[1], m[3])
  }
  cogCache = defs
  return defs
}
/** Forget the memoised COG + KOG defs (see resetReferenceMemos). */
export function resetCogMemo(): void {
  cogCache = null
}

/** Turn each accession's eggNOG cross-reference into orthologous-group names + functional
 *  categories — COGs into the COG_* columns, KOGs into the KOG_* ones. Proteins whose only group is
 *  an eggNOG-native `ENOG…` get neither. */
export async function addCogGroups(
  eggnogByAcc: Record<string, string>,
  byId: Record<string, Record<string, string>>,
  kinds: ('COG' | 'KOG')[]
): Promise<void> {
  const idsOf = (acc: string): string[] => [
    ...new Set(
      eggnogByAcc[acc]
        .split(/[;,]/)
        .map((t) => t.trim())
        .filter((t) => COG_ID.test(t) && kinds.some((k) => t.startsWith(k)))
    )
  ]
  const accs = Object.keys(eggnogByAcc)
  // Don't pull the defs for a dataset that has no resolvable group at all.
  if (!accs.some((a) => idsOf(a).length > 0)) return
  const defs = await loadCogDefs()
  for (const acc of accs) {
    const all = idsOf(acc)
    if (all.length === 0) continue
    const rec = (byId[acc] ??= {})
    // Both kinds asked for (the import's single COG/KOG pick): a protein with a KOG — a eukaryote,
    // human included — takes its KOG only; the rest their COG.
    const use =
      kinds.length > 1 && all.some((i) => i.startsWith('KOG')) ? (['KOG'] as const) : kinds
    for (const kind of use) {
      const ids = all.filter((i) => i.startsWith(kind))
      if (ids.length === 0) continue
      const cols = OG_COLS[kind]
      // Names, not ids — falling back to the id only for a group NCBI doesn't name, where it's
      // the only thing left to show. Two ids can share a name, so dedupe after resolving.
      rec[cols.group] = [...new Set(ids.map((i) => defs.name[i] || i))].join('; ')
      const cats = [
        ...new Set(ids.flatMap((i) => (defs.cats[i] ?? '').split('; ').filter(Boolean)))
      ]
      if (cats.length) {
        rec[cols.cat] = cats.join('; ')
        // Aligned with the categories, one area each, so a reader can pair them up.
        rec[cols.area] = cats.map((c) => defs.area[c] ?? '').join('; ')
      }
    }
  }
}
