import { describe, expect, it } from 'vitest'

import { SPECS } from '../../nodes/specs'
import type { NodeKind } from '../types'
import type { MethodRow, MethodsInput } from './types'

const KINDS: NodeKind[] = ['load', 'subset', 'merge', 'contrast']

const describeOf = (kind: NodeKind, config: unknown, inputs?: MethodsInput[]): MethodRow[] => {
  const fn = SPECS[kind].methods
  if (!fn) throw new Error(`${kind} has no methods`)
  return fn(config, inputs)
}

/** A row's value by section and parameter. */
const value = (rows: MethodRow[], section: string, parameter: string): string | undefined =>
  rows.find((r) => r.section === section && r.parameter === parameter)?.value

describe('processing steps’ methods rows', () => {
  for (const kind of KINDS) {
    it(`${kind}: describes its default config`, () => {
      const rows = describeOf(kind, SPECS[kind].defaultConfig())
      expect(rows.length).toBeGreaterThan(0)
      for (const r of rows) expect(typeof r.value).toBe('string')
    })
    it(`${kind}: reads an empty (older) config without throwing`, () => {
      expect(() => describeOf(kind, {})).not.toThrow()
    })
  }

  it('load: a new tile is an interactive import with nothing picked', () => {
    const rows = describeOf('load', SPECS.load.defaultConfig())
    expect(value(rows, 'Import', 'import mode')).toBe('interactive')
    expect(value(rows, 'Input files', 'raw data')).toBe('none')
    expect(value(rows, 'Conditions', 'numeric')).toBe('dose, time')
  })

  it('load: files with their SHA-1, the import and the annotations’ provenance', () => {
    const manual = describeOf('load', {
      mode: 'manual',
      data: 'd.csv',
      samplesheet: 's.csv',
      db: null,
      numericConditions: ['temp'],
      readStamps: { data: { name: 'd.csv', size: 1, mtime: 1, hash: 'abc' } }
    })
    expect(value(manual, 'Input files', 'datamatrix SHA-1')).toBe('abc')
    expect(value(manual, 'Input files', 'samplesheet SHA-1')).toBeUndefined()
    expect(value(manual, 'Input files', 'metadata')).toBe('none')
    expect(value(manual, 'Conditions', 'numeric')).toBe('dose, time, temp')

    const rows = describeOf('load', {
      mode: 'interactive',
      data: null,
      samplesheet: null,
      db: null,
      matrix: 'pg.tsv',
      convertedFrom: { name: 'pg.tsv', size: 1, mtime: 1, hash: 'f00' },
      interactive: {
        columns: ['PG', 'Genes', 'Q', 's1', 's2', 's3'],
        roles: { PG: 'id', Genes: 'label', Q: 'filter', s1: 'sample', s2: 'sample', s3: 'sample' },
        conditions: {
          s1: { sample: 's1', cell: '', cmpd: 'A', dose: '1', time: '', rep: '1' },
          s2: { sample: 's2', cell: '', cmpd: 'A', dose: '2', time: '', rep: '1' },
          s3: { sample: 's3', include: false, cell: '', cmpd: 'A', dose: '3', time: '', rep: '1' }
        },
        filters: { Q: { max: 0.01 } },
        annotations: {
          source: 'uniprot',
          fields: ['proteinName', 'KEGG', 'KEGG_cat', 'KEGG_grp'],
          byId: {},
          taxon: 9606,
          provenance: {
            uniprot: { versions: ['2026_04'], from: '2026-12-01', to: '2026-12-03' },
            kegg: { versions: ['116.0'], from: '2026-12-03', to: '2026-12-03' }
          }
        }
      }
    })
    expect(value(rows, 'Input files', 'raw data SHA-1')).toBe('f00')
    expect(value(rows, 'Columns', 'ID column')).toBe('PG')
    expect(value(rows, 'Columns', 'samples')).toBe('2 of 3 sample columns')
    expect(value(rows, 'Columns', 'samples left out')).toBe('s3')
    expect(value(rows, 'Filtering', 'Q')).toBe('≤ 0.01')
    expect(value(rows, 'Conditions', 'conditions')).toBe('cmpd, dose')
    expect(value(rows, 'Annotations', 'fields')).toBe('Protein name, KEGG')
    expect(value(rows, 'Annotations', 'species taxon')).toBe('NCBI 9606')
    expect(value(rows, 'Annotations', 'UniProt release')).toBe('2026_04')
    expect(value(rows, 'Annotations', 'UniProt fetched')).toBe('2026-12-01 to 2026-12-03')
    expect(value(rows, 'Annotations', 'KEGG fetched')).toBe('2026-12-03')
  })

  it('subset: the default keeps everything', () => {
    const rows = describeOf('subset', SPECS.subset.defaultConfig())
    expect(value(rows, 'Subset', 'conditions')).toBe('all values kept')
    expect(value(rows, 'Subset', 'replicate')).toBe('all')
    expect(value(rows, 'Subset', 'samples left out')).toBe('none')
    const kept = describeOf('subset', { keep: { cmpd: ['A', 'B'] }, reps: ['1'] })
    expect(value(kept, 'Subset', 'cmpd')).toBe('A, B')
    expect(value(kept, 'Subset', 'replicate')).toBe('1')
  })

  it('merge: a new Merge compiles under "batch"; an older one pools', () => {
    const rows = describeOf('merge', SPECS.merge.defaultConfig())
    expect(value(rows, 'Datasets', 'merge mode')).toMatch(/^compile/)
    expect(value(rows, 'Datasets', 'condition name')).toBe('batch')
    expect(value(describeOf('merge', {}), 'Datasets', 'merge mode')).toMatch(/^pool/)
  })

  it('contrast: the default is a correlated fitted line with a 99% band', () => {
    const rows = describeOf('contrast', SPECS.contrast.defaultConfig())
    expect(value(rows, 'Contrast', 'source')).toBe('two groups within one dataset')
    expect(value(rows, 'Statistic', 'relationship')).toBe('correlated')
    expect(value(rows, 'Statistic', 'model')).toBe('linear correlation (fitted OLS line)')
    expect(value(rows, 'Statistic', 'prediction band')).toBe('99% (two-sided; 0.5% per side)')
    expect(value(rows, 'Statistic', 'prediction band (bottom)')).toBeUndefined()
  })

  it('contrast: an asymmetric band states both levels; independent its set cutoffs', () => {
    const asym = describeOf('contrast', {
      relationship: 'correlated',
      stat: { asymmetric: true, bandConfidence: 0.98, bandConfidenceDown: 0.9 }
    })
    expect(value(asym, 'Statistic', 'prediction band (top)')).toBe('98% (two-sided; 1% per side)')
    expect(value(asym, 'Statistic', 'prediction band (bottom)')).toBe(
      '90% (two-sided; 5% per side)'
    )
    const ind = describeOf('contrast', {
      relationship: 'independent',
      stat: { values: { value: { aUp: 1, aDown: null }, p: { bUp: 2, bDown: 1 } } }
    })
    expect(value(ind, 'Statistic', 'value: A (y-axis) top')).toBe('1')
    expect(value(ind, 'Statistic', 'value: A (y-axis) bottom')).toBe('none')
    expect(value(ind, 'Statistic', 'significance: B (x-axis) top')).toBe('p (or q) ≤ 0.01')
    expect(value(ind, 'Statistic', 'significance: B (x-axis) bottom')).toBeUndefined()
  })

  it('contrast: names the inputs it compares, as the run picks them among those wired', () => {
    const inputs = [
      { id: 'tile-3', name: 'Drug A' },
      { id: 'tile-4', name: 'Drug B' },
      { id: 'tile-5', name: 'Drug C' }
    ]
    const pair = describeOf(
      'contrast',
      { source: 'pair', pairA: 'tile-5', pairB: 'tile-3' },
      inputs
    )
    expect(value(pair, 'Contrast', 'dataset A (y-axis)')).toBe('Drug C')
    expect(value(pair, 'Contrast', 'dataset B (x-axis)')).toBe('Drug A')
    // a pick no longer wired: the first two that are, in wiring order
    const fallback = describeOf('contrast', { source: 'pair', pairA: 'gone' }, inputs)
    expect(value(fallback, 'Contrast', 'dataset A (y-axis)')).toBe('Drug A')
    expect(value(fallback, 'Contrast', 'dataset B (x-axis)')).toBe('Drug B')
    const select = describeOf('contrast', { source: 'select', selectFrom: 'tile-4' }, inputs)
    expect(value(select, 'Contrast', 'groups taken from')).toBe('Drug B')
    // one input: the step's Input line names it already
    const one = describeOf('contrast', { source: 'select' }, inputs.slice(0, 1))
    expect(value(one, 'Contrast', 'groups taken from')).toBeUndefined()
  })
})
