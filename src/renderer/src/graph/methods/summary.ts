/** The project's methods summary, written into the project file at each save (ProjectFile.methods)
 *  and exported as a table: every step that computes something, in run order, with the settings
 *  its result was made under and, where they've changed since, the settings it has now. */
import { SPECS } from '../../nodes/specs'
import type { ProjectFolder } from '../project/project'
import { runOrder } from '../run/runOrder'
import {
  plotResultKey,
  type NodeConfig,
  type NodeKind,
  type NodeResult,
  type PlotGroupConfig
} from '../types'
import type { MethodRow, MethodsInput, RunStamp } from './types'

/** A workflow's run records by result key: the result's stamp, or null for a result made before
 *  runs were recorded. A key that's absent has no result (not run, or out of date). */
export type RunIndex = Record<string, RunStamp | null>

/** The run records of a workflow's results. */
export function runsOf(results: Record<string, NodeResult>): RunIndex {
  const out: RunIndex = {}
  for (const [k, r] of Object.entries(results)) out[k] = r.madeBy ?? null
  return out
}

/** Where a step stands against its result:
 *  - run: its result was made under the settings it has now;
 *  - changed: its settings changed since its result was made (both are given);
 *  - unrecorded: it has a result from before runs were recorded (its settings now are given);
 *  - not run: it has no result (never run, or out of date). */
export type MethodsStatus = 'run' | 'changed' | 'unrecorded' | 'not run'

export interface MethodsStep {
  folder: string
  workflow: string
  /** the tile's name (its own, or its kind's) */
  step: string
  /** its kind's name ("Clean data", "Compare") */
  type: string
  /** the steps it reads, by name */
  inputs: string[]
  status: MethodsStatus
  /** the run behind its result */
  app?: string | null
  ranAt?: string
  /** the settings its result was made under (run, changed) */
  asRun?: MethodRow[]
  /** the settings it has now (changed, unrecorded, not run; for run they're asRun) */
  current?: MethodRow[]
}

export interface MethodsSummary {
  /** ISO time it was written */
  written: string
  /** the app that wrote it */
  app: string | null
  steps: MethodsStep[]
}

const same = (a: MethodRow[], b: MethodRow[]): boolean =>
  a.length === b.length &&
  a.every(
    (r, i) => r.section === b[i].section && r.parameter === b[i].parameter && r.value === b[i].value
  )

const describe = (
  kind: NodeKind,
  config: NodeConfig,
  inputs: MethodsInput[]
): MethodRow[] | null => {
  const fn = SPECS[kind]?.methods
  if (!fn) return null
  try {
    return fn(config, inputs)
  } catch {
    // a setting this build can't read (a file from another version): stated as such
    return [{ section: '', parameter: 'settings', value: 'could not be read' }]
  }
}

/** One tile (or one plot in a group) as a methods entry; null when it computes nothing of its own. */
function stepOf(
  where: { folder: string; workflow: string },
  kind: NodeKind,
  config: NodeConfig,
  name: string,
  inputs: MethodsInput[],
  run: RunStamp | null | undefined,
  /** it has no run of its own (Load data; a Subset of it): its settings apply as they are */
  applied = false
): MethodsStep | null {
  const current = describe(kind, config, inputs)
  if (!current) return null
  const base = { ...where, step: name, type: SPECS[kind].label, inputs: inputs.map((i) => i.name) }
  if (applied) return { ...base, status: 'run', asRun: current }
  if (run === undefined) return { ...base, status: 'not run', current }
  if (run === null) return { ...base, status: 'unrecorded', current }
  const asRun = describe(kind, run.config, inputs) ?? []
  const stamp = { app: run.app, ranAt: run.at }
  return same(asRun, current)
    ? { ...base, ...stamp, status: 'run', asRun }
    : { ...base, ...stamp, status: 'changed', asRun, current }
}

/** The summary of every workflow in `folders`. Each workflow's run records are `runs` (synced from
 *  its results; a workflow from a file keeps the ones saved with it). */
export function buildMethods(folders: ProjectFolder[], app: string | null): MethodsSummary {
  const steps: MethodsStep[] = []
  for (const f of folders)
    for (const w of f.workflows) {
      const where = { folder: f.name, workflow: w.name }
      const runs = w.runs ?? {}
      const nodes = w.doc.nodes.filter((n) => !!n.data?.kind)
      const byId = new Map(nodes.map((n) => [n.id, n]))
      const nameOf = (id: string): string => {
        const n = byId.get(id)
        return n ? (n.data.name ?? SPECS[n.data.kind]?.label ?? n.data.kind) : id
      }
      for (const id of runOrder(
        nodes.map((n) => n.id),
        w.doc.edges
      )) {
        const n = byId.get(id)
        if (!n) continue
        const inputs = w.doc.edges
          .filter((e) => e.target === id)
          .map((e) => ({ id: e.source, name: nameOf(e.source) }))
        if (n.data.kind === 'plotGroup') {
          // each plot of a group is its own entry, read from the group's input
          for (const c of (n.data.config as PlotGroupConfig).children ?? []) {
            const label = `${nameOf(id)} › ${SPECS[c.kind]?.label ?? c.kind}`
            const s = stepOf(where, c.kind, c.config, label, inputs, runs[plotResultKey(id, c.id)])
            if (s) steps.push(s)
          }
          continue
        }
        const ups = w.doc.edges.filter((e) => e.target === id).map((e) => byId.get(e.source))
        const applied =
          !SPECS[n.data.kind]?.hasRun ||
          (n.data.kind === 'subset' && ups.some((u) => u?.data.kind === 'load'))
        const s = stepOf(where, n.data.kind, n.data.config, nameOf(id), inputs, runs[id], applied)
        if (s) steps.push(s)
      }
    }
  return { written: new Date().toISOString(), app, steps }
}

