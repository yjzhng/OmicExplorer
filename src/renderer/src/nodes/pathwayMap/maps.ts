/** Which maps the pathway map offers for a facet, and what each box on one shows. Pure: the view
 *  builds them, PathwayView draws them.
 *
 *  The maps stepped through: the pathways (KEGG's, or Reactome's) enriched (ORA, FDR <
 *  ENRICHED_FDR) among the facet's significant genes, best first — each term is one map. Where
 *  none is, every map holding a significant gene, the most first. The menu: the source's whole
 *  catalogue, each map with the facet's measured and called genes on it. */
import type { CompareResultRow, EnrichData } from '../../engine'
import { groupMembers } from '../../engine'
import type { MapEntry } from '../../graph/types'
import type { PathNode } from './graph'

type Ann = Record<string, Record<string, string>>

/** A term is enriched below this FDR (the enrichment plot's significant cut). */
export const ENRICHED_FDR = 0.05

export interface MapPick {
  id: string
  name: string
  /** its enrichment FDR, when listed as enriched */
  fdr?: number
  /** the facet's significant genes on it */
  genes: number
}

/** One map of the source's whole catalogue, with what the facet has on it. */
export interface CatalogueMap extends MapEntry {
  /** its enrichment FDR, when enriched */
  fdr?: number
  /** the facet's genes on it: measured, and of those called */
  measured: number
  called: number
}

export interface MapList {
  /** the maps stepped through: the relevant ones */
  picks: MapPick[]
  /** how they were chosen */
  by: 'enriched' | 'differential'
  /** every map the source has (bar KEGG's overviews), in its order, for the menu */
  catalogue: CatalogueMap[]
}

/** KEGG's global and overview maps (011xx, 012xx): drawn as lines over thousands of genes, not as
 *  boxes — nothing to colour. */
const isOverview = (id: string): boolean => /^[a-z]+01[12]\d\d$/.test(id)

const split = (v: string | undefined): string[] =>
  (v ?? '')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean)

/** One gene's reading in the facet: its fold change and whether it's called. A feature measured
 *  in several rows (sites, contexts) reads as its strongest called row, else its strongest. */
export interface GeneRead {
  uniqID: string
  log2FC: number
  signf: boolean
}

export function geneReads(rows: readonly CompareResultRow[]): Map<string, GeneRead> {
  const out = new Map<string, GeneRead>()
  for (const r of rows) {
    if (r.term || r.log2FC == null || !Number.isFinite(r.log2FC)) continue
    const prev = out.get(r.uniqID)
    const better =
      !prev ||
      (r.signf && !prev.signf) ||
      (r.signf === prev.signf && Math.abs(r.log2FC) > Math.abs(prev.log2FC))
    if (better) out.set(r.uniqID, { uniqID: r.uniqID, log2FC: r.log2FC, signf: r.signf })
  }
  return out
}

