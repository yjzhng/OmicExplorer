/**
 * One gene's rows of a row array — a result's, a facet's — off an index of the array by gene, made
 * in one pass the first time a gene is asked for and kept with the array: paging genes reads a list
 * instead of scanning every row each time. A columnar array (lazyRows) is indexed from its id
 * column, so only the gene's own rows are built.
 *
 * Row arrays don't change once made (a result's, or a facet's from plotCache), which is what makes
 * keeping the index by the array right; the lists handed out are shared, so read them only.
 */
import { rowsTable } from './lazyRows'
import { tableColumn } from './wire'

interface GeneIndex {
  /** each gene's row positions, ascending */
  at: Map<string, number[]>
  /** each gene's rows, as asked for */
  rows: Map<string, unknown[]>
}

const indexes = new WeakMap<readonly object[], GeneIndex>()
const NONE: never[] = []

function indexOf(rows: readonly { uniqID: string }[]): GeneIndex {
  let ix = indexes.get(rows)
  if (ix) return ix
  const at = new Map<string, number[]>()
  const t = rowsTable(rows)
  const col = t && tableColumn(t, 'uniqID')
  const idAt = col ? (i: number): string => String(col(i)) : (i: number): string => rows[i].uniqID
  for (let i = 0; i < rows.length; i++) {
    const id = idAt(i)
    const list = at.get(id)
    if (list) list.push(i)
    else at.set(id, [i])
  }
  indexes.set(rows, (ix = { at, rows: new Map() }))
  return ix
}

/** `gene`'s rows of `rows`, in their order (none: an empty list). The same list each time. */
export function rowsOfGene<T extends { uniqID: string }>(rows: readonly T[], gene: string): T[] {
  const ix = indexOf(rows)
  let got = ix.rows.get(gene) as T[] | undefined
  if (!got) {
    const at = ix.at.get(gene)
    if (!at) return NONE
    got = at.map((i) => rows[i])
    ix.rows.set(gene, got)
  }
  return got
}
