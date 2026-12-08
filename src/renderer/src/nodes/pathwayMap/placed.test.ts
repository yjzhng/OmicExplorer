import { beforeAll, describe, expect, it } from 'vitest'
import type { Kgml } from './kgml'

// text is measured on a canvas; without one, by length
beforeAll(() => {
  ;(globalThis as { document?: unknown }).document ??= {
    createElement: () => ({ getContext: () => null })
  }
})

const kgml: Kgml = {
  title: 't',
  entries: [
    { id: '1', kind: 'gene', names: ['hsa:1'], label: 'A', box: { x: 100, y: 50, w: 46, h: 17 } },
    { id: '2', kind: 'gene', names: ['hsa:1'], label: 'A', box: { x: 300, y: 50, w: 46, h: 17 } },
    {
      id: '3',
      kind: 'compound',
      names: ['cpd:C1'],
      label: 'C1',
      box: { x: 200, y: 150, w: 8, h: 8 }
    },
    { id: '4', kind: 'map', names: ['path:x'], label: 'TITLE:t', box: { x: 0, y: 0, w: 9, h: 9 } }
  ],
  relations: [{ from: '1', to: '2', subtypes: ['inhibition'] }],
  reactions: []
}

describe('placeKegg', () => {
  it('keeps every entry where KEGG draws it (a molecule drawn twice is two boxes), the title out', async () => {
    const { placeKegg } = await import('./placed')
    const { graph, layout } = placeKegg(kgml, { 'cpd:C1': 'glucose' }, 800)
    expect(graph.nodes.map((n) => n.id)).toEqual(['e:1', 'e:2', 'e:3'])
    // from the map's top left: the leftmost box's left edge, the topmost's top
    expect(layout.laid.pos.get('e:1')).toEqual({ x: 23, y: 8.5 })
    expect(layout.labels.get('e:3')).toBe('glucose')
    expect(layout.placed).toBe(true)
  })

  it('runs an edge from box edge to box edge', async () => {
    const { placeKegg } = await import('./placed')
    const { graph, layout } = placeKegg(kgml, {}, 800)
    expect(graph.edges).toEqual([{ from: 'e:1', to: 'e:2', kind: 'inhibit', dashed: false }])
    const [a, b] = layout.laid.paths[0]
    expect([a.x, b.x]).toEqual([23 + 23, 223 - 23])
  })
})
