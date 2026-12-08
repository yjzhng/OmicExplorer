import { beforeAll, describe, expect, it } from 'vitest'
import type { Kgml } from './kgml'

// text is measured on a canvas; without one, by length
beforeAll(() => {
  ;(globalThis as { document?: unknown }).document ??= {
    createElement: () => ({ getContext: () => null })
  }
})

const gene = (id: string, label: string, x: number, y: number) => ({
  id,
  kind: 'gene' as const,
  names: [`hsa:${id}`],
  label,
  box: { x, y, w: 46, h: 17 }
})
const kgml: Kgml = {
  title: 't',
  entries: [
    gene('1', 'A', 100, 50),
    gene('2', 'B', 300, 50),
    gene('5', 'C', 600, 300),
    gene('7', 'D', 300, 200),
    {
      id: '6',
      kind: 'group',
      names: [],
      label: '',
      components: ['7'],
      box: { x: 300, y: 200, w: 60, h: 30 }
    }
  ],
  relations: [
    { from: '1', to: '2', subtypes: ['activation'] },
    { from: '6', to: '5', subtypes: ['activation'] }
  ],
  reactions: []
}

describe('the pathway map’s hover', () => {
  it('a box lights itself, the boxes it’s joined to and the edges between — not the rest', async () => {
    const { placeKegg } = await import('./placed')
    const { pathFigure } = await import('./figure')
    const { graph, layout } = placeKegg(kgml, {}, 800)
    const fig = pathFigure({
      graph,
      layout,
      stripes: new Map(),
      compounds: {},
      palette: { id: 'RdBu' } as never,
      end: 4,
      mode: 'light'
    })
    const edge = (from: string, to: string) =>
      `e:${graph.edges.findIndex((e) => e.from === from && e.to === to)}`
    const a = fig.hover!.lit.get('pw:e:1')!
    expect([...a].sort()).toEqual([edge('e:1', 'e:2'), 'n:e:1', 'n:e:2'].sort())
    // a box inside a complex's outline is the complex too: its edge, and what's at the other end
    const d = fig.hover!.lit.get('pw:e:7')!
    expect(d.has('n:e:6')).toBe(true)
    expect(d.has(edge('e:6', 'e:5'))).toBe(true)
    expect(d.has('n:e:5')).toBe(true)
    expect(d.has('n:e:1')).toBe(false)
    // every shape and annotation keyed, in the layout's order
    expect(fig.hover!.shapes.length).toBe((fig.layout.shapes as unknown[]).length)
    expect(fig.hover!.annotations.length).toBe((fig.layout.annotations as unknown[]).length)
  })
})
