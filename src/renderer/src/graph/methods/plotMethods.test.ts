import { describe, expect, it } from 'vitest'
import { SPECS } from '../../nodes/specs'
import type { NodeKind } from '../types'
import type { MethodRow } from './types'

/** The plots that compute something of their own, each with a methods describer. */
const KINDS = [
  'pca',
  'heatmap',
  'corr',
  'enrich',
  'enrichMap',
  'setCompare',
  'string',
  'pathwayMap',
  'potency',
  'metrics',
  'geneBar'
] as const satisfies readonly NodeKind[]

const describe_ = (kind: NodeKind, config: unknown): MethodRow[] => {
  const fn = SPECS[kind].methods
  if (!fn) throw new Error(`${kind} has no methods describer`)
  return fn(config)
}

/** A row's value by its section and parameter (undefined: no such row). */
const val = (rows: MethodRow[], section: string, parameter: string): string | undefined =>
  rows.find((r) => r.section === section && r.parameter === parameter)?.value

describe('plot methods describers', () => {
  for (const kind of KINDS) {
    it(`${kind}: describes its default config`, () => {
      const rows = describe_(kind, SPECS[kind].defaultConfig())
      expect(rows.length).toBeGreaterThan(0)
      for (const r of rows) {
        expect(r.parameter).toBeTruthy()
        expect(r.value).toBeTruthy()
      }
    })
    it(`${kind}: reads an empty config without throwing`, () => {
      expect(describe_(kind, {}).length).toBeGreaterThan(0)
    })
  }

  it('pure views have no describer', () => {
    for (const kind of ['volcano', 'ma', 'scatter', 'dr', 'table', 'qc'] as const)
      expect(SPECS[kind].methods).toBeUndefined()
  })

  it('pca: unset fields resolve to the engine’s defaults', () => {
    // engine/plot/cluster.ts: missing 'complete', center 'none', scale 'none', topVar 0,
    // replicates 'individual', transform 'auto'; embed2D: PCA
    for (const rows of [describe_('pca', {}), describe_('pca', SPECS.pca.defaultConfig())]) {
      expect(val(rows, 'Data', 'missing values')).toMatch(/^complete cases/)
      expect(val(rows, 'Data', 'normalize')).toBe('none')
      expect(val(rows, 'Data', 'gene scaling')).toMatch(/^none/)
      expect(val(rows, 'Data', 'features')).toBe('all')
      expect(val(rows, 'Data', 'replicates')).toBe('each')
      expect(val(rows, 'Data', 'transform')).toBe('as Clean data')
      expect(val(rows, 'Embedding', 'method')).toBe('PCA')
      // coloured by condition: no clustering computed
      expect(rows.some((r) => r.section === 'Clustering')).toBe(false)
    }
  })

  it('pca: colouring by cluster states the clustering, k = 3 on the plotted x/y by default', () => {
    const rows = describe_('pca', { colorBy: 'cluster' })
    expect(val(rows, 'Clustering', 'cluster on')).toBe('plotted x/y')
    expect(val(rows, 'Clustering', 'cluster count')).toBe('fixed')
    expect(val(rows, 'Clustering', 'clusters')).toBe('3')
    const auto = describe_('pca', { colorBy: 'cluster', clusterCount: 'auto', method: 'umap' })
    expect(val(auto, 'Clustering', 'clusters')).toBeUndefined()
    expect(val(auto, 'Embedding', 'method')).toMatch(/^UMAP/)
    expect(val(auto, 'Embedding', 'min distance')).toBe('0.1')
  })

  it('heatmap: the fold-change clustering defaults to Ward, by mean, size and pattern, no cap', () => {
    const rows = describe_('heatmap', SPECS.heatmap.defaultConfig())
    expect(val(rows, 'Clustering (log₂FC)', 'linkage')).toBe('Ward')
    expect(val(rows, 'Clustering (log₂FC)', 'leaf order')).toMatch(/^by mean/)
    expect(val(rows, 'Clustering (log₂FC)', 'conditions by')).toMatch(/^size and pattern/)
    expect(val(rows, 'Clustering (log₂FC)', 'gene cap')).toBeUndefined()
    const capped = describe_('heatmap', { capEnabled: true, maxGenes: 30, linkage: 'complete' })
    expect(val(capped, 'Clustering (log₂FC)', 'gene cap')).toMatch(/^top 30 /)
    expect(val(capped, 'Clustering (log₂FC)', 'linkage')).toBe('complete')
  })

  it('corr: Pearson, clustered, unless set', () => {
    const rows = describe_('corr', {})
    expect(val(rows, 'Correlation', 'metric')).toBe('Pearson r')
    expect(val(rows, 'Clustering', 'cluster')).toBe('on')
    // a metric no longer offered reads as Pearson
    expect(val(describe_('corr', { metric: 'gini' }), 'Correlation', 'metric')).toBe('Pearson r')
  })

  it('enrich: ORA on GO, at least 2 hits a term, no FDR cut by default', () => {
    const rows = describe_('enrich', SPECS.enrich.defaultConfig())
    expect(val(rows, 'Enrichment', 'terms')).toBe('GO')
    expect(val(rows, 'Enrichment', 'method')).toMatch(/^ORA/)
    expect(val(rows, 'Enrichment', 'fewest hits per term')).toBe('2')
    expect(val(rows, 'Enrichment', 'FDR below')).toMatch(/^none/)
    const gsea = describe_('enrich', { method: 'gsea', source: 'kegg', termFdr: 0.05 })
    expect(val(gsea, 'Enrichment', 'terms')).toBe('KEGG')
    expect(val(gsea, 'Enrichment', 'set size')).toBe('5 to 500 genes in the data')
    expect(val(gsea, 'Enrichment', 'FDR below')).toBe('0.05')
  })

  it('enrichMap: modules on by default; an older "significant" map cuts at FDR 0.05', () => {
    const rows = describe_('enrichMap', {})
    expect(val(rows, 'Modules', 'gene modules')).toBe('on')
    expect(val(describe_('enrichMap', { terms: 'significant' }), 'Enrichment', 'FDR below')).toBe(
      '0.05'
    )
    expect(val(describe_('enrichMap', { sources: ['kegg', 'go'] }), 'Enrichment', 'terms')).toBe(
      'GO, KEGG'
    )
  })

  it('setCompare: a gene measured in half a group’s samples; terms below FDR 0.05', () => {
    const rows = describe_('setCompare', {})
    expect(val(rows, 'Sets (Clean data)', 'measured in ≥')).toBe('50% of the group’s samples')
    expect(val(rows, 'Sets (comparison)', 'direction')).toBe('up or down')
    const terms = describe_('setCompare', { elements: 'terms' })
    expect(val(terms, 'Enrichment', 'FDR below')).toBe('0.05')
    expect(val(terms, 'Enrichment', 'terms')).toBe('GO')
  })

  it('string: 40 genes drawn, 160 sent, confidence auto', () => {
    const rows = describe_('string', SPECS.string.defaultConfig())
    expect(val(rows, 'Query', 'max genes')).toMatch(/^40 /)
    expect(val(rows, 'Query', 'genes sent')).toBe('the strongest 160')
    expect(val(rows, 'Network', 'confidence ≥')).toMatch(/^auto/)
    expect(val(rows, 'Network', 'interactors')).toBe('none')
    expect(val(describe_('string', { confidence: 'high' }), 'Network', 'confidence ≥')).toMatch(
      /^0\.70/
    )
  })

  it('pathwayMap: maps from the ORA at FDR 0.05', () => {
    const rows = describe_('pathwayMap', {})
    expect(val(rows, 'Maps', 'maps listed')).toMatch(/FDR 0\.05/)
    expect(val(rows, 'Enrichment', 'method')).toMatch(/^ORA/)
  })

  it('potency / metrics / gene bar: their defaults', () => {
    expect(val(describe_('potency', {}), 'Potency', 'flat curves')).toMatch(/^none/)
    expect(val(describe_('potency', { forcePEC50: true }), 'Potency', 'flat curves')).toMatch(
      /^pEC50 0/
    )
    const metrics = describe_('metrics', {})
    expect(val(metrics, 'Metrics', 'show')).toBe('values as they are')
    expect(val(metrics, 'Metrics', 'flat curves')).toMatch(/^none/)
    expect(val(describe_('metrics', { metric: 'slope' }), 'Metrics', 'flat curves')).toBeUndefined()
    expect(val(describe_('geneBar', {}), 'Bars', 'error bars')).toMatch(/^SD /)
    expect(val(describe_('geneBar', { error: 'sem' }), 'Bars', 'error bars')).toMatch(/^SEM /)
  })
})
