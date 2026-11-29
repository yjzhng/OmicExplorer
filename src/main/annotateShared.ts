/**
 * What every annotation source shares: the DB column names each one fills (and the internal
 * columns the cache keeps beside them), and the timed `fetch` they all go through so a stalled
 * connection fails instead of hanging an import.
 */

/** KEGG pathway name(s), with each one's pathway category and pathway group (BRITE br08901's top
 *  two levels) in KEGG_cat / KEGG_grp, '; '-joined in the SAME order — one per pathway, so a reader
 *  can pair them up (empty where KEGG files a pathway under none). */
export const KEGG_COL = 'KEGG'
export const KEGG_CAT_COL = 'KEGG_cat'
export const KEGG_GRP_COL = 'KEGG_grp'
/** Orthologous groups, as two parallel column sets: prokaryotic proteins land in COGs, eukaryotic
 *  ones in KOGs — the two halves of one scheme, sharing the functional-category letters and areas.
 *  Each set: the group name(s), e.g. 'ATP-dependent protease HslVU' (names only — the id is a lookup
 *  key, not something to read off a plot); the functional category description(s), the level
 *  enrichment is normally read at; and the functional area each category sits under, '; '-joined in
 *  the SAME order (one per category; empty where NCBI gives none), read from cog-24.fun.tab. */
export const OG_COLS = {
  COG: { group: 'COG', cat: 'COG_cat', area: 'COG_area' },
  KOG: { group: 'KOG', cat: 'KOG_cat', area: 'KOG_area' }
} as const
export const MSIG_COL = 'MSigDB'
/** Reactome at three levels of its hierarchy. The TERM (`Reactome`) is the level-3 pathway — e.g.
 *  "Signaling by EGFR", "Interferon Signaling", "G2/M Checkpoints": Reactome maps a protein to its
 *  lowest-level pathways, ~2,000 small sets too thin to enrich on, so each is rolled up to its
 *  level-3 ancestor (a pathway that stops above level 3 stays itself). `Reactome_grp` is that
 *  term's level-2 parent ("Signaling by Receptor Tyrosine Kinases"), `Reactome_cat` its top-level
 *  pathway ("Signal Transduction"), each '; '-joined in the SAME order as the terms — one per term,
 *  so a reader can pair them up; the rare term under two parents carries both, ' / '-joined. */
export const REACTOME_COL = 'Reactome'
export const REACTOME_GRP_COL = 'Reactome_grp'
export const REACTOME_CAT_COL = 'Reactome_cat'
/** DB column stamped 'essential' for genes whose UniProt accession is in DEG (Database of Essential
 *  Genes). Locally derived — never fetched. The results menu's Essentiality tab reads it. */
export const ESSENTIAL_COL = 'DEG'
/** Internal (never returned) column holding the accession's NCBI taxon, cached for STRING. */
export const TAXON_COL = '_taxon'
/** Internal column holding the accession's KEGG organism code (e.g. 'hsa'), for STRING pathway mode. */
export const KEGGORG_COL = '_keggOrg'

/** Per-request network timeout so a stalled UniProt/KEGG connection fails instead of hanging the
 *  whole import forever. */
const FETCH_TIMEOUT = 45000
/** Reference downloads (Reactome's UniProt map, the COG defs, an MSigDB GMT) are whole databases
 *  rather than one page of results, so they get a longer leash. */
export const BULK_TIMEOUT = 300000
export const fetchT = (url: string, ms: number = FETCH_TIMEOUT): Promise<Response> =>
  fetch(url, { signal: AbortSignal.timeout(ms) })
