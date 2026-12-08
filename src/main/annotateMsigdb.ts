/**
 * MSigDB hallmark gene sets (human and mouse): the newest release per species, its hallmark GMT
 * (memoised per session), and each accession tagged with the sets its gene symbol belongs to.
 */
import { BULK_TIMEOUT, fetchT, MSIG_COL } from './annotateShared'

/** The hallmark collection ships for human and mouse only, keyed by gene SYMBOL. */
const MSIG_BASE = 'https://data.broadinstitute.org/gsea-msigdb/msigdb/release'
const MSIG_SPECIES: Record<number, { sp: 'Hs' | 'Mm'; file: 'h' | 'mh' }> = {
  9606: { sp: 'Hs', file: 'h' },
  10090: { sp: 'Mm', file: 'mh' }
}
/** Used when the release catalogue can't be reached; the catalogue is the normal path. */
const MSIG_FALLBACK: Record<'Hs' | 'Mm', string> = { Hs: '2025.1.Hs', Mm: '2025.1.Mm' }
let msigVersions: Record<'Hs' | 'Mm', string> | null = null
/** Newest release id per species, from MSigDB's own catalogue ("2026.1.Hs"). */
async function msigVersion(sp: 'Hs' | 'Mm'): Promise<string> {
  if (!msigVersions) {
    const out = { ...MSIG_FALLBACK }
    try {
      const res = await fetchT(`${MSIG_BASE}/msigdb_releases.json`)
      if (res.ok) {
        const cat = (await res.json()) as { releases?: { versionId?: string }[] }
        for (const k of ['Hs', 'Mm'] as const) {
          const ids = (cat.releases ?? [])
            .map((r) => r.versionId ?? '')
            .filter((v) => v.endsWith(`.${k}`))
            .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
          if (ids.length) out[k] = ids[ids.length - 1]
        }
      }
    } catch {
      /* best-effort — fall back to the pinned release */
    }
    msigVersions = out
  }
  return msigVersions[sp]
}

/** UPPERCASE gene symbol → hallmark set names, from the species' `*.all.*.symbols.gmt`
 *  (`setName \t url \t symbol \t symbol …`). Uppercased so mouse's Title-case symbols match. */
const msigCache: Partial<Record<'Hs' | 'Mm', Record<string, string[]>>> = {}
async function loadHallmark(sp: 'Hs' | 'Mm', file: 'h' | 'mh'): Promise<Record<string, string[]>> {
  const hit = msigCache[sp]
  if (hit) return hit
  const ver = await msigVersion(sp)
  const res = await fetchT(`${MSIG_BASE}/${ver}/${file}.all.v${ver}.symbols.gmt`, BULK_TIMEOUT)
  if (!res.ok) throw new Error(`MSigDB HTTP ${res.status}`)
  const bySymbol: Record<string, string[]> = {}
  for (const line of (await res.text()).split('\n')) {
    const cells = line.split('\t')
    const set = cells[0]?.trim()
    if (!set) continue
    for (let i = 2; i < cells.length; i++) {
      const sym = cells[i].trim().toUpperCase()
      if (sym) (bySymbol[sym] ??= []).push(set)
    }
  }
  msigCache[sp] = bySymbol
  return bySymbol
}
/** Forget the memoised MSigDB release ids and hallmark sets (see resetReferenceMemos). */
export function resetMsigMemo(): void {
  msigVersions = null
  for (const sp of Object.keys(msigCache) as ('Hs' | 'Mm')[]) delete msigCache[sp]
}

/** The MSigDB release an accession's hallmark sets come from, by its taxon ("2026.1.Hs");
 *  undefined for a species with no hallmark collection. */
export async function msigdbReleaseOf(taxon: string): Promise<string | undefined> {
  const species = MSIG_SPECIES[parseInt(taxon, 10)]
  return species ? msigVersion(species.sp) : undefined
}

/** Tag each accession with the hallmark sets its gene symbol belongs to. Set names are kept verbatim
 *  (`HALLMARK_APOPTOSIS`) — that's the identifier people match against MSigDB. `namesOf` is the raw
 *  UniProt gene-names cell, primary symbol first: every synonym is tried, because UniProt and MGI
 *  don't always agree on the primary (mouse p53 is `Tp53` in UniProt, `Trp53` in MSigDB).
 *  Accessions from a species with no hallmark collection are skipped. */
export async function addMsigdbSets(
  accs: string[],
  namesOf: (acc: string) => string,
  taxonOf: (acc: string) => string,
  byId: Record<string, Record<string, string>>
): Promise<void> {
  for (const acc of accs) {
    const species = MSIG_SPECIES[parseInt(taxonOf(acc), 10)]
    const symbols = namesOf(acc).trim().toUpperCase().split(/\s+/).filter(Boolean)
    if (!species || symbols.length === 0) continue
    const bySymbol = await loadHallmark(species.sp, species.file)
    const sets = symbols.map((sym) => bySymbol[sym]).find((hit) => hit?.length)
    if (sets) (byId[acc] ??= {})[MSIG_COL] = [...new Set(sets)].join('; ')
  }
}
