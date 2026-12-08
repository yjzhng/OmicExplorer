import { describe, expect, it } from 'vitest'
import { buildGraph } from './graph'
import type { Kgml } from './kgml'

const gene = (id: string, names: string[], label: string) => ({
  id,
  kind: 'gene' as const,
  names,
  label
})

describe('buildGraph', () => {
  it('draws a molecule once however often KEGG does, its interactions on it', () => {
    // the cell adhesion map's way: the same pair in two cell types
    const k: Kgml = {
      title: 't',
      entries: [
        gene('1', ['hsa:1'], 'A'),
        gene('2', ['hsa:2'], 'B'),
        gene('3', ['hsa:1'], 'A'),
        gene('4', ['hsa:2'], 'B')
      ],
      relations: [
        { from: '1', to: '2', subtypes: ['binding/association'] },
        { from: '3', to: '4', subtypes: ['binding/association'] }
      ],
      reactions: []
    }
    const g = buildGraph(k)
    expect(g.nodes.map((n) => n.label)).toEqual(['A', 'B'])
    expect(g.edges).toEqual([{ from: 'g:hsa:1', to: 'g:hsa:2', kind: 'bind', dashed: false }])
  })

  it('a complex is one node; a member only in it is not drawn again; edge looks from subtypes', () => {
    const k: Kgml = {
      title: 't',
      entries: [
        gene('1', ['hsa:1'], 'A'),
        gene('2', ['hsa:2'], 'B'),
        gene('3', ['hsa:3'], 'C'),
        { id: '9', kind: 'group', names: [], label: '', components: ['1', '2'] }
      ],
      relations: [
        { from: '9', to: '3', subtypes: ['inhibition', 'phosphorylation'] },
        { from: '3', to: '9', subtypes: ['indirect effect'] }
      ],
      reactions: []
    }
    const g = buildGraph(k)
    expect(g.nodes.map((n) => [n.kind, n.label, n.names])).toEqual([
      ['gene', 'C', ['hsa:3']],
      ['group', 'A·B', ['hsa:1', 'hsa:2']]
    ])
    expect(g.edges.map((e) => [e.kind, e.dashed, e.mark])).toEqual([
      ['inhibit', false, '+p'],
      ['activate', true, undefined]
    ])
  })

  it('a reaction runs substrate → enzyme → product; compounds only where linked', () => {
    const k: Kgml = {
      title: 't',
      entries: [
        gene('1', ['hsa:1'], 'E'),
        { id: '2', kind: 'compound', names: ['cpd:C1'], label: 'C1' },
        { id: '3', kind: 'compound', names: ['cpd:C2'], label: 'C2' },
        { id: '4', kind: 'compound', names: ['cpd:C3'], label: 'C3' }
      ],
      relations: [{ from: '1', to: '1', subtypes: ['compound'] }],
      reactions: [{ enzymes: ['1'], substrates: ['2'], products: ['3'], reversible: false }]
    }
    const g = buildGraph(k)
    expect(g.nodes.map((n) => n.id).sort()).toEqual(['c:cpd:C1', 'c:cpd:C2', 'g:hsa:1'])
    expect(g.edges.map((e) => `${e.from}>${e.to}`)).toEqual([
      'c:cpd:C1>g:hsa:1',
      'g:hsa:1>c:cpd:C2'
    ])
  })
})
