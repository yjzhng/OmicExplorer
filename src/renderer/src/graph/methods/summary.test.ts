import { describe, expect, it } from 'vitest'

import { SPECS } from '../../nodes/specs'
import type { ProjectFolder } from '../project/project'
import { emptyWorkflowDoc } from '../project/workflowDoc'
import type { NodeConfig, NodeResult } from '../types'
import { stampRun } from './stamp'
import { buildMethods, methodsSheet, runsOf, type RunIndex } from './summary'

const clean = (patch: Record<string, unknown> = {}): NodeConfig =>
  ({ ...SPECS.standardize.defaultConfig(), ...patch }) as NodeConfig

/** One folder, one workflow: Load → Clean data → Volcano, with the run records given. */
function project(cleanCfg: NodeConfig, runs: RunIndex): ProjectFolder[] {
  const node = (id: string, kind: string, config: NodeConfig, name?: string) => ({
    id,
    type: 'step',
    position: { x: 0, y: 0 },
    data: { kind, config, ...(name ? { name } : null) }
  })
  const doc = {
    ...emptyWorkflowDoc(),
    nodes: [
      node('v', 'volcano', SPECS.volcano.defaultConfig() as NodeConfig),
      node('c', 'standardize', cleanCfg, 'Cleaned'),
      node('l', 'load', SPECS.load.defaultConfig() as NodeConfig)
    ],
    edges: [
      { id: 'e1', source: 'l', target: 'c' },
      { id: 'e2', source: 'c', target: 'v' }
    ]
  } as unknown as ProjectFolder['workflows'][number]['doc']
  return [
    {
      id: 'f',
      name: 'Folder',
      path: '',
      activeWorkflowId: 'w',
      workflows: [{ id: 'w', name: 'Main', doc, results: {}, runs }]
    }
  ]
}

const stamp = (config: NodeConfig) => ({ app: '0.6.2', at: '2026-12-03T10:00:00.000Z', config })

describe('methods summary', () => {
  it('lists the steps in run order, leaving out what computes nothing of its own', () => {
    const m = buildMethods(project(clean(), { c: stamp(clean()) }), '0.6.2')
    // the volcano is a view of its input: no entry
    expect(m.steps.map((s) => s.type)).toEqual(['Load data', 'Clean data'])
    // Load data has no run of its own: its settings apply as they are
    expect(m.steps[0].status).toBe('run')
    const c = m.steps.find((s) => s.type === 'Clean data')!
    expect(c.step).toBe('Cleaned')
    expect(c.status).toBe('run')
    expect(c.app).toBe('0.6.2')
    expect(c.asRun?.find((r) => r.parameter === 'log-transform')?.value).toBe('none')
  })

  it('a setting changed since the run: both, as run and now', () => {
    const now = clean({ logTransform: 'log2' })
    const c = buildMethods(project(now, { c: stamp(clean()) }), null).steps.find(
      (s) => s.type === 'Clean data'
    )!
    expect(c.status).toBe('changed')
    expect(c.asRun?.find((r) => r.parameter === 'log-transform')?.value).toBe('none')
    expect(c.current?.find((r) => r.parameter === 'log-transform')?.value).toBe('log2')
  })

  it('a result from before runs were recorded, and a step with no result', () => {
    const status = (runs: RunIndex): string | undefined =>
      buildMethods(project(clean(), runs), null).steps.find((s) => s.type === 'Clean data')?.status
    expect(status({ c: null })).toBe('unrecorded')
    expect(status({})).toBe('not run')
  })

  it('the sheet: each level in its own column — workflow, step, lines and sections, parameters', () => {
    const m = buildMethods(project(clean(), { c: stamp(clean()) }), '0.6.2')
    const { columns, rows, styles } = methodsSheet(m, { project: 'P', app: '0.6.2' })
    expect(columns).toEqual(['Methods summary'])
    // the project's lines: label in A, value in E (as every value)
    expect(rows.slice(0, 3)).toEqual([
      ['Project', '', '', '', 'P'],
      ['Exported with', '', '', '', 'OmicExplorer 0.6.2'],
      ['Exported on', '', '', '', m.written.slice(0, 10)]
    ])
    expect(styles.rows).toHaveLength(rows.length)
    expect(styles.widths).toHaveLength(6)
    const at = (col: number, cell: string, from = 0): number =>
      rows.findIndex((r, i) => i >= from && r[col] === cell && r.slice(0, col).every((c) => !c))
    const wf = at(0, 'Folder › Main')
    expect(styles.rows[wf]).toBe('title')
    const step = at(1, 'Cleaned (Clean data)')
    expect(styles.rows[step]).toBe('bold')
    expect(rows[step + 1]).toEqual(['', '', 'Input', '', 'Load data'])
    expect(rows[step + 2]).toEqual(['', '', 'Status', '', 'run 2026-12-03 with OmicExplorer 0.6.2'])
    expect(rows[step + 3]).toEqual(['', '', '', 'Parameter', 'Value'])
    // a section in C (italic), its parameters in D, their values in E
    const lt = at(3, 'log-transform', step)
    expect(rows[lt]).toEqual(['', '', '', 'log-transform', 'none'])
    const sec = rows.slice(step, lt).findLastIndex((r) => r[2] && !r[4]) + step
    expect(styles.rows[sec]).toBe('italic')
  })

  it('a changed step gains the value now (F), filled only where it differs', () => {
    const now = clean({ logTransform: 'log2' })
    const { rows } = methodsSheet(buildMethods(project(now, { c: stamp(clean()) }), '0.6.2'), {
      project: 'P',
      app: '0.6.2'
    })
    const step = rows.findIndex((r) => r[1] === 'Cleaned (Clean data)')
    expect(rows[step + 2][4]).toMatch(/settings changed since/)
    expect(rows[step + 3]).toEqual([
      '',
      '',
      '',
      'Parameter',
      'Value (as run)',
      'Value (now, where changed)'
    ])
    expect(rows.find((r) => r[3] === 'log-transform')).toEqual([
      '',
      '',
      '',
      'log-transform',
      'none',
      'log2'
    ])
    // an unchanged setting: the as-run value, F blank
    const same = rows.find((r, i) => i > step && r.length === 6 && r[3] && r[5] === '')
    expect(same?.[4]).toBeTruthy()
  })
})

describe('run records', () => {
  it('a run stamps its result in place; runsOf reads them, null for an unstamped one', () => {
    const r = { kind: 'plot' } as NodeResult
    stampRun(r, clean())
    expect(r.madeBy?.config).toEqual(clean())
    expect(runsOf({ a: r, b: { kind: 'plot' } as NodeResult })).toEqual({ a: r.madeBy, b: null })
  })
})
