/** Load data's methods rows: the mode, the input files (each with its SHA-1 where recorded), the
 *  conditions declared numeric and — for an interactive import — the settings that shape the data
 *  it writes (engine buildStandardInputs) and the annotations fetched, with each source's release.
 *  Units are display-only (LoadConfig.units): left out. */
import { colsWithRole, filterOn, type FilterSpec, VALID_CONDITIONS } from '../../engine'
import {
  type InteractiveImport,
  type LoadConfig,
  loadNumericConditions,
  resolveLoadMode
} from '../../graph/config/load'
import { fmt, methodRows } from '../../graph/methods/rows'
import type { MethodRow } from '../../graph/methods/types'
import { UNIPROT_FIELDS } from './import/annotationFields'
import { keptProvenance, PROVENANCE_SOURCES } from './import/provenance'

type Rows = ReturnType<typeof methodRows>

const list = (xs: readonly string[] | undefined, none = 'none'): string =>
  xs?.length ? xs.join(', ') : none

/** A file by name, then its SHA-1 when one was recorded. */
function file(m: Rows, label: string, name: string | null | undefined, hash?: string): void {
  m.add(label, name || 'none')
  if (name && hash) m.add(`${label} SHA-1`, hash)
}

/** A filter column's rule, as the Filtering step sets it; null when it constrains nothing. */
function filterRule(f: FilterSpec): string | null {
  const parts: string[] = []
  if (f.drop?.length) parts.push(`excluded: ${f.drop.join(', ')}`)
  if (f.min != null && f.max != null) parts.push(`${fmt(f.min)} to ${fmt(f.max)}`)
  else if (f.min != null) parts.push(`≥ ${fmt(f.min)}`)
  else if (f.max != null) parts.push(`≤ ${fmt(f.max)}`)
  return parts.length ? parts.join('; ') : null
}

/** The interactive import's settings that change the files it writes (buildStandardInputs). */
function interactiveImport(m: Rows, imp: InteractiveImport, numeric: string): void {
  const roles = imp.roles ?? {}
  const columns = imp.columns ?? Object.keys(roles)
  const conditions = imp.conditions ?? {}
  const samples = colsWithRole(columns, roles, 'sample')
  const included = samples.filter((s) => conditions[s]?.include !== false)

  m.in('Columns')
  m.add('ID column', colsWithRole(columns, roles, 'id')[0] ?? '—')
  // no Name column: the display name is the fetched gene name, else ingest's locus, else the ID
  m.add(
    'name column',
    colsWithRole(columns, roles, 'label')[0] ?? 'none (fetched gene name, else locus, else ID)'
  )
  m.add('metadata columns', list(colsWithRole(columns, roles, 'meta')))
  m.add('samples', `${included.length} of ${samples.length} sample columns`)
  m.add('samples left out', list(samples.filter((s) => !included.includes(s))))

  m.in('Filtering')
  // only filter-role columns whose filter is on apply (buildStandardInputs' activeFilters)
  const rules = colsWithRole(columns, roles, 'filter').flatMap((col) => {
    const spec = imp.filters?.[col]
    const rule = spec && filterOn(spec) ? filterRule(spec) : null
    return rule ? [[col, rule] as const] : []
  })
  if (!rules.length) m.add('row filters', 'none')
  for (const [col, rule] of rules) m.add(col, rule)

  m.in('Conditions')
  m.add(
    'conditions from',
    imp.condSource === 'sheet'
      ? `samplesheet${imp.sheet?.file ? ` (${imp.sheet.file})` : ''}`
      : 'sample names'
  )
  const hidden = new Set(imp.hiddenConditions ?? [])
  const presets = VALID_CONDITIONS.filter(
    (f) => !hidden.has(f) && included.some((s) => (conditions[s]?.[f] ?? '') !== '')
  )
  const customs = (imp.customConditions ?? []).filter((n) => !hidden.has(n))
  m.add('conditions', list([...presets, ...customs]))
  m.add('numeric', numeric)
  if (hidden.size) m.add('conditions switched off', list([...hidden]))
}

/** The annotations fetched: which fields, the species, and each source's release and fetch days. */
function annotations(m: Rows, imp: InteractiveImport | undefined): void {
  m.in('Annotations')
  const a = imp?.annotations
  const fields = a?.fields ?? []
  const picks = UNIPROT_FIELDS.filter((f) => f.cols.some((c) => fields.includes(c)))
  m.add('fields', list(picks.map((f) => f.label)))
  if (!a || !fields.length) return
  m.add('species taxon', a.taxon ? `NCBI ${a.taxon}` : '—')
  const p = keptProvenance(a.provenance, fields)
  for (const s of PROVENANCE_SOURCES) {
    const rec = p[s.key]
    if (!rec) continue
    m.add(`${s.label} release`, list(rec.versions, 'not recorded'))
    if (rec.from && rec.to)
      m.add(`${s.label} fetched`, rec.from === rec.to ? rec.from : `${rec.from} to ${rec.to}`)
    if (rec.unrecorded) m.add(`${s.label} proteins without a recorded release`, rec.unrecorded)
  }
}

export function loadMethods(config: unknown): MethodRow[] {
  const c = (config ?? {}) as LoadConfig
  const mode = resolveLoadMode(c)
  const m = methodRows()
  m.in('Import')
  m.add('import mode', mode === 'interactive' ? 'interactive' : 'manual')

  m.in('Input files')
  if (mode === 'interactive') {
    const from = c.convertedFrom
    file(m, 'raw data', c.matrix, from && from.name === c.matrix ? from.hash : undefined)
  } else {
    const st = c.readStamps ?? {}
    // a stamp is the file as Clean data read it: its hash counts only while it names that file
    const hashOf = (k: 'data' | 'samplesheet' | 'db'): string | undefined =>
      st[k] && st[k]!.name === c[k] ? st[k]!.hash : undefined
    file(m, 'datamatrix', c.data, hashOf('data'))
    file(m, 'samplesheet', c.samplesheet, hashOf('samplesheet'))
    file(m, 'metadata', c.db, hashOf('db'))
  }

  // dose and time are numeric always; a custom condition when declared so
  const numeric = list(['dose', 'time', ...loadNumericConditions(c)])
  if (mode === 'interactive' && c.interactive) {
    interactiveImport(m, c.interactive, numeric)
    annotations(m, c.interactive)
  } else {
    m.in('Conditions')
    m.add('numeric', numeric)
  }
  return m.rows
}
