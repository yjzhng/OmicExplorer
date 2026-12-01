import { describe, expect, it } from 'vitest'
import type { StandardizeResult } from '../../engine'
import { defaultValues, mergeConditionError, type MergeInput } from './inputs'

const input = (extra?: Record<string, string>): MergeInput => ({
  id: 'a',
  title: 'A',
  fallback: 'A',
  value: 'A',
  std: { samples: [{ cmpd: 'x', rep: 1, ...(extra ? { extra } : null) }] } as StandardizeResult
})

describe("a Merge's condition name", () => {
  it('takes a free lowercase name', () => {
    expect(mergeConditionError('dataset', [input()])).toBeNull()
  })
  it('refuses a blank, reserved or malformed name', () => {
    expect(mergeConditionError('', [input()])).toMatch(/Name the condition/)
    expect(mergeConditionError('dose', [input()])).toMatch(/reserved/)
    expect(mergeConditionError('Run 1', [input()])).toMatch(/lowercase/)
  })
  it('refuses a condition an input already has', () => {
    expect(mergeConditionError('dataset', [input({ dataset: 'old' })])).toMatch(/already has/)
  })
})

describe("a Merge input's default value", () => {
  it('is what differs between the names, by whole words', () => {
    expect(defaultValues(['Clean data 4171', 'Clean data 4345'])).toEqual(['4171', '4345'])
    expect(defaultValues(['4171', '4345'])).toEqual(['4171', '4345'])
    expect(defaultValues(['HeLa_DrugA_rep1_clean', 'HeLa_DrugA_rep2_clean'])).toEqual([
      'rep1',
      'rep2'
    ])
    expect(defaultValues(['run A 6h', 'run B long 6h'])).toEqual(['A', 'B long'])
  })
  it('falls back to the whole name, numbered where the names are alike', () => {
    expect(defaultValues(['Clean data', 'Clean data'])).toEqual([
      'Clean data (1)',
      'Clean data (2)'
    ])
    // one name is the other's start: nothing left of it — the whole names
    expect(defaultValues(['Clean data', 'Clean data 2'])).toEqual(['Clean data', 'Clean data 2'])
  })
})
