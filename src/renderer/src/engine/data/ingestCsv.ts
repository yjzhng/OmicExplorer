/**
 * Reading an import's CSV text: parsing it into rows (BOM stripped), telling a wide data file
 * from a long one, coercing cells to numbers (a measured value's 0 read as missing), and every
 * data value as it arrived.
 */
import Papa from 'papaparse'

export type Row = Record<string, string>

const BOM = /^\uFEFF/

/** Parse CSV text into row objects, stripping a leading BOM. */
export function parseCsv(text: string): { rows: Row[]; fields: string[] } {
  const clean = text.replace(BOM, '')
  const res = Papa.parse<Row>(clean, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.replace(BOM, '').trim()
  })
  return { rows: res.data, fields: (res.meta.fields ?? []).map((f) => f.replace(BOM, '').trim()) }
}

/** Wide or long, from the data file's columns: a long file carries a `value` column beside a
 *  `sample` column; anything else is a wide matrix. A legacy `_wide` /
 *  `_long` filename stem still decides outright, so older projects read as before. */
export function detectFormat(filename: string, fields: string[]): 'wide' | 'long' {
  const stem = filename.replace(/\.[^.]+$/, '')
  if (stem.endsWith('_wide')) return 'wide'
  if (stem.endsWith('_long')) return 'long'
  return fields.includes('sample') && fields.includes('value') ? 'long' : 'wide'
}

/** Coerce a cell to a finite number, or null for blank/non-numeric. */
export function num(v: string | undefined | null): number | null {
  if (v == null) return null
  const s = String(v).trim()
  if (s === '') return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

/** A MEASURED value: as `num`, but 0 is missing too. Search engines write an unquantified protein
 *  as 0 (MaxQuant LFQ) as often as blank / NA / NaN, and all of them mean "not measured" — read as
 *  a real 0 it would count as present in the clean-up, escape imputation, and become −∞ on a log.
 *  Measured values only: a samplesheet's dose 0 (the vehicle) is a real 0. */
export function measured(v: string | undefined | null): number | null {
  const n = num(v)
  return n === 0 ? null : n
}

/** Every numeric data value in a parsed data file, as it arrived: a wide file's sample columns
 *  (all but the first, the id), or a long file's `value` column. */
export function arrivedValues(
  fmt: ReturnType<typeof detectFormat>,
  fields: string[],
  rows: Row[]
): number[] {
  const out: number[] = []
  const cols = fmt === 'wide' ? fields.slice(1) : ['value']
  for (const r of rows)
    for (const c of cols) {
      const n = measured(r[c])
      if (n != null) out.push(n)
    }
  return out
}
