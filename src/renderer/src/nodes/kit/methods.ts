/** Methods rows shared by several kinds (graph/methods): how enrichment terms are tested (the
 *  enrichment plot, the enrichment map, the Venn & UpSet plot's terms, the pathway map) and where
 *  a flat curve's potency goes (the potency and curve metrics plots). */
import { ENRICH_SOURCE_LABEL, type EnrichSource, MODULE_OVERLAP } from '../../engine'
import { methodRows } from '../../graph/methods/rows'

export type Rows = ReturnType<typeof methodRows>

/** A term set by name, unset = GO (as the run reads it). */
export const termSetName = (s: EnrichSource | undefined): string =>
  ENRICH_SOURCE_LABEL[s ?? 'go'] ?? s ?? 'GO'

/** How the terms are tested — the run's (enrichmentAll): every facet of the comparison on its own,
 *  each direction BH-corrected on its own. */
export function enrichTest(m: Rows, method: 'ora' | 'gsea' | undefined): void {
  m.add('tested', 'each facet of the comparison separately')
  if ((method ?? 'ora') === 'gsea') {
    m.add('method', 'GSEA (pre-ranked, weighted running-sum enrichment score, weight 1)')
    m.add('ranked by', 'each gene’s mean log₂FC')
    m.add('set size', '5 to 500 genes in the data')
    m.add('permutations', '1000 random gene sets of the same size (seeded)')
    m.add('NES', 'ES over the mean |ES| of the same-signed random sets')
    m.add('up / down', 'positive / negative NES')
  } else {
    m.add('method', 'ORA (over-representation): one-sided hypergeometric test')
    m.add('genes tested', 'the significant genes, up and down tested separately')
    m.add('background', 'the facet’s genes carrying a term of the set')
    m.add('fewest hits per term', 2)
  }
  m.add('multiple-testing correction', 'Benjamini–Hochberg, per direction')
}

/** The FDR a term is drawn below, unset = no cut. */
export const fdrCut = (fdr: number | undefined): string | number =>
  fdr ?? 'none (the top terms whatever their FDR)'

/** Term modules (engine/enrich/enrichModules.ts), as the enrichment plot and map group them. */
export function moduleRows(m: Rows): void {
  m.add(
    'terms grouped',
    `average linkage on their hit genes’ Jaccard index, joined at ≥ ${MODULE_OVERLAP}`
  )
}

/** A flat curve's potency (its F-test doesn't reject the flat line: no midpoint) — shared with the
 *  curve metrics plot. */
export const flatPotency = (force: boolean | undefined): string =>
  force ? 'pEC50 0 (EC50 1 M, the least potent; log axis only)' : 'none (not placed)'
