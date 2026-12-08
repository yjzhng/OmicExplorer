/**
 * External annotation fetching (renderer → main IPC). Runs in the main process so it isn't
 * subject to the renderer's CSP. UniProt REST supplies protein/gene/GO/STRING-id/organism by
 * accession and the cross-references the other sources key off:
 *
 *   KEGG      xref_kegg    → KEGG REST (gene → pathway names, BRITE top-level categories)
 *   COG       xref_eggnog  → NCBI COG2020 + KOG defs (group name + functional category)
 *   Reactome  accession    → UniProt2Reactome (the accession's own species), rolled up to level 3
 *   MSigDB    gene symbol  → the hallmark GMT for the protein's species (human / mouse only)
 *
 * Results are cached app-wide (see cache.ts) keyed by accession + UniProt release, so the same
 * proteins are never re-fetched across projects. Only accessions not already covered for the
 * requested fields — or whose cached release is older than the live one — hit the network.
 */
import { ipcMain } from 'electron'
import { cacheRoot, readJson, writeJson } from './cache'
import { isEssentialAccession } from './degEssential'
import { join } from 'path'
import {
  ESSENTIAL_COL,
  KEGG_CAT_COL,
  KEGG_COL,
  KEGG_GRP_COL,
  KEGGORG_COL,
  MSIG_COL,
  OG_COLS,
  REACTOME_CAT_COL,
  REACTOME_COL,
  REACTOME_GRP_COL,
  TAXON_COL
} from './annotateShared'
import { addKeggPathways, buildKeggCategories, resetBriteMemo } from './annotateKegg'
import { addReactomePathways, resetReactomeMemo } from './annotateReactome'
import { addCogGroups, resetCogMemo } from './annotateCog'
import { addMsigdbSets, msigdbReleaseOf, resetMsigMemo } from './annotateMsigdb'
import { emptyExtras, EXTRA_UNI, type ExtraKey, fetchUniprotChunk } from './annotateUniprot'
import {
  type AnnotProvenance,
  type AnnotSource,
  COG_RELEASE,
  keggRelease,
  KOG_RELEASE,
  provenanceOf,
  reactomeRelease,
  resetReleaseMemo,
  type SourceStamps,
  today
} from './annotateVersions'

/** Requested field id → the UniProtKB REST return field to query and the DB column it fills. */
const UNIPROT_FIELD: Record<string, { uni: string; col: string }> = {
  protein_name: { uni: 'protein_name', col: 'proteinName' },
  gene_names: { uni: 'gene_names', col: 'geneName' },
  // UniProt's ordered locus name — the systematic gene name (Rv0001, b0014, YAL001C); none for
  // most human proteins. Filled into the DB's `locus`, the label where a protein has no gene name.
  locus: { uni: 'gene_oln', col: 'locus' },
  // GO by aspect: biological process / molecular function / cellular component.
  go_bp: { uni: 'go_p', col: 'GO_BP' },
  go_mf: { uni: 'go_f', col: 'GO_MF' },
  go_cc: { uni: 'go_c', col: 'GO_CC' },
  string: { uni: 'xref_string', col: 'stringId' }
}
/** Resolver-version markers recorded in a cache entry's `got` beside the real columns.
 *
 *  `got` says which columns were LOOKED UP, so "resolved to nothing" and "resolved to a value" look
 *  identical to the cache — which means fixing a resolver would never reach accessions already
 *  cached: they stay covered, and stay blank, until UniProt cuts a new release. Bumping a source's
 *  number here retires its old entries and re-resolves them on the next fetch.
 *
 *  cog:2 — v1 recognised COG ids only, so every eukaryotic protein (UniProt gives those a KOG)
 *          cached an empty COG column.
 *  cog:3 — v2 prefixed each group name with its id ('COG5405 …'); the names now stand alone. */
export const RESOLVER_TOKEN = {
  // 4: categories now come with their functional area (cogArea), so earlier fetches are redone.
  // 5: COGs and KOGs split into their own column sets (COG_* / KOG_*).
  cog: '@cog:5',
  // 2: each pathway now carries its pathway category and group (KEGG_cat / KEGG_grp).
  kegg: '@kegg:2',
  msigdb: '@msigdb:1',
  // 3: terms are level-3 pathways, with their level-2 group and top-level category.
  reactome: '@reactome:3'
} as const