/** A row's font in the methods sheet (main/xlsx's RowStyle). */
export type SheetStyle = 'title' | 'bold' | 'italic'

/** The methods summary laid out as a sheet for the export (.xlsx), each level in a column of its
 *  own: A the workflow, B the step, C the step's lines (Input, Status) and sections, D a section's
 *  parameters, E their values — the run's — and F, for a step whose settings changed since the
 *  run, the value now where it differs. A, B and C are narrow: a heading runs on over the empty
 *  cells beside it. The project's lines come first, their values in E too. */
export interface MethodsSheet {
  /** the sheet's first row (its title) */
  columns: string[]
  rows: string[][]
  /** each row's font (null: plain; `header` is the title row's) and each column's width */
  styles: { header: SheetStyle; rows: Array<SheetStyle | null>; widths: number[] }
}

const day = (iso: string | undefined): string => (iso ? iso.slice(0, 10) : '')

/** When and how a step's settings stand, in words. */
function statusText(s: MethodsStep): string {
  const ran = `run ${day(s.ranAt)}${s.app ? ` with OmicExplorer ${s.app}` : ''}`
  switch (s.status) {
    case 'run':
      return s.ranAt ? ran : 'applied as set (no run of its own)'
    case 'changed':
      return `${ran}; settings changed since (both given)`
    case 'unrecorded':
      return 'run before settings were recorded; the settings now are given'
    case 'not run':
      return 'not run; the settings now are given'
  }
}

/** The sheet's columns, by level (the value now, for a changed step, follows VALUE). */
const [WORKFLOW, STEP, LINE, PARAM, VALUE] = [0, 1, 2, 3, 4]

export function methodsSheet(
  m: MethodsSummary,
  head: { project: string; app: string | null }
): MethodsSheet {
  const rows: string[][] = []
  const styles: Array<SheetStyle | null> = []
  /** a row with `cells` from column `at` on */
  const add = (at: number, cells: string[], style: SheetStyle | null = null): void => {
    rows.push([...Array<string>(at).fill(''), ...cells])
    styles.push(style)
  }
  /** a labelled line: the label in column `at`, the value in E */
  const line = (at: number, label: string, value: string): void =>
    add(at, [label, ...Array<string>(VALUE - at - 1).fill(''), value])
  line(WORKFLOW, 'Project', head.project)
  line(WORKFLOW, 'Exported with', `OmicExplorer ${head.app ?? ''}`.trim())
  line(WORKFLOW, 'Exported on', day(m.written))
  if (!m.steps.length) add(WORKFLOW, ['No steps compute anything yet.'], 'italic')

  let where = ''
  for (const s of m.steps) {
    const here = `${s.folder} › ${s.workflow}`
    if (here !== where) {
      where = here
      add(0, [])
      add(WORKFLOW, [here], 'title')
    }
    add(0, [])
    add(STEP, [s.step === s.type ? s.type : `${s.step} (${s.type})`], 'bold')
    line(LINE, 'Input', s.inputs.join(', ') || '—')
    line(LINE, 'Status', statusText(s))

    const changed = s.status === 'changed'
    const key = (r: MethodRow): string => `${r.section}\u0000${r.parameter}`
    const ran = new Map((s.asRun ?? []).map((r) => [key(r), r]))
    const now = new Map((s.current ?? s.asRun ?? []).map((r) => [key(r), r]))
    // every setting either side has, in the order the run's (else the current) list gives
    const keys = [...new Set([...ran.keys(), ...now.keys()])]
    add(
      PARAM,
      changed
        ? ['Parameter', 'Value (as run)', 'Value (now, where changed)']
        : ['Parameter', 'Value'],
      'bold'
    )
    let section: string | null = null
    for (const k of keys) {
      const r = ran.get(k) ?? now.get(k)!
      if (r.section !== section) {
        section = r.section
        if (section) add(LINE, [section], 'italic')
      }
      if (!changed) {
        add(PARAM, [r.parameter, r.value])
        continue
      }
      const before = ran.get(k)?.value ?? '—'
      const after = now.get(k)?.value ?? '—'
      add(PARAM, [r.parameter, before, after === before ? '' : after])
    }
  }
  const widths = [3, 3, 3, 36, 60, 40]
  return { columns: ['Methods summary'], rows, styles: { header: 'title', rows: styles, widths } }
}
