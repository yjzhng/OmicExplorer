/**
 * Where each annotation source's values came from: the source's release, where it publishes one,
 * and the day they were fetched. Stamped per accession in the cache (UniEntry.src), summed up over
 * a fetch's accessions (provenanceOf), and saved with the project's annotations, so a methods
 * section can cite the releases a project was annotated from.
 *
 *   uniprot   the UniProt release (X-UniProt-Release): protein and gene names, GO, STRING ids, and
 *             the cross-references KEGG, COG/KOG and Reactome are looked up by
 *   kegg      KEGG's release (rest.kegg.jp/info/kegg)
 *   reactome  Reactome's database version (ContentService data/database/version)
 *   msigdb    the MSigDB release of the species' hallmark collection ("2026.1.Hs")
 *   cog, kog  NCBI's tables, which carry no release number: named by the files read
 */
import { fetchT } from './annotateShared'

export type AnnotSource = 'uniprot' | 'kegg' | 'cog' | 'kog' | 'msigdb' | 'reactome'
/** One accession's record of one source: its release (when known) and the day it was fetched. */
export interface SourceStamp {
  version?: string
  /** YYYY-MM-DD */
  fetched: string
}
export type SourceStamps = Partial<Record<AnnotSource, SourceStamp>>
/** One source over a fetch's accessions: the releases their values came from, and the first and
 *  last day they were fetched. `unrecorded`: accessions cached before stamps were kept. */
export interface SourceProvenance {
  versions: string[]
  from?: string
  to?: string
  unrecorded?: number
}
export type AnnotProvenance = Partial<Record<AnnotSource, SourceProvenance>>

/** COG2020's group definitions, with COG2024's functional categories (annotateCog.ts). */
export const COG_RELEASE = 'COG2020 (categories COG2024)'
/** NCBI's KOG table, which has no release number. */
export const KOG_RELEASE = 'KOG (NCBI)'

/** Today, as a stamp's date. */
export const today = (): string => new Date().toISOString().slice(0, 10)

/** "Release 116.0+/12-03, Dec 25" → "116.0+/12-03". */
export function parseKeggRelease(text: string): string {
  return /Release\s+([^\s,]+)/.exec(text)?.[1] ?? ''
}
/** Reactome's version endpoint answers a bare number ("95"). */
export function parseReactomeRelease(text: string): string {
  return /^\s*(\d+)\s*$/.exec(text)?.[1] ?? ''
}

/** A release, looked up once per session; '' when the source can't say (offline, or a reply in
 *  another form): the fetch goes on, and its stamps carry the date alone. */
function release(
  url: string,
  parse: (t: string) => string
): { get: () => Promise<string>; reset: () => void } {
  let memo: Promise<string> | null = null
  return {
    get: () =>
      (memo ??= fetchT(url)
        .then((r) => (r.ok ? r.text() : ''))
        .then(parse)
        .catch(() => '')),
    reset: () => {
      memo = null
    }
  }
}
const kegg = release('https://rest.kegg.jp/info/kegg', parseKeggRelease)
const reactome = release(
  'https://reactome.org/ContentService/data/database/version',
  parseReactomeRelease
)
export const keggRelease = (): Promise<string> => kegg.get()
export const reactomeRelease = (): Promise<string> => reactome.get()
/** Forget the looked-up releases (see resetReferenceMemos). */
export function resetReleaseMemo(): void {
  kegg.reset()
  reactome.reset()
}

/** The sources' provenance over `entries` (the cache entries of a fetch's accessions; an accession
 *  with none — never found — is left out). */
export function provenanceOf(
  entries: { src?: SourceStamps }[],
  sources: AnnotSource[]
): AnnotProvenance {
  const out: AnnotProvenance = {}
  for (const s of sources) {
    const versions = new Set<string>()
    let from: string | undefined
    let to: string | undefined
    let unrecorded = 0
    for (const e of entries) {
      const st = e.src?.[s]
      if (!st) {
        unrecorded++
        continue
      }
      if (st.version) versions.add(st.version)
      if (!from || st.fetched < from) from = st.fetched
      if (!to || st.fetched > to) to = st.fetched
    }
    if (!from && !unrecorded) continue
    out[s] = {
      versions: [...versions].sort(),
      ...(from ? { from, to } : null),
      ...(unrecorded ? { unrecorded } : null)
    }
  }
  return out
}
