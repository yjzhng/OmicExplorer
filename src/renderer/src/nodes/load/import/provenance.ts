/** The annotations' provenance as the Metadata step shows it: each source's release and the days
 *  its values were fetched (recorded by the main process, main/annotateVersions.ts). */
import type { AnnotationSet, SourceProvenance } from '../../../graph/config/load'

/** The sources in the order they're listed, each with the DB column that shows it was fetched
 *  (UniProt: any column at all) — the Metadata step's and the methods summary's. */
export const PROVENANCE_SOURCES: { key: string; label: string; col: string | null }[] = [
  { key: 'uniprot', label: 'UniProt', col: null },
  { key: 'kegg', label: 'KEGG', col: 'KEGG' },
  { key: 'reactome', label: 'Reactome', col: 'Reactome' },
  { key: 'msigdb', label: 'MSigDB', col: 'MSigDB' },
  { key: 'cog', label: 'COG', col: 'COG' },
  { key: 'kog', label: 'KOG', col: 'KOG' }
]

/** The provenance of the sources `fields` still carry: a source dropped from the pick leaves its
 *  record out with its columns. */
export function keptProvenance(
  p: Record<string, SourceProvenance> | undefined,
  fields: string[]
): Record<string, SourceProvenance> {
  const out: Record<string, SourceProvenance> = {}
  for (const s of PROVENANCE_SOURCES) {
    const rec = p?.[s.key]
    if (rec && (s.col == null ? fields.length > 0 : fields.includes(s.col))) out[s.key] = rec
  }
  return out
}

/** A source's name and releases: "KEGG 116.0+/12-03", "COG2020 (categories COG2024)" (a release
 *  that already names its source stands alone), or the name alone when none was recorded. */
function named(label: string, versions: string[]): string {
  if (!versions.length) return label
  const v = versions.join(', ')
  return v.startsWith(label) ? v : `${label} ${v}`
}

const span = (from: string, to: string): string => (from === to ? from : `${from} to ${to}`)

/** One line for the step ("UniProt 2026_04 · KEGG 116.0+/12-03 · fetched 2026-12-03") and a
 *  tooltip, a line per source; null when nothing was recorded. */
export function provenanceText(
  a: Pick<AnnotationSet, 'provenance' | 'fields'> | undefined
): { line: string; title: string } | null {
  if (!a) return null
  const p = keptProvenance(a.provenance, a.fields)
  const rows = PROVENANCE_SOURCES.filter((s) => p[s.key]).map((s) => ({ ...s, rec: p[s.key] }))
  if (!rows.length) return null
  const froms = rows.flatMap((r) => r.rec.from ?? [])
  const tos = rows.flatMap((r) => r.rec.to ?? [])
  const unrecorded = rows.some((r) => r.rec.unrecorded)
  const when = froms.length
    ? `fetched ${span(
        froms.reduce((x, y) => (y < x ? y : x)),
        tos.reduce((x, y) => (y > x ? y : x))
      )}`
    : ''
  const line = [
    ...rows.map((r) => named(r.label, r.rec.versions)),
    when,
    unrecorded ? 'partly unrecorded' : ''
  ]
    .filter(Boolean)
    .join(' · ')
  const title = [
    ...rows.map((r) => {
      const d = r.rec.from && r.rec.to ? `, fetched ${span(r.rec.from, r.rec.to)}` : ''
      const u = r.rec.unrecorded
        ? `; ${r.rec.unrecorded} protein${r.rec.unrecorded === 1 ? '' : 's'} cached before releases were recorded`
        : ''
      return `${named(r.label, r.rec.versions)}${d}${u}`
    }),
    ...(unrecorded ? ['Re-fetch to record every protein'] : [])
  ].join('\n')
  return { line, title }
}