export function mapList(opts: {
  /** the facet's ORA of the source's terms */
  enrich: EnrichData | undefined
  /** the organism's maps */
  maps: readonly MapEntry[]
  reads: Map<string, GeneRead>
  ann: Ann
  /** the annotation column naming each gene's maps (unset 'KEGG') */
  column?: string
  /** a map's genes include those of the maps under it (Reactome: the annotation names a gene's
   *  level-3 pathways, while a level-1 or -2 pathway's diagram draws its subpathways' genes) */
  rollUp?: boolean
}): MapList {
  const { enrich, reads, ann, column = 'KEGG' } = opts
  const idOf = new Map<string, string>()
  for (const m of opts.maps) if (!isOverview(m.id)) idOf.set(m.name, m.id)
  // each map's measured genes, by name
  const genesOf = new Map<string, Set<string>>()
  for (const r of reads.values())
    for (const name of split(ann[r.uniqID]?.[column]))
      (genesOf.get(name) ?? genesOf.set(name, new Set()).get(name)!).add(r.uniqID)
  const calledIn = (gs: Set<string>): number => {
    let n = 0
    for (const g of gs) if (reads.get(g)?.signf) n++
    return n
  }
  // the maps stepped through hold a called gene of their own (a rolled-up top level would lead)
  const direct = new Map<string, number>()
  for (const [name, gs] of genesOf) {
    const n = calledIn(gs)
    if (n) direct.set(name, n)
  }
  if (opts.rollUp) {
    // a map's genes take in those of the maps placed under it (as their category or group)
    const under = new Map<string, Set<string>>()
    for (const m of opts.maps)
      for (const pl of m.places ?? [])
        for (const parent of [pl.cat, pl.grp])
          if (parent && parent !== m.name)
            for (const g of genesOf.get(m.name) ?? [])
              (under.get(parent) ?? under.set(parent, new Set()).get(parent)!).add(g)
    for (const [name, gs] of under) {
      const own = genesOf.get(name) ?? genesOf.set(name, new Set()).get(name)!
      for (const g of gs) own.add(g)
    }
  }
  const called = new Map<string, number>()
  for (const [name, gs] of genesOf) {
    const n = calledIn(gs)
    if (n) called.set(name, n)
  }
  const catalogueOf = (fdr: Map<string, number>): CatalogueMap[] =>
    opts.maps
      .filter((m) => !isOverview(m.id))
      .map((m) => ({
        ...m,
        ...(fdr.has(m.name) ? { fdr: fdr.get(m.name) } : null),
        measured: genesOf.get(m.name)?.size ?? 0,
        called: called.get(m.name) ?? 0
      }))
  // enriched: a term found both ways is one map, at its better FDR, its genes pooled
  const best = new Map<string, { fdr: number; genes: Set<string> }>()
  for (const t of [...(enrich?.up ?? []), ...(enrich?.down ?? [])]) {
    if (!(t.pAdjust < ENRICHED_FDR) || !idOf.has(t.term)) continue
    const b = best.get(t.term) ?? { fdr: t.pAdjust, genes: new Set<string>() }
    b.fdr = Math.min(b.fdr, t.pAdjust)
    for (const g of t.geneIds ?? t.genes) b.genes.add(g)
    best.set(t.term, b)
  }
  const catalogue = catalogueOf(new Map([...best].map(([name, b]) => [name, b.fdr])))
  if (best.size)
    return {
      by: 'enriched',
      catalogue,
      picks: [...best]
        .map(([name, b]) => ({ id: idOf.get(name)!, name, fdr: b.fdr, genes: b.genes.size }))
        .sort((a, b) => a.fdr! - b.fdr! || a.name.localeCompare(b.name))
    }
  // else: every map a significant gene is on
  return {
    by: 'differential',
    catalogue,
    picks: [...direct]
      .filter(([name]) => idOf.has(name))
      .map(([name, genes]) => ({ id: idOf.get(name)!, name, genes }))
      .sort((a, b) => b.genes - a.genes || a.name.localeCompare(b.name))
  }
}

/** One node's measured genes, each a stripe: the KEGG gene, the feature read for it, its name. */
export interface Stripe {
  gene: string
  read: GeneRead
  name: string
}

/** Each gene or complex node's stripes — its KEGG genes the facet measured, in its order. A KEGG gene is its
 *  UniProt accessions' features (a protein group holding one counts); several features, the
 *  strongest. */
export function boxStripes(
  nodes: readonly Pick<PathNode, 'id' | 'names'>[],
  uniprot: Record<string, string[]>,
  reads: Map<string, GeneRead>,
  displayMap: Record<string, string> | undefined
): Map<string, Stripe[]> {
  // accession → the features naming it
  const byAcc = new Map<string, GeneRead[]>()
  for (const r of reads.values())
    for (const acc of groupMembers(r.uniqID)) {
      const list = byAcc.get(acc)
      if (list) list.push(r)
      else byAcc.set(acc, [r])
    }
  const out = new Map<string, Stripe[]>()
  for (const b of nodes) {
    const stripes: Stripe[] = []
    for (const gene of b.names) {
      let pick: GeneRead | undefined
      for (const acc of uniprot[gene] ?? [])
        for (const r of byAcc.get(acc) ?? []) {
          const better =
            !pick ||
            (r.signf && !pick.signf) ||
            (r.signf === pick.signf && Math.abs(r.log2FC) > Math.abs(pick.log2FC))
          if (better) pick = r
        }
      // one feature (a protein group) can be several of a box's genes: one stripe
      if (pick && !stripes.some((s) => s.read === pick))
        stripes.push({ gene, read: pick, name: displayMap?.[pick.uniqID] ?? pick.uniqID })
    }
    if (stripes.length) out.set(b.id, stripes)
  }
  return out
}
