import { describe, expect, it } from 'vitest'
import type { CompareResultRow, EnrichData } from '../../engine'
import { boxStripes, geneReads, mapList } from './maps'

const row = (uniqID: string, log2FC: number, signf: boolean): CompareResultRow =>
  ({ uniqID, log2FC, signf }) as CompareResultRow

const MAPS = [
  { id: 'hsa01100', name: 'Metabolic pathways' },
  { id: 'hsa04010', name: 'MAPK signaling pathway' },
  { id: 'hsa04110', name: 'Cell cycle' },
  { id: 'hsa04210', name: 'Apoptosis' }
]

const term = (name: string, pAdjust: number, geneIds: string[]) => ({
  term: name,
  pAdjust,
  geneIds,
  genes: geneIds
})

describe('geneReads', () => {
  it('reads a feature as its strongest called row, else its strongest', () => {
    const r = geneReads([
      row('A', 3, false),
      row('A', 1, true),
      row('A', -2, true),
      row('B', 0.5, false)
    ])
    expect(r.get('A')).toEqual({ uniqID: 'A', log2FC: -2, signf: true })
    expect(r.get('B')?.signf).toBe(false)
  })
})

describe('mapList', () => {
  const reads = geneReads([
    row('A', 2, true),
    row('B', -1, true),
    row('C', 1, true),
    row('D', 3, false)
  ])
  const ann = {
    A: { KEGG: 'MAPK signaling pathway; Metabolic pathways' },
    B: { KEGG: 'MAPK signaling pathway; Apoptosis' },
    C: { KEGG: 'Cell cycle' },
    D: { KEGG: 'Apoptosis' }
  }

  it('carries the whole catalogue, bar overviews, each map with its measured and called genes', () => {
    const { catalogue } = mapList({ enrich: undefined, maps: MAPS, reads, ann })
    expect(catalogue.map((m) => [m.id, m.measured, m.called])).toEqual([
      ['hsa04010', 2, 2],
      ['hsa04110', 1, 1],
      ['hsa04210', 2, 1]
    ])
  })

  it("rolls a Reactome map's subpathways' genes up into it, stepping through direct holders only", () => {
    const maps = [
      { id: 'R-1', name: 'Signal Transduction', places: [{ cat: 'Signal Transduction' }] },
      { id: 'R-2', name: 'MAPK', places: [{ cat: 'Signal Transduction', grp: 'Signaling' }] },
      { id: 'R-3', name: 'Apoptosis', places: [{ cat: 'Programmed Cell Death' }] }
    ]
    const ra = {
      A: { Reactome: 'MAPK' },
      B: { Reactome: 'MAPK; Apoptosis' },
      D: { Reactome: 'Apoptosis' }
    }
    const out = mapList({
      enrich: undefined,
      maps,
      reads,
      ann: ra,
      column: 'Reactome',
      rollUp: true
    })
    expect(out.catalogue.map((m) => [m.id, m.measured, m.called])).toEqual([
      ['R-1', 2, 2],
      ['R-2', 2, 2],
      ['R-3', 2, 1]
    ])
    expect(out.picks.map((p) => p.id)).toEqual(['R-2', 'R-3'])
  })

  it('lists the enriched maps, best FDR first, a term found both ways once', () => {
    const enrich = {
      up: [term('Cell cycle', 0.01, ['C']), term('MAPK signaling pathway', 0.2, ['A'])],
      down: [term('MAPK signaling pathway', 0.001, ['B']), term('Metabolic pathways', 0.001, ['A'])]
    } as unknown as EnrichData
    const list = mapList({ enrich, maps: MAPS, reads, ann })
    expect(list.by).toBe('enriched')
    // the overview map is never offered; MAPK at its better FDR, with the genes of its enriched
    // direction only
    expect(list.picks).toEqual([
      { id: 'hsa04010', name: 'MAPK signaling pathway', fdr: 0.001, genes: 1 },
      { id: 'hsa04110', name: 'Cell cycle', fdr: 0.01, genes: 1 }
    ])
  })

  it('without an enriched map, every map holding a called gene, the most first', () => {
    const enrich = { up: [term('Cell cycle', 0.3, ['C'])], down: [] } as unknown as EnrichData
    const list = mapList({ enrich, maps: MAPS, reads, ann })
    expect(list.by).toBe('differential')
    // D isn't called: Apoptosis has B only
    expect(list.picks.map((p) => [p.id, p.genes])).toEqual([
      ['hsa04010', 2],
      ['hsa04210', 1],
      ['hsa04110', 1]
    ])
  })
})

describe('boxStripes', () => {
  it('a stripe per measured gene, through its accessions; a group once', () => {
    const reads = geneReads([row('P1;P2', 2, true), row('P3', -1, false)])
    const boxes = [
      { id: '1', names: ['hsa:1', 'hsa:2', 'hsa:9'] },
      { id: '2', names: ['hsa:3'] },
      { id: '3', names: ['hsa:9'] }
    ]
    const uniprot = { 'hsa:1': ['P1'], 'hsa:2': ['P2'], 'hsa:3': ['P3'] }
    const s = boxStripes(boxes, uniprot, reads, { 'P1;P2': 'AB' })
    expect(s.get('1')?.map((x) => x.name)).toEqual(['AB'])
    expect(s.get('2')?.map((x) => [x.name, x.read.signf])).toEqual([['P3', false]])
    expect(s.has('3')).toBe(false)
  })
})
