/**
 * UniProt REST: the live release id, and one chunk of accessions fetched for the user's fields
 * plus the cross-reference fields that feed the other sources (KEGG gene id, taxon, eggNOG group,
 * gene symbol).
 */
import { fetchT } from './annotateShared'

/** The current UniProt release (e.g. "2026_04"), from the header UniProt stamps on every search
 *  response; '' when it can't be reached. */
export async function uniprotRelease(): Promise<string> {
  try {
    const res = await fetchT(
      'https://rest.uniprot.org/uniprotkb/search?query=accession:P04637&fields=accession&format=tsv&size=1'
    )
    return res.ok ? (res.headers.get('x-uniprot-release') ?? '') : ''
  } catch {
    return ''
  }
}

/** Trim UniProt's verbose formatting to a clean cell value. */
function cleanValue(col: string, raw: string): string {
  const v = raw.trim()
  if (!v) return v
  if (col === 'proteinName') return v.replace(/\s*[([].*$/, '').trim()
  if (col === 'geneName') return v.split(/\s+/)[0].trim()
  // Several ordered locus names (b0014 JW0013; …): the first, as for the gene name.
  if (col === 'locus') return v.split(/[\s;]+/)[0].trim()
  if (col.startsWith('GO')) return v.replace(/\s*\[GO:\d+\]/g, '').trim()
  if (col === 'stringId') return v.split(';')[0].trim()
  return v
}

/** UniProt fields fetched to FEED another source rather than to be shown. They are requested after
 *  the user's own picks, so the TSV column order stays `accession, …outCols, …extras`. */
export type ExtraKey = 'kegg' | 'organism' | 'eggnog' | 'symbol'
export const EXTRA_UNI: Record<ExtraKey, string> = {
  kegg: 'xref_kegg', // "hsa:7157" — the KEGG gene id, for pathway lookup
  organism: 'organism_id', // NCBI taxon, for STRING and for picking the MSigDB species
  eggnog: 'xref_eggnog', // "COG5405;" — the orthologous group, for COG
  symbol: 'gene_names' // only when the user didn't already pick gene names (MSigDB keys on symbols)
}
/** accession → raw value, per extra field. */
type ExtraValues = Record<ExtraKey, Record<string, string>>
export const emptyExtras = (): ExtraValues => ({ kegg: {}, organism: {}, eggnog: {}, symbol: {} })

/** Fetch a batch of accessions from UniProt for the given native fields, into `byId` (cleaned
 *  output columns) and `extra` (the raw feed-in fields above). Records the response's UniProt
 *  release into `meta`. */
export async function fetchUniprotChunk(
  accessions: string[],
  uniFields: string[],
  outCols: string[],
  extras: ExtraKey[],
  byId: Record<string, Record<string, string>>,
  extra: ExtraValues,
  meta: { release: string }
): Promise<void> {
  const query = accessions.map((a) => `accession:${a}`).join(' OR ')
  const fields = ['accession', ...uniFields, ...extras.map((k) => EXTRA_UNI[k])].join(',')
  const url =
    `https://rest.uniprot.org/uniprotkb/search?query=${encodeURIComponent(query)}` +
    `&fields=${fields}&format=tsv&size=500`
  const res = await fetchT(url)
  if (!res.ok) throw new Error(`UniProt HTTP ${res.status}`)
  meta.release = res.headers.get('x-uniprot-release') ?? meta.release
  const lines = (await res.text()).replace(/\r/g, '').split('\n').filter(Boolean)
  // When the user already picked gene names, take the symbols from their column rather than asking
  // UniProt for the same field twice — but from the RAW cell, which still carries the synonyms.
  const pickedSymbols = uniFields.indexOf(EXTRA_UNI.symbol)
  for (let r = 1; r < lines.length; r++) {
    const vals = lines[r].split('\t')
    const acc = vals[0]?.trim()
    if (!acc) continue
    const rec: Record<string, string> = byId[acc] ?? (byId[acc] = {})
    for (let c = 0; c < outCols.length; c++)
      rec[outCols[c]] = cleanValue(outCols[c], vals[c + 1] ?? '')
    for (let e = 0; e < extras.length; e++) {
      const v = (vals[outCols.length + 1 + e] ?? '').trim()
      if (v) extra[extras[e]][acc] = v
    }
    if (pickedSymbols >= 0) {
      const v = (vals[pickedSymbols + 1] ?? '').trim()
      if (v) extra.symbol[acc] = v
    }
  }
}
