import { describe, expect, it } from 'vitest'

import { rowsOfGene } from './geneIndex'
import { attachLazyRows, rowsTable } from './lazyRows'
import { encodeTable } from './wire'

const make = (n: number): { uniqID: string; v: number }[] =>
  Array.from({ length: n }, (_, i) => ({ uniqID: `g${i % 3}`, v: i }))

describe('rowsOfGene', () => {
  it("a gene's rows in order; the same list again; none for an absent gene", () => {
    const rows = make(9)
    const g1 = rowsOfGene(rows, 'g1')
    expect(g1.map((r) => r.v)).toEqual([1, 4, 7])
    expect(rowsOfGene(rows, 'g1')).toBe(g1)
    expect(g1[0]).toBe(rows[1])
    expect(rowsOfGene(rows, 'nope')).toEqual([])
  })
  it('a columnar array: indexed from its id column, the same rows as a scan', () => {
    const holder: { rows: { uniqID: string; v: number }[] } = { rows: [] }
    attachLazyRows(holder, encodeTable(make(3000), []))
    expect(rowsTable(holder.rows)).toBeDefined()
    const got = rowsOfGene(holder.rows, 'g2')
    expect(got).toEqual(holder.rows.filter((r) => r.uniqID === 'g2'))
    expect(got).toHaveLength(1000)
  })
})
