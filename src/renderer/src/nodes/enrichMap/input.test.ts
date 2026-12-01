import { describe, expect, it } from 'vitest'
import type { EnrichData, EnrichTerm } from '../../engine'
import type { EnrichMapConfig } from '../../graph/config/enrich'
import { mapInput } from './input'
import { buildMap, termNodeId } from './layout'
import { bestColumnOrder } from './layoutSources'
import { mapSources } from './terms'

const term = (name: string, genes: string, pAdjust = 0.001): EnrichTerm => ({
  term: name,
  count: genes.length,
  setSize: 20,
  geneRatio: 0.1,
  bgRatio: 0.01,
  fold: 10,
  pValue: pAdjust,
  pAdjust,
  genes: genes.split(''),
  geneIds: genes.split('')
})
const data = (...up: EnrichTerm[]): EnrichData => ({ method: 'ora', up, down: [] })
const cfg: EnrichMapConfig = { method: 'ora', source: 'kegg', topTerms: 15 }

// KEGG and Reactome both file a pathway called "Apoptosis" under a category called "Metabolism"
// (contrived, so the same names meet), on the same genes; GO's term holds them too.
const ann = {
  a: {
    KEGG: 'Apoptosis',
    KEGG_cat: 'Metabolism',
    KEGG_grp: 'Cell death',
    Reactome: 'Apoptosis',
    Reactome_cat: 'Metabolism',
    Reactome_grp: 'Programmed cell death'
  }
}
const facet = {
  'ora|kegg': data(term('Apoptosis', 'abcd')),
  'ora|reactome': data(term('Apoptosis', 'abcde')),
  'ora|go': data(term('apoptotic process', 'abcd'))
}

describe('mapSources', () => {
  it('reads several picked sets in band order, else the one source resolved', () => {
    const present = ['go', 'kegg', 'reactome'] as const
    expect(mapSources({ ...cfg, sources: ['reactome', 'go', 'cog'] }, [...present])).toEqual([
      'go',
      'reactome'
    ])
    expect(mapSources({ ...cfg, sources: [] }, [...present])).toEqual(['kegg'])
    expect(mapSources({ source: 'cog' }, [...present])).toEqual(['go'])
  })
})

describe('mapInput with several term sets', () => {
  const built = mapInput({
    facet,
    method: 'ora',
    sources: ['go', 'kegg', 'reactome', 'cog'],
    cfg,
    modules: false,
    ann,
    cats: {}
  })!
  const g = buildMap(built.input)
  const at = (source: string, name: string) => g.nodes.get(termNodeId(`${source}\u0001${name}`))!

  it('draws a column of terms per set, headed by its name, coloured by set', () => {
    // COG has no enrichment here: no column
    expect(g.titles).toEqual(['GO', 'KEGG', 'Reactome'])
    expect(g.columns).toBe(3)
    expect(built.groupOrder).toEqual(['GO', 'KEGG', 'Reactome'])
    expect(at('go', 'apoptotic process').col).toBe(0)
    expect(at('kegg', 'Apoptosis').col).toBe(1)
    expect(at('reactome', 'Apoptosis').col).toBe(2)
    expect(at('kegg', 'Apoptosis').top).toBe('KEGG')
    expect([...g.nodes.values()].every((n) => n.kind === 'term')).toBe(true)
  })

  it('keeps same-named terms of different sets apart', () => {
    const apoptosis = [...g.nodes.values()].filter((n) => n.label === 'Apoptosis')
    expect(apoptosis.map((n) => n.term!.source).sort()).toEqual(['kegg', 'reactome'])
  })

  it('runs a ribbon of the shared genes between neighbouring columns only', () => {
    const ends = g.links.map((l) => [l.source, l.target, l.genes.join('')])
    expect(ends).toEqual([
      [at('go', 'apoptotic process').id, at('kegg', 'Apoptosis').id, 'abcd'],
      [at('kegg', 'Apoptosis').id, at('reactome', 'Apoptosis').id, 'abcd']
    ])
    // the Reactome term's gene no KEGG term holds arrives by no ribbon
    expect(at('reactome', 'Apoptosis').genes).toHaveLength(5)
  })
})

describe('mapInput with several term sets and modules', () => {
  it('adds a column of modules gathering the sets\u2019 terms, ordered with the rest', () => {
    const g = buildMap(
      mapInput({
        facet,
        method: 'ora',
        sources: ['go', 'kegg', 'reactome'],
        cfg,
        modules: true,
        ann,
        cats: {}
      })!.input
    )
    expect(g.titles).toHaveLength(4)
    expect(g.titles).toContain('modules')
    const mods = [...g.nodes.values()].filter((n) => n.kind === 'module')
    expect(mods).toHaveLength(1)
    expect(mods[0].members!.map((t) => t.source).sort()).toEqual(['go', 'kegg', 'reactome'])
    expect(mods[0].genes.sort().join('')).toBe('abcde')
    // it joins its neighbours by shared genes, like any column
    expect(g.links.some((l) => l.source === mods[0].id || l.target === mods[0].id)).toBe(true)
  })
})

describe('mapInput with one term set', () => {
  it('is the plain map: the set’s own levels, its terms unkeyed', () => {
    const one = mapInput({
      facet,
      method: 'ora',
      sources: ['kegg'],
      cfg,
      modules: true,
      ann,
      cats: {}
    })!
    expect(one.input.levels).toEqual(['category', 'group'])
    expect(one.input.terms.every((t) => t.source === undefined)).toBe(true)
    expect(buildMap(one.input).nodes.has('L0:Metabolism')).toBe(true)
  })

  it('is null when the facet has no enrichment for the set', () => {
    expect(
      mapInput({ facet, method: 'gsea', sources: ['kegg'], cfg, modules: true, ann, cats: {} })
    ).toBeNull()
  })
})

describe('bestColumnOrder', () => {
  const sets: Record<string, string> = { A: 'abcdef', B: 'xy', C: 'abcdez' }
  const of = (s: string): Set<string> => new Set(sets[s].split(''))

  it('puts the sets sharing the most genes side by side', () => {
    const order = bestColumnOrder(['A', 'B', 'C'], of)
    expect(Math.abs(order.indexOf('A') - order.indexOf('C'))).toBe(1)
    // B shares one gene with C, none with A: it sits beside C
    expect(order).toEqual(['A', 'C', 'B'])
  })

  it('keeps the given order on ties, and two sets as given', () => {
    expect(bestColumnOrder(['A', 'B', 'C'], () => new Set(['g']))).toEqual(['A', 'B', 'C'])
    expect(bestColumnOrder(['B', 'A'], of)).toEqual(['B', 'A'])
  })
})
