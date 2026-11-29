/**
 * The samplesheet: reading it (lowercase headers, `strain` as `cell`), each sample's conditions,
 * the custom conditions it carries, and the problems that block an import (a condition left empty
 * for some samples, a dose or time that isn't a number) with their messages.
 */
import { type SampleConds, validCondName } from '../types'
import { detectFormat, num, parseCsv, type Row } from './ingestCsv'

/** A samplesheet row's conditions, read as the run reads them (dose and time as numbers). */
export function sheetConds(r: Row, customConds: string[]): SampleConds {
  return {
    sample: String(r.sample ?? ''),
    cell: r.cell ?? '',
    cmpd: r.cmpd ?? '',
    dose: num(r.dose),
    time: num(r.time),
    rep: num(r.rep),
    extra: Object.fromEntries(customConds.map((c) => [c, String(r[c] ?? '').trim()]))
  }
}

/** The samples a samplesheet lists, with their conditions — what a Subset off Load data picks
 *  values from, before any run. Custom conditions as Clean data reads them: those declared, else
 *  auto-detected. */
export function sheetSamples(samplesheetText: string, customConditions?: string[]): SampleConds[] {
  const ss = readSamplesheet(samplesheetText)
  const customConds = (
    customConditions?.map((n) => n.trim().toLowerCase()).filter(validCondName) ??
    detectCustomConditions(ss)
  ).filter((n) => ss.some((r) => String(r[n] ?? '').trim() !== ''))
  return ss.filter((r) => r.sample != null).map((r) => sheetConds(r, customConds))
}

/** Read the samplesheet: lowercase headers; its `sample` column names each sample.
 *  `strain` (the pre-rename name of the `cell` condition) is accepted as an alias so older
 *  samplesheets keep working; `cell` wins when both are present. */
export function readSamplesheet(text: string): Row[] {
  const { rows, fields } = parseCsv(text)
  if (!fields.some((f) => f.toLowerCase() === 'sample'))
    throw new Error("Samplesheet: needs a 'sample' column naming each sample.")
  return rows.map((r) => {
    const lower: Row = {}
    for (const [k, v] of Object.entries(r)) lower[k.trim().toLowerCase()] = v
    if (lower.cell == null && lower.strain != null) lower.cell = lower.strain
    return lower
  })
}

/** A samplesheet problem that blocks an import: a condition in use left empty for some samples,
 *  or a dose / time that isn't a number. */
export interface SheetIssue {
  field: string
  kind: 'empty' | 'notNumber'
  /** notNumber: the offending values, each with the samples carrying it */
  values: Array<{ value: string; samples: string[] }>
  /** empty: the samples missing it */
  samples: string[]
}

/** The condition fields every sample must fill once any sample uses them (rep may stay empty —
 *  it's numbered automatically). */
const SHEET_FIELDS = ['cell', 'cmpd', 'dose', 'time'] as const
/** Dose and time must be numbers (a vehicle's dose is 0, not its name). */
const NUMERIC_FIELDS = new Set<string>(['dose', 'time'])

/**
 * What blocks a samplesheet, for the import's gate and the run's error alike: every condition in
 * use — cell, cmpd, dose, time and the custom ones, wherever ANY sample has a value — must have a
 * value for every sample, and dose, time and the custom ones declared numeric (`numeric`) must be
 * numbers. A condition no sample uses is simply absent, and fine. `rows` are the included samples, keyed by field name (custom ones by theirs).
 */
export function samplesheetIssues(
  rows: Array<{ sample: string } & Record<string, unknown>>,
  custom: string[] = [],
  /** the custom conditions declared numeric: their values must be numbers, as dose and time */
  numeric: string[] = []
): SheetIssue[] {
  const text = (v: unknown): string => (v == null ? '' : String(v).trim())
  const issues: SheetIssue[] = []
  for (const field of [...SHEET_FIELDS, ...custom]) {
    if (!rows.some((r) => text(r[field]) !== '')) continue
    const empty = rows.filter((r) => text(r[field]) === '').map((r) => r.sample)
    if (empty.length) issues.push({ field, kind: 'empty', values: [], samples: empty })
    if (!NUMERIC_FIELDS.has(field) && !numeric.includes(field)) continue
    const bad = new Map<string, string[]>()
    for (const r of rows) {
      const v = text(r[field])
      if (v === '' || Number.isFinite(Number(v))) continue
      const a = bad.get(v)
      if (a) a.push(r.sample)
      else bad.set(v, [r.sample])
    }
    if (bad.size)
      issues.push({
        field,
        kind: 'notNumber',
        values: [...bad].map(([value, samples]) => ({ value, samples })),
        samples: []
      })
  }
  return issues
}

