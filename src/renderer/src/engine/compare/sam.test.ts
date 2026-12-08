import { describe, expect, it } from 'vitest'

import { runCompare } from './compareExplicit'
import { BATCH_COND } from '../data/batch'
import { sampleLabel } from '../data/sampleLabel'
import { samBoundary, samTest, type SamValue } from './sam'
import { buildVolcano } from '../plot/volcano'
import { classifyCompareRow } from '../curves/curveRelevance'
import { DEFAULT_THRESHOLD, studentTTwoSided } from '../stats/stats'
import type { ConditionKey, StandardRow } from '../types'

/** A seeded normal draw, for reproducible noise. */
function gaussian(seed: number): () => number {
  let a = seed >>> 0
  const u = (): number => {
    a = (a * 1103515245 + 12345) % 2147483648
    return (a + 1) / 2147483649
  }
  return () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u())
}

const values = (gene: string, side: string, xs: number[]): SamValue[] =>
  xs.map((value, i) => ({ uniqID: gene, sample: `${side}${i}`, value }))

describe('samTest', () => {
  it('computes d = Δ / (s + s0) with the pooled standard error, and its pooled t p-value', () => {
    // num 1,2,3 (mean 2), den 0,1,2 (mean 1): pooled var = (2 + 2)/4 = 1, s = √(2/3).
    const res = samTest(values('g', 'n', [1, 2, 3]), values('g', 'd', [0, 1, 2]), {
      s0: 0.1,
      permutations: 100
    }).get('g')!
    const s = Math.sqrt(2 / 3)
    expect(res.d).toBeCloseTo(1 / (s + 0.1), 10)
    expect(res.df).toBe(4)
    expect(res.pVal).toBeCloseTo(studentTTwoSided(1 / s, 4), 10)
  })

  it('separates planted changes from noise in its q-values', () => {
    const z = gaussian(7)
    const num: SamValue[] = []
    const den: SamValue[] = []
    for (let g = 0; g < 400; g++) {
      const shift = g < 20 ? 2 : 0 // 20 truly changed genes
      num.push(
        ...values(
          `g${g}`,
          'n',
          [0, 1, 2, 3].map(() => shift + 0.3 * z())
        )
      )
      den.push(
        ...values(
          `g${g}`,
          'd',
          [0, 1, 2, 3].map(() => 0.3 * z())
        )
      )
    }
    const res = samTest(num, den, { s0: 0.1, permutations: 250 })
    const q = (g: number): number => res.get(`g${g}`)!.q
    for (let g = 0; g < 20; g++) expect(q(g)).toBeLessThan(0.05)
    const nullCalled = Array.from({ length: 380 }, (_, i) => q(i + 20)).filter((x) => x < 0.05)
    expect(nullCalled.length).toBeLessThan(5)
    // q never falls as |d| falls.
    const byD = [...res.values()].sort((a, b) => Math.abs(b.d) - Math.abs(a.d))
    for (let i = 1; i < byD.length; i++) expect(byD[i].q).toBeGreaterThanOrEqual(byD[i - 1].q)
  })

  it('scores incomplete genes without letting them change complete-case calibration', () => {
    const num = values('a', 'n', [1, 2, 3])
    const den = values('a', 'd', [0, 1, 2])
    const opts = { s0: 0.1, permutations: 50 }
    const complete = samTest(num, den, opts)
    expect(complete.has('a')).toBe(true)
    const mixed = samTest(
      [...num, ...values('b', 'n', [4, 5]), ...values('c', 'n', [1, 2, 3])],
      [...den, ...values('b', 'd', [0, 1, 2]), ...values('c', 'd', [0, 1, NaN])],
      opts
    )
    expect(mixed.get('a')).toEqual(complete.get('a'))
    expect(mixed.get('b')).toMatchObject({ incomplete: true, df: 3, q: complete.get('a')!.q })
    expect(mixed.get('c')).toMatchObject({ incomplete: true })
  })

  it('excludes the reversed observed split from the two-sided null', () => {
    const num = values('g', 'n', [4, 5])
    const den = values('g', 'd', [0, 1])

    // The only two distinct mixed splits both have smaller |d| than the observed split.
    const repeated = samTest(num, den, { s0: 0.1, permutations: 250 }).get('g')!
    const sampled = samTest(num, den, { s0: 0.1, permutations: 1 }).get('g')!
    expect(repeated.q).toBe(0)
    expect(sampled.q).toBe(0)
    expect(samTest(den, num, { s0: 0.1, permutations: 250 }).get('g')!.q).toBe(repeated.q)
  })

  it('shuffles labels within groups without changing the observed test', () => {
    const num = values('g', 'n', [4, 1]).map((v, i) => ({ ...v, group: String(i) }))
    const den = values('g', 'd', [3, 0]).map((v, i) => ({ ...v, group: String(i) }))
    const opts = { s0: 0.1, permutations: 250 }
    const unrestricted = samTest(num, den, opts).get('g')!
    const grouped = samTest(num, den, { ...opts, byGroup: true }).get('g')!
    // The grouped null can't split the high and low pairs onto opposite sides.
    expect(unrestricted.q).toBeGreaterThan(0)
    expect(grouped).toEqual({ ...unrestricted, q: 0 })
    expect(samTest(num, den, { ...opts, byGroup: false }).get('g')).toEqual(unrestricted)
  })

  it('does not report permutation significance when no group can exchange labels', () => {
    const num = values('g', 'n', [4, 5]).map((v) => ({ ...v, group: 'treated' }))
    const den = values('g', 'd', [0, 1]).map((v) => ({ ...v, group: 'control' }))
    const result = samTest(num, den, { s0: 0.1, permutations: 250, byGroup: true }).get('g')!
    expect(result.pVal).toBeLessThan(0.05)
    expect(result.q).toBeNaN()
  })
})

