/**
 * The interactive import's annotation fetch (Metadata step): every distinct protein the kept rows
 * name is looked up on UniProt in the main process (window.api), the SELECTED fields merged into
 * any fetched before (so a re-slice never hits the network), and — with STRING picked — the
 * organism's interactome downloaded, so the network builds offline. Reports progress and the
 * outcome through `say`, and saves the merged annotations with the import.
 */
import { type FilterSpec, groupMembers } from '../../../engine'
import type { InteractiveImport } from '../../../graph/config/load'
import type { StatusKind } from '../../../ui/controls/StatusNote'
import { stringTaxon } from '../../kit/requirements'
import { colsForIds, sourceIds } from './annotationFields'
import { activeFiltersOf, rowPasses } from './keptRows'
import { keptProvenance } from './provenance'

export async function fetchAnnotations({
  selectedIds,
  refresh,
  idCol,
  allRows,
  filterCols,
  filters,
  annotations,
  save,
  say
}: {
  selectedIds: string[]
  /** re-query UniProt, ignoring its cache */
  refresh: boolean
  idCol: string
  allRows: Record<string, string>[]
  filterCols: string[]
  filters: Record<string, FilterSpec>
  /** the annotations fetched before, merged under this fetch's */
  annotations: InteractiveImport['annotations']
  save: (annotations: InteractiveImport['annotations']) => void
  say: (text: string | null, kind?: StatusKind) => void
}): Promise<void> {
  const wantsString = selectedIds.includes('string')
  say(wantsString ? '1/3 Fetching annotations & STRING ids (UniProt)…' : 'Fetching from UniProt…')
  try {
    const active = activeFiltersOf(filterCols, filters)
    // Every distinct protein the kept features name: each member of a `;`-group, unwrapped
    // from `sp|ACC|NAME`, isoforms folded into their entry (accession.ts). Annotation is
    // fetched and saved per protein; a group carries its members' union downstream.
    const accSet = new Set<string>()
    for (const r of allRows) {
      if (active.length && !rowPasses(r, active)) continue
      for (const acc of groupMembers((r[idCol] ?? '').trim())) accSet.add(acc)
    }
    if (accSet.size === 0) {
      say('No accessions found in the ID column.', 'warn')
      return
    }
    const base = refresh
      ? 'Re-querying UniProt (ignoring cache)…'
      : wantsString
        ? '1/3 Fetching annotations & STRING ids (UniProt)…'
        : 'Fetching from UniProt…'
    const offAnn = window.api.onAnnotProgress((p) => {
      // A `stage` means the UniProt pass is done and a downstream source is resolving — those
      // steps have no per-accession count, so show what they're doing instead of a stale 0/0.
      if (p.stage) say(p.stage)
      else say(p.total > 0 ? `${base} ${p.done}/${p.total}` : base)
    })
    let res: Awaited<ReturnType<typeof window.api.fetchUniprot>>
    try {
      res = await window.api.fetchUniprot([...accSet], sourceIds(selectedIds), { refresh })
    } finally {
      offAnn()
    }
    // Merge onto any previously-fetched columns so this fetch only adds/refreshes the selected
    // ones instead of wiping the rest of the cache.
    const prev = annotations?.byId ?? {}
    const byId: Record<string, Record<string, string>> = {}
    for (const acc of accSet) {
      const rec = res.byId[acc]
      if (prev[acc] || rec) byId[acc] = { ...(prev[acc] ?? {}), ...(rec ?? {}) }
    }
    // Keep any species / KEGG-org / categories already learned from a prior fetch if this one
    // didn't resolve them (a fully-cached fetch returns no new categories).
    const taxon = res.taxon && res.taxon > 0 ? res.taxon : annotations?.taxon
    const keggOrg = res.keggOrg || annotations?.keggOrg
    const keggCategories =
      res.keggCategories && Object.keys(res.keggCategories).length
        ? { ...annotations?.keggCategories, ...res.keggCategories }
        : annotations?.keggCategories
    // A source fetched now replaces its earlier record; one not asked for this time keeps it, while
    // its columns are kept.
    const fields = colsForIds(selectedIds)
    const provenance = keptProvenance({ ...annotations?.provenance, ...res.provenance }, fields)
    save({
      source: 'uniprot',
      fields,
      byId,
      taxon,
      keggOrg,
      keggCategories,
      ...(Object.keys(provenance).length ? { provenance } : null)
    })
    const n = Object.keys(byId).length
    const sp = taxon ? ` • species taxon ${taxon}` : ''
    const catN = keggCategories ? Object.keys(keggCategories).length : 0
    const cat = catN ? ` • ${catN} KEGG pathway categories` : ''
    // A low match rate almost always means the ID column holds something other than UniProt
    // accessions (gene symbols, say) — say so rather than report "1 of 2376" as a success.
    const lowMatch = n < accSet.size * 0.5
    const pct = (n / accSet.size) * 100
    const idWarn = lowMatch
      ? `ID column likely not UniProt IDs: ${n} of ${accSet.size} match only (${pct > 0 && pct < 1 ? '<1' : Math.round(pct)}%). `
      : ''
    // When STRING is selected, download the organism's interactome so the network builds offline
    // — STRING's organism, from its ids, which can differ from UniProt's taxon (stringTaxon)
    const stringOrg = stringTaxon(byId) || taxon
    if (wantsString && stringOrg) {
      say(`2/3 Resolving species — STRING taxon ${stringOrg}…`)
      const stageLabel: Record<string, string> = {
        links: 'interactome',
        info: 'gene names',
        aliases: 'gene-name map'
      }
      const off = window.api.onStringProgress((p) => {
        const pct = p.total > 0 ? ` ${Math.round((p.loaded / p.total) * 100)}%` : ''
        say(`3/3 STRING data — ${stageLabel[p.stage] ?? p.stage} for taxon ${stringOrg}…${pct}`)
      })
      try {
        const r = await window.api.ensureStringOrg(stringOrg)
        say(
          r.error
            ? `${idWarn}Annotated ${n} proteins${sp}${cat}. STRING download failed: ${r.error}`
            : `${idWarn}Annotated ${n} proteins${sp}${cat}. STRING v${r.version} ${r.cached ? 'ready (cached)' : 'downloaded'}.`,
          r.error || lowMatch ? 'warn' : 'ok'
        )
      } finally {
        off()
      }
    } else {
      say(
        res.error
          ? `${idWarn}Partial: ${n}/${accSet.size} proteins annotated (${res.error})${sp}${cat}`
          : lowMatch
            ? `${idWarn.trim()}${sp}${cat}`
            : `Annotated ${n} of ${accSet.size} proteins.${sp}${cat}`,
        res.error || lowMatch ? 'warn' : 'ok'
      )
    }
  } catch (e) {
    say(e instanceof Error ? e.message : 'Fetch failed.', 'error')
  }
}