/** A manual samplesheet checked as the run will check it, for a warning before any run: whether it
 *  lacks the `sample` column (the run's hard stop), else its issues (samplesheetIssues) over the
 *  samples the data file carries — all of the sheet's when the data isn't given — with its custom
 *  conditions detected as the run detects them, and those of them declared numeric (`numeric`, the
 *  Load tile's choice) checked as numbers. */
export function manualSheetIssues(
  sheetText: string,
  dataText?: string | null,
  dataFilename?: string | null,
  numeric: readonly string[] = []
): { noSample: boolean; issues: SheetIssue[] } {
  let ss: Row[]
  try {
    ss = readSamplesheet(sheetText)
  } catch {
    return { noSample: true, issues: [] }
  }
  let inData: Set<string> | null = null
  if (dataText && dataFilename) {
    const parsed = parseCsv(dataText)
    inData =
      detectFormat(dataFilename, parsed.fields) === 'wide'
        ? new Set(parsed.fields.slice(1))
        : new Set(parsed.rows.map((r) => String(r.sample ?? '')))
  }
  const rows = ss
    .filter((r) => r.sample != null && r.sample !== '' && (!inData || inData.has(String(r.sample))))
    .map((r) => ({ ...r, sample: String(r.sample) }))
  const custom = detectCustomConditions(ss)
  return {
    noSample: false,
    issues: samplesheetIssues(
      rows,
      custom,
      custom.filter((n) => numeric.includes(n))
    )
  }
}

/** The conditions a manual samplesheet carries, as the run will read them: the presets (cell —
 *  or its `strain` alias — cmpd, dose, time) whose column holds a value, then the custom ones
 *  (detectCustomConditions) — what the Load tile lists, to declare their type and unit. A column
 *  that's there but empty isn't a condition. [] when the sheet can't be read. */
export function manualSheetConditions(sheetText: string): string[] {
  let ss: Row[]
  try {
    ss = readSamplesheet(sheetText)
  } catch {
    return []
  }
  const used = (c: string): boolean => ss.some((r) => String(r[c] ?? '').trim() !== '')
  return [...SHEET_FIELDS.filter(used), ...detectCustomConditions(ss)]
}

/** A samplesheet issue in a line: which field, what's wrong, and a few of the samples — at most
 *  three samples, and three bad values, so a large sheet still gives a short line. */
export function sheetIssueText(i: SheetIssue): string {
  const few = (a: string[]): string =>
    `${a.length} sample${a.length === 1 ? '' : 's'}: ${a.slice(0, 3).join(', ')}${a.length > 3 ? ', …' : ''}`
  if (i.kind === 'empty') return `${i.field} is empty for ${few(i.samples)}`
  const shown = i.values.slice(0, 3).map((v) => `“${v.value}” (${few(v.samples)})`)
  const more = i.values.length > 3 ? `; +${i.values.length - 3} more values` : ''
  return `${i.field} must be a number — ${shown.join('; ')}${more}`
}

/** The issues as lines to show, at most `max` of them, the rest counted in a last line — so a sheet
 *  with many broken columns stays readable. */
export function sheetIssueLines(issues: SheetIssue[], max = 5): string[] {
  const lines = issues.slice(0, max).map(sheetIssueText)
  if (issues.length > max) lines.push(`+${issues.length - max} more issues`)
  return lines
}

/** Which samplesheet columns to read as custom conditions when the caller didn't say.
 *
 *  A column qualifies when its name is a usable condition name, it carries at least one value, and
 *  it GROUPS the samples rather than identifying them — fewer distinct values than samples. That
 *  last test is what keeps a free-text `notes` or `acquired_at` column, unique per sample, from
 *  silently becoming a condition axis with one level per sample. */
export function detectCustomConditions(ss: Row[]): string[] {
  if (ss.length === 0) return []
  const names = [...new Set(ss.flatMap((r) => Object.keys(r)))].filter(validCondName)
  return names.filter((n) => {
    const vals = new Set<string>()
    for (const r of ss) {
      const v = String(r[n] ?? '').trim()
      if (v !== '') vals.add(v)
    }
    return vals.size > 0 && vals.size < ss.length
  })
}