describe('samBoundary', () => {
  it('passes through a gene sitting exactly at the cutoff', () => {
    const s0 = 0.1
    const df = 6
    for (const [fc, s] of [
      [1, 0.3],
      [2.5, 0.8],
      [0.4, 0.05]
    ]) {
      const c = fc / (s + s0) // this gene's |d| — use it as the cutoff
      expect(samBoundary(fc, c, s0, df)).toBeCloseTo(-Math.log10(studentTTwoSided(fc / s, df)), 8)
    }
    expect(samBoundary(0.1, 2, 0.1, 6)).toBe(Infinity) // inside the wall |FC| ≤ c·s0
  })
})

describe('runCompare with SAM', () => {
  it('uses the full selected condition combination for permutation groups', () => {
    const rows: StandardRow[] = [
      { cmpd: 'drug', cell: 'A', time: 1, value: 32 },
      { cmpd: 'drug', cell: 'B', time: 2, value: 16 },
      { cmpd: 'dmso', cell: 'A', time: 2, value: 2 },
      { cmpd: 'dmso', cell: 'B', time: 1, value: 1 }
    ].map((r) => ({ ...r, uniqID: 'g', dose: null, rep: 1 }))
    const test = (groups: ConditionKey[], samBatches?: Record<string, string>) =>
      runCompare({
        rows,
        samBatches,
        num: { cmpd: ['drug'] },
        den: { cmpd: ['dmso'] },
        match: [],
        pool: ['cell', 'time'],
        activeConditions: ['cmpd', 'cell', 'time'],
        numericConditions: [],
        threshold: {
          ...DEFAULT_THRESHOLD,
          type: 'sam_fdr',
          samPermutationGroups: groups
        }
      }).rows[0]
    // Each single condition allows swaps; their combined values separate all four samples.
    expect(test(['cell']).pQ).not.toBeNull()
    expect(test(['time']).pQ).not.toBeNull()
    expect(test(['cell', 'time'])).toMatchObject({ pP: test(['cell']).pP, pQ: null, signf: false })
    expect(test([]).pQ).not.toBeNull()
    // Separately assigned upstream batches are equivalent to a condition carrying their labels.
    const batches = Object.fromEntries(rows.map((r) => [sampleLabel(r), String(r.time)]))
    expect(test([BATCH_COND], batches)).toEqual(test(['time']))
    expect(test(['cell', BATCH_COND], batches)).toEqual(test(['cell', 'time']))
  })

  it('reports the permutation q as pQ and calls from it', () => {
    const z = gaussian(3)
    const rows: StandardRow[] = []
    for (let g = 0; g < 200; g++)
      for (const [cmpd, shift] of [
        ['drug', g < 10 ? 1.5 : 0],
        ['dmso', 0]
      ] as const)
        for (let rep = 1; rep <= 4; rep++)
          rows.push({
            uniqID: `g${g}`,
            cell: '',
            cmpd,
            dose: null,
            time: null,
            rep,
            value: 2 ** (10 + shift + 0.2 * z())
          })
    const input = {
      rows,
      num: { cmpd: ['drug'] },
      den: { cmpd: ['dmso'] },
      match: [],
      activeConditions: ['cmpd'],
      numericConditions: [],
      threshold: { ...DEFAULT_THRESHOLD, type: 'sam_fdr' as const, statMin: -Math.log10(0.05) }
    }
    const res = runCompare(input)
    // Every planted change called; a 5% FDR allows the odd null gene just past the cutoff.
    const called = new Set(res.rows.filter((r) => r.signf).map((r) => r.uniqID))
    for (let g = 0; g < 10; g++) expect(called.has(`g${g}`)).toBe(true)
    expect(called.size - 10).toBeLessThanOrEqual(3)
    for (const r of res.rows) {
      expect(r.sam).toBeDefined()
      expect(r.signf).toBe((r.pQ ?? 0) >= -Math.log10(0.05))
    }

    const incomplete = {
      ...input,
      rows: rows.filter((r) => !(r.uniqID === 'g0' && r.cmpd === 'drug' && r.rep === 4))
    }
    const filtered = runCompare(incomplete).rows
    const unfiltered = runCompare({
      ...incomplete,
      threshold: { ...input.threshold, samCompleteCases: false }
    }).rows
    expect(filtered.map((r) => r.pQ)).toEqual(unfiltered.map((r) => r.pQ))
    expect(filtered.find((r) => r.uniqID === 'g0')).toMatchObject({
      signf: false,
      sam: { df: 5, incomplete: true }
    })
    expect(unfiltered.find((r) => r.uniqID === 'g0')?.signf).toBe(true)
    const at75 = runCompare({
      ...incomplete,
      threshold: { ...input.threshold, validFilter: true, validFilterPct: 75 }
    }).rows
    expect(at75).toEqual(unfiltered)

    // The volcano retains raw p even when an incomplete point is vetoed by the curve.
    const hit = unfiltered.find((r) => r.uniqID === 'g0')!
    const blocked = { ...hit, sam: { ...hit.sam!, rawPGate: 0 } }
    const t = { ...input.threshold, statType: 'pP' as const, samCompleteCases: false }
    const call = classifyCompareRow(blocked, t)
    expect(call.signf).toBe(false)
    expect(buildVolcano([{ ...blocked, ...call }], t).points[0]).toMatchObject({
      y: hit.pP,
      effect: 'none'
    })
  })
})
