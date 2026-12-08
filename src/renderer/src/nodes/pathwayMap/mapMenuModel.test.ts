import { describe, expect, it } from 'vitest'
import type { CatalogueMap } from './maps'
import { catKey, filterCounts, grpKey, levelsOf, menuRows } from './mapMenuModel'

const map = (
  id: string,
  name: string,
  cat: string | null,
  grp: string | undefined,
  measured: number,
  called: number,
  fdr?: number
): CatalogueMap => ({
  id,
  name,
  ...(cat ? { places: [{ cat, grp }] } : null),
  measured,
  called,
  ...(fdr != null ? { fdr } : null)
})

const CAT = [
  map('m1', 'Glycolysis', 'Metabolism', 'Carbohydrate', 9, 4, 0.003),
  map('m2', 'TCA cycle', 'Metabolism', 'Carbohydrate', 5, 0),
  map('m3', 'Fatty acid', 'Metabolism', 'Lipid', 0, 0),
  map('m4', 'Ribosome', 'Genetic Information Processing', 'Translation', 30, 2),
  map('m5', 'Loose', null, undefined, 1, 0)
]

describe('menuRows (the map catalogue, category › group › map)', () => {
  it('closed: each category with its tally, the unplaced last', () => {
    const rows = menuRows(CAT, { filter: 'all', open: new Set(), byNames: false })
    expect(rows.map((r) => (r.t === 'cat' ? [r.name, r.tally] : r.t))).toEqual([
      ['Metabolism', { maps: 3, enriched: 1, called: 1 }],
      ['Genetic Information Processing', { maps: 1, enriched: 0, called: 1 }],
      ['Other', { maps: 1, enriched: 0, called: 0 }]
    ])
  })

  it('open levels show their groups and maps; the filter drops maps and empty levels', () => {
    const open = new Set([catKey('Metabolism'), grpKey('Metabolism', 'Carbohydrate')])
    const all = menuRows(CAT, { filter: 'all', open, byNames: false })
    expect(all.map((r) => (r.t === 'map' ? r.m.id : r.name))).toEqual([
      'Metabolism',
      'Carbohydrate',
      'm1',
      'm2',
      'Lipid',
      'Genetic Information Processing',
      'Other'
    ])
    const called = menuRows(CAT, { filter: 'called', open, byNames: false })
    expect(called.map((r) => (r.t === 'map' ? r.m.id : r.name))).toEqual([
      'Metabolism',
      'Carbohydrate',
      'm1',
      'Genetic Information Processing'
    ])
  })

  it('searching lists the matching maps flat, with their place', () => {
    const rows = menuRows(CAT, { filter: 'all', open: new Set(), query: 'cycle', byNames: false })
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ t: 'map', path: 'Metabolism › Carbohydrate' })
  })

  it('counts each filter, and opens the levels holding a map', () => {
    expect(filterCounts(CAT)).toEqual({ all: 5, measured: 4, called: 2, enriched: 1 })
    expect(levelsOf(CAT[0])).toEqual([catKey('Metabolism'), grpKey('Metabolism', 'Carbohydrate')])
  })
})
