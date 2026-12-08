import { describe, expect, it } from 'vitest'

import type { ContrastResultRow } from '../compare/contrast'
import { numericConds } from '../types'
import { buildContrastBar, contrastBarAxes, contrastBarAxis } from './geneBar'

const row = (time: number, FC1: number, FC2: number, reps?: [number[], number[]]) =>
  ({
    uniqID: 'g1',
    cell: 'c',
    cmpd: '',
    dose: null,
    time,
    FC1,
    FC2,
    FC1err: 0.5,
    FC2err: 0.25,
    FC1reps: reps?.[0],
    FC2reps: reps?.[1]
  }) as unknown as ContrastResultRow

describe('buildContrastBar', () => {
  const bar = buildContrastBar(
    [row(24, 2, 1), row(6, 1, 3, [[0, 2], [3]])],
    ['time'],
    numericConds(),
    ['drug A', 'drug B']
  )
  it('a slot per context, in order; the two sides its series', () => {
    expect(bar.conds).toEqual(['time 6', 'time 24'])
    expect(bar.genes.map((g) => g.label)).toEqual(['drug A', 'drug B'])
    expect(bar.bars.map((b) => [b.uniqID, b.cond, b.mean])).toEqual([
      ['A', 'time 6', 1],
      ['A', 'time 24', 2],
      ['B', 'time 6', 3],
      ['B', 'time 24', 1]
    ])
  })
  it('error bars: the replicates’ spread, else the side’s own error', () => {
    const at = (g: string, c: string) => bar.bars.find((b) => b.uniqID === g && b.cond === c)!
    expect(at('A', 'time 6').errUp).toBeCloseTo(Math.SQRT2)
    expect(at('A', 'time 6').values).toEqual([0, 2])
    expect(at('B', 'time 6').errUp).toBe(0.25)
    expect(at('A', 'time 24').errUp).toBe(0.5)
  })
  it('no context condition: one slot', () => {
    expect(buildContrastBar([row(6, 1, 2)], [], numericConds(), ['A', 'B']).conds).toEqual(['all'])
  })
})

describe('contrastBarAxis', () => {
  const ctx = [
    { cell: 'A', cmpd: '', dose: null, time: 6 },
    { cell: 'B', cmpd: '', dose: null, time: 6 },
    { cell: 'A', cmpd: '', dose: null, time: 24 }
  ]
  it('offers the conditions the contexts differ by', () => {
    expect(contrastBarAxes(ctx)).toEqual(['cell', 'time'])
  })
  it('defaults to a numeric one, keeps a valid pick, drops one they do not differ by', () => {
    expect(contrastBarAxis(ctx, numericConds())).toBe('time')
    expect(contrastBarAxis(ctx, numericConds(), 'cell')).toBe('cell')
    expect(contrastBarAxis(ctx, numericConds(), 'dose')).toBe('time')
  })
  it('none when the contexts are one', () => {
    expect(contrastBarAxis([ctx[0]], numericConds())).toBeUndefined()
  })
})