export interface AnnotResult {
  /** accession → { columnName → value } */
  byId: Record<string, Record<string, string>>
  /** output column names, in order */
  fields: string[]
  found: number
  /** dominant NCBI taxon id across the fetched proteins (for STRING); 0 if unknown */
  taxon?: number
  /** dominant KEGG organism code (e.g. 'hsa') across the fetched proteins; '' if unknown */
  keggOrg?: string
  /** pathway name → top-level KEGG category (BRITE), for grouping enrichment terms. Empty/omitted
   *  when KEGG wasn't fetched or nothing was newly fetched (caller keeps any prior map). */
  keggCategories?: Record<string, string>
  /** each requested source's releases and fetch dates over these accessions (annotateVersions) */
  provenance?: AnnotProvenance
  error?: string
}

/** Per-accession cache entry: which columns were fetched (`got`, so an empty value is still
 *  "covered"), the non-empty values, the UniProt release they came from, and each source's release
 *  and fetch date (absent on entries cached before they were kept). */
interface UniEntry {
  got: string[]
  fields: Record<string, string>
  release: string
  src?: SourceStamps
}
interface UniStore {
  byAcc: Record<string, UniEntry>
}
const storePath = (): string => join(cacheRoot(), 'uniprot', 'store.json')
/** The UniProt cache file and its entry shape, for Settings › Database (ref-cache.ts). */
export { storePath as uniprotStorePath, type UniStore }

/** The cache's columns by source, for Settings › Database: `field` is the id an import asks
 *  for it by; an accession is covered for a source once `col` is in its `got`, and by the current
 *  resolver once `token` is too. `cols` are every column the source fills (`col` first). */
export const CACHE_SOURCES: {
  label: string
  field: string
  col: string
  cols: string[]
  token?: string
}[] = [
  { label: 'Protein names', field: 'protein_name', col: UNIPROT_FIELD.protein_name.col },
  { label: 'Gene names', field: 'gene_names', col: UNIPROT_FIELD.gene_names.col },
  { label: 'GO biological process', field: 'go_bp', col: UNIPROT_FIELD.go_bp.col },
  { label: 'GO molecular function', field: 'go_mf', col: UNIPROT_FIELD.go_mf.col },
  { label: 'GO cellular component', field: 'go_cc', col: UNIPROT_FIELD.go_cc.col },
  { label: 'STRING ids', field: 'string', col: UNIPROT_FIELD.string.col },
  {
    label: 'KEGG pathways',
    field: 'kegg',
    col: KEGG_COL,
    cols: [KEGG_COL, KEGG_CAT_COL, KEGG_GRP_COL],
    token: RESOLVER_TOKEN.kegg
  },
  {
    label: 'COG groups',
    field: 'cog',
    col: OG_COLS.COG.group,
    cols: Object.values(OG_COLS.COG),
    token: RESOLVER_TOKEN.cog
  },
  {
    label: 'KOG groups',
    field: 'kog',
    col: OG_COLS.KOG.group,
    cols: Object.values(OG_COLS.KOG),
    token: RESOLVER_TOKEN.cog
  },
  { label: 'MSigDB hallmarks', field: 'msigdb', col: MSIG_COL, token: RESOLVER_TOKEN.msigdb },
  {
    label: 'Reactome pathways',
    field: 'reactome',
    col: REACTOME_COL,
    cols: [REACTOME_COL, REACTOME_GRP_COL, REACTOME_CAT_COL],
    token: RESOLVER_TOKEN.reactome
  }
].map((s) => ({ ...s, cols: s.cols ?? [s.col] }))
/** The cache column holding an accession's NCBI taxon. */
export const CACHE_TAXON_COL = TAXON_COL

const CHUNK = 80
/** Pause before a failed UniProt chunk's one retry. */
const CHUNK_RETRY_MS = 1500

/** Drop the per-session reference memos so a forced refresh re-pulls them. Without this a table
 *  that loaded empty earlier in the session (KEGG's BRITE hierarchy swallows its own failures)
 *  would be reused, and "re-query the sources" wouldn't actually re-query them. */
