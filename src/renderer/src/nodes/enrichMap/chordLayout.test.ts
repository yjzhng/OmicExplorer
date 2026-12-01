import { describe, expect, it } from 'vitest'
import { chordLayout } from './chordLayout'
import type { MapInput, MapTermIn } from './layout'

const t = (term: string, genes: string, source: string, category: string, p = 0.01): MapTermIn => ({
  term,
  genes: genes.split(''),
  pAdjust: p,
  direction: 'up',
  source,
  category
})
const TAU = 2 * Math.PI

describe('chordLayout', () => {
  const input: MapInput = {
    terms: [
      t('apoptotic process', 'abcd', 'go', 'GO'),
      t('cell death', 'abcdef', 'go', 'GO'),
      t('Apoptosis', 'abcx', 'kegg', 'KEGG'),
      t('Apoptosis', 'cdy', 'reactome', 'Reactome')
    ],
    levels: [],
    paths: new Map(),
    sourceColumns: [
      { source: 'go', name: 'GO' },
      { source: 'kegg', name: 'KEGG' },
      { source: 'reactome', name: 'Reactome' }
    ]
  }
  const g = chordLayout(input, ['GO', 'KEGG', 'Reactome'])

  it('groups the arcs by set in order, as long as their genes, round one circle', () => {
    expect(g.groups.map((x) => x.name)).toEqual(['GO', 'KEGG', 'Reactome'])
    const len = (id: string): number => {
      const a = g.arcs.find((x) => x.id === id)!
      return a.a1 - a.a0
    }
    expect(len('go\u0001cell death') / len('go\u0001apoptotic process')).toBeCloseTo(6 / 4)
    expect(g.groups[2].a1).toBeLessThanOrEqual(TAU)
    for (let i = 1; i < g.arcs.length; i++) expect(g.arcs[i].a0).toBeGreaterThan(g.arcs[i - 1].a1)
  })

  it('joins every pair of terms of different sets sharing genes — not terms of one set', () => {
    const pairs = g.chords.map((c) => `${c.a}|${c.b}|${c.genes.join('')}`).sort()
    expect(pairs).toEqual(
      [
        'go\u0001apoptotic process|kegg\u0001Apoptosis|abc',
        'go\u0001apoptotic process|reactome\u0001Apoptosis|cd',
        'go\u0001cell death|kegg\u0001Apoptosis|abc',
        'go\u0001cell death|reactome\u0001Apoptosis|cd',
        'kegg\u0001Apoptosis|reactome\u0001Apoptosis|c'
      ].sort()
    )
  })

  it('keeps each chord end on its arc, the ends side by side, thinned when they hold too much', () => {
    for (const arc of g.arcs) {
      const ends = g.chords
        .flatMap((c) => [c.a === arc.id ? c.aEnd : null, c.b === arc.id ? c.bEnd : null])
        .filter((e) => e !== null)
        .sort((x, y) => x.a0 - y.a0)
      for (const e of ends) {
        expect(e.a0).toBeGreaterThanOrEqual(arc.a0 - 1e-9)
        expect(e.a1).toBeLessThanOrEqual(arc.a1 + 1e-9)
      }
      for (let i = 1; i < ends.length; i++) expect(ends[i].a0).toBeCloseTo(ends[i - 1].a1)
    }
  })

  it('with one set, joins any two of its terms and groups them by their category', () => {
    const one = chordLayout(
      {
        terms: [
          { ...t('A', 'ab', '', 'Metabolism'), source: undefined },
          { ...t('B', 'bc', '', 'Signalling'), source: undefined }
        ],
        levels: [],
        paths: new Map()
      },
      ['Signalling', 'Metabolism']
    )
    expect(one.groups.map((x) => x.name)).toEqual(['Signalling', 'Metabolism'])
    expect(one.chords.map((c) => c.genes)).toEqual([['b']])
  })
})