function resetReferenceMemos(): void {
  resetBriteMemo()
  resetReactomeMemo()
  resetCogMemo()
  resetMsigMemo()
  resetReleaseMemo()
}

export function registerAnnotate(): void {
  ipcMain.handle(
    'annot:uniprot',
    async (
      evt,
      accessions: string[],
      fields: string[],
      opts?: { refresh?: boolean }
    ): Promise<AnnotResult> =>
      annotateAccessions(accessions, fields, opts, (done, total, stage) =>
        evt.sender.send('annot:progress', { done, total, stage })
      )
  )
}

/** Annotate accessions with the requested fields, from the app-wide cache where it covers them
 *  and from UniProt (and the sources it feeds) where it doesn't, folding what's fetched into the
 *  cache. `refresh` re-fetches every accession. Behind `annot:uniprot` (an import) and Settings ›
 *  Database's per-source Update. */
export async function annotateAccessions(
  accessions: string[],
  fields: string[],
  opts: { refresh?: boolean } | undefined,
  onProg: (done: number, total: number, stage?: string) => void
): Promise<AnnotResult> {
  const uniq = [...new Set((accessions ?? []).map((a) => a?.trim()).filter(Boolean))]
  const want = new Set(fields ?? [])
  const uni = Object.keys(UNIPROT_FIELD)
    .filter((id) => want.has(id))
    .map((id) => UNIPROT_FIELD[id])
  const withKegg = want.has('kegg')
  const withCog = want.has('cog')
  const withKog = want.has('kog')
  const ogKinds = [...(withCog ? ['COG' as const] : []), ...(withKog ? ['KOG' as const] : [])]
  const withMsig = want.has('msigdb')
  const withReactome = want.has('reactome')
  // Species is fetched alongside STRING ids, and for MSigDB to pick the hallmark collection.
  const withTaxon = want.has('string') || withMsig
  // Essentiality is a purely LOCAL join against the vendored DEG accession set — no network, no
  // UniProt cache. Kept out of outFields/requiredCols so it never forces a refetch; stamped into
  // the result below and appended to the returned column list.
  const withEssential = want.has('essentiality')
  const outCols = uni.map((u) => u.col)
  // MSigDB keys on gene symbols; ask for them only when the user's own picks don't already
  // include the gene-names field (fetchUniprotChunk reuses that cell when they do).
  const needSymbol = withMsig && !uni.some((u) => u.uni === EXTRA_UNI.symbol)
  const extras: ExtraKey[] = [
    ...(withKegg ? (['kegg'] as const) : []),
    ...(withTaxon ? (['organism'] as const) : []),
    ...(ogKinds.length ? (['eggnog'] as const) : []),
    ...(needSymbol ? (['symbol'] as const) : [])
  ]
  const outFields = [
    ...outCols,
    ...(withKegg ? [KEGG_COL, KEGG_CAT_COL, KEGG_GRP_COL] : []),
    ...ogKinds.flatMap((k) => [OG_COLS[k].group, OG_COLS[k].cat, OG_COLS[k].area]),
    ...(withMsig ? [MSIG_COL] : []),
    ...(withReactome ? [REACTOME_COL, REACTOME_GRP_COL, REACTOME_CAT_COL] : [])
  ]
  const resultFields = [...outFields, ...(withEssential ? [ESSENTIAL_COL] : [])]
  // The sources this fetch reads, for their provenance: UniProt whenever anything is looked up.
  const sources: AnnotSource[] = [
    ...(outFields.length ? (['uniprot'] as const) : []),
    ...(withKegg ? (['kegg'] as const) : []),
    ...(withCog ? (['cog'] as const) : []),
    ...(withKog ? (['kog'] as const) : []),
    ...(withMsig ? (['msigdb'] as const) : []),
    ...(withReactome ? (['reactome'] as const) : [])
  ]
  // What a full fetch must have covered, for the cache test: the output columns, the internal
  // taxon / KEGG-org, and a version marker per source whose resolution has changed since.
  const requiredCols = [
    ...outFields,
    ...(withTaxon ? [TAXON_COL] : []),
    ...(withKegg ? [KEGGORG_COL, RESOLVER_TOKEN.kegg] : []),
    ...(ogKinds.length ? [RESOLVER_TOKEN.cog] : []),
    ...(withMsig ? [RESOLVER_TOKEN.msigdb] : []),
    ...(withReactome ? [RESOLVER_TOKEN.reactome] : [])
  ]
  if (uniq.length === 0) return { byId: {}, fields: resultFields, found: 0, taxon: 0 }

  // A refresh re-queries every source for every accession, cache or no cache. It's the way out
  // when a cached value is wrong rather than merely old — the version markers above only retire
  // entries for a source whose resolver we KNEW had changed.
  const refresh = opts?.refresh === true
  if (refresh) resetReferenceMemos()
  const store = (await readJson<UniStore>(storePath())) ?? { byAcc: {} }
  const covers = (acc: string): boolean => {
    if (refresh) return false
    const e = store.byAcc[acc]
    return !!e && requiredCols.every((c) => e.got.includes(c))
  }

  let error: string | undefined
  // Fetch a set of accessions from UniProt and fold them into the store. A chunk that still fails
  // after a retry costs only ITS accessions: they're left out of the store (so the next fetch asks
  // for them again) while every chunk that came back is kept. A single failed request used to
  // sink the whole fetch — every accession not already cached came back bare.
  const fetchInto = async (accs: string[]): Promise<string> => {
    const byId: Record<string, Record<string, string>> = {}
    const extra = emptyExtras()
    const meta = { release: '' }
    const failed = new Set<string>()
    let chunkError = ''
    onProg(0, accs.length)
    for (let i = 0; i < accs.length; i += CHUNK) {
      const chunk = accs.slice(i, i + CHUNK)
      const run = (): Promise<void> =>
        fetchUniprotChunk(
          chunk,
          uni.map((u) => u.uni),
          outCols,
          extras,
          byId,
          extra,
          meta
        )
      try {
        await run().catch(async () => {
          await new Promise((r) => setTimeout(r, CHUNK_RETRY_MS))
          await run()
        })
      } catch (e) {
        for (const a of chunk) failed.add(a)
        chunkError = e instanceof Error ? e.message : 'UniProt request failed'
      }
      onProg(Math.min(i + CHUNK, accs.length), accs.length)
    }
    if (failed.size > 0)
      error = `${failed.size} of ${accs.length} proteins not fetched (${chunkError}) — fetch again to retry them`
    if (failed.size === accs.length) return ''
    // The taxon is the one extra that's also persisted — STRING reads it back from the cache.
    for (const [acc, t] of Object.entries(extra.organism)) (byId[acc] ??= {})[TAXON_COL] = t
    if (withKegg) {
      onProg(0, 0, 'Resolving KEGG pathways…')
      await addKeggPathways(extra.kegg, byId, (d, t) =>
        onProg(0, 0, `Resolving KEGG pathways… ${d}/${t}`)
      )
      // Stash each accession's KEGG organism code (the 'hsa' of 'hsa:7157') for STRING pathway mode.
      for (const [acc, kg] of Object.entries(extra.kegg)) {
        const org = kg.split(':')[0].trim()
        if (org) (byId[acc] ??= {})[KEGGORG_COL] = org
      }
    }
    if (ogKinds.length) {
      onProg(0, 0, `Resolving ${ogKinds.join(' / ')} groups…`)
      await addCogGroups(extra.eggnog, byId, ogKinds)
    }
    if (withMsig) {
      onProg(0, 0, 'Loading MSigDB hallmark sets…')
      await addMsigdbSets(
        accs,
        (acc) => extra.symbol[acc] ?? '',
        (acc) => extra.organism[acc] ?? '',
        byId
      )
    }
    if (withReactome) {
      onProg(0, 0, 'Downloading the Reactome pathway map…')
      await addReactomePathways(accs, byId)
    }
    // Each source's release, once per fetch (best-effort: '' leaves the date alone).
    const fetched = today()
    const [keggRel, reactomeRel] = await Promise.all([
      withKegg ? keggRelease() : '',
      withReactome ? reactomeRelease() : ''
    ])
    const stampOf = (version: string | undefined): { version?: string; fetched: string } =>
      version ? { version, fetched } : { fetched }
    for (const acc of accs) {
      if (failed.has(acc)) continue
      const e = (store.byAcc[acc] ??= { got: [], fields: {}, release: meta.release })
      const src: SourceStamps = (e.src ??= {})
      src.uniprot = stampOf(meta.release)
      if (withKegg) src.kegg = stampOf(keggRel)
      if (withCog) src.cog = stampOf(COG_RELEASE)
      if (withKog) src.kog = stampOf(KOG_RELEASE)
      if (withMsig) src.msigdb = stampOf(await msigdbReleaseOf(extra.organism[acc] ?? ''))
      if (withReactome) src.reactome = stampOf(reactomeRel)
      for (const c of requiredCols) if (!e.got.includes(c)) e.got.push(c)
      // This fetch REPLACES what it re-resolved: a value it no longer produces (a stale group
      // from an older resolver, a pathway since dropped) must not outlive it in the cache.
      for (const c of outFields) delete e.fields[c]
      const rec = byId[acc]
      if (rec) for (const [c, v] of Object.entries(rec)) if (v) e.fields[c] = v
      if (meta.release) e.release = meta.release
    }
    return meta.release
  }

  try {
    // Nothing to look up remotely — every selected field is a local accession join (DEG).
    // Skip the round-trip instead of asking UniProt for a column of bare accessions.
    const uncovered = outFields.length > 0 ? uniq.filter((a) => !covers(a)) : []
    let release = ''
    if (uncovered.length > 0) release = await fetchInto(uncovered)
    // Version check: once we know the live release, refresh any covered accession stamped with
    // an older one. (Skipped entirely when everything was already cached — stays offline.)
    if (release) {
      const stale = uniq.filter((a) => covers(a) && store.byAcc[a]?.release !== release)
      if (stale.length > 0) await fetchInto(stale)
    }
    if (uncovered.length > 0) await writeJson(storePath(), store)
  } catch (e) {
    error = e instanceof Error ? e.message : 'Annotation fetch failed'
  }

  // Build the result (requested columns only) and the dominant taxon / KEGG org from the store.
  const byId: Record<string, Record<string, string>> = {}
  const taxonTally = new Map<number, number>()
  const keggOrgTally = new Map<string, number>()
  let found = 0
  for (const acc of uniq) {
    const e = store.byAcc[acc]
    const rec: Record<string, string> = {}
    if (e) for (const c of outFields) if (e.fields[c]) rec[c] = e.fields[c]
    // Local lookups — independent of whether UniProt had the accession.
    if (withEssential && isEssentialAccession(acc)) rec[ESSENTIAL_COL] = 'essential'
    if (Object.keys(rec).length > 0) {
      byId[acc] = rec
      found++
    }
    if (e && withTaxon) {
      const t = parseInt(e.fields[TAXON_COL] ?? '', 10)
      if (Number.isFinite(t) && t > 0) taxonTally.set(t, (taxonTally.get(t) ?? 0) + 1)
    }
    if (e && withKegg) {
      const org = (e.fields[KEGGORG_COL] ?? '').trim()
      if (org) keggOrgTally.set(org, (keggOrgTally.get(org) ?? 0) + 1)
    }
  }
  let taxon = 0
  let bestN = 0
  for (const [t, n] of taxonTally) if (n > bestN) [taxon, bestN] = [t, n]
  let keggOrg = ''
  let bestK = 0
  for (const [org, n] of keggOrgTally) if (n > bestK) [keggOrg, bestK] = [org, n]

  // KEGG categories, built at the organism level so they populate even when every accession was
  // already cached (the per-gene KEGG fetch above only runs on uncovered accessions).
  let keggCategories: Record<string, string> = {}
  if (withKegg) {
    try {
      keggCategories = await buildKeggCategories([...keggOrgTally.keys()])
    } catch {
      /* best-effort — no categories just means uncoloured labels */
    }
  }

  const provenance = provenanceOf(
    uniq.flatMap((a) => store.byAcc[a] ?? []),
    sources
  )

  return {
    byId,
    fields: resultFields,
    found,
    taxon,
    keggOrg,
    ...(Object.keys(keggCategories).length ? { keggCategories } : {}),
    ...(Object.keys(provenance).length ? { provenance } : {}),
    error
  }
}
