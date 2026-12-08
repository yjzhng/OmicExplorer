/** The example projects run: each one's bundled files through its Clean data settings and its
 *  analysis (the engine calls the steps' runs make), wired as the canvas allows. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  analysisScaleOf,
  numericConds,
  runCompare,
  runCurveFit,
  runFactorAnova,
  runResponseSurface,
  standardize
} from '../../engine'
import { rowsArg } from '../../engine/columns/lazyRows'
import { anovaFactorsOf, type CompareConfig, describesAll } from '../../graph/config/compare'
import type { LoadConfig } from '../../graph/config/load'
import {
  batchSpecOf,
  cleanupRuleOfConfig,
  imputeOn,
  normalizeOptionsOf,
  type StandardizeConfig
} from '../../graph/config/standardize'
import { canConnect } from '../../graph/registry'
import { isStep } from '../../graph/types'
import { importOptions } from '../../nodes/standardize/importOptions'
import { EXAMPLES, exampleGraph } from './catalog'

const DATA = join(__dirname, 'data')
const read = (id: string, f: string): string => readFileSync(join(DATA, id, f), 'utf8')

describe.each(EXAMPLES.map((ex) => [ex.id, ex] as const))('example %s', (id, ex) => {
  const { nodes, edges } = exampleGraph(ex)
  const steps = nodes.filter(isStep)
  const byId = new Map(steps.map((n) => [n.id, n]))
  const cfgOf = <T>(kind: string): T => steps.find((n) => n.data.kind === kind)!.data.config as T

  it('is wired as the canvas allows', () => {
    for (const e of edges) {
      const from = byId.get(e.source)!.data.kind
      const to = byId.get(e.target)!
      const kinds =
        to.data.kind === 'plotGroup'
          ? (to.data.config as { children: { kind: string }[] }).children.map((c) => c.kind)
          : [to.data.kind]
      for (const k of kinds) expect(canConnect(from, k as never), `${from} → ${k}`).toBe(true)
    }
  })

  it('cleans and runs its analysis', { timeout: 120_000 }, () => {
    const load = cfgOf<LoadConfig>('load')
    const clean = cfgOf<StandardizeConfig>('standardize')
    const std = standardize({
      dataText: read(id, 'datamatrix.csv'),
      dataFilename: load.data!,
      samplesheetText: read(id, 'samplesheet.csv'),
      dbText: read(id, 'metadata.csv'),
      ...importOptions(load, [], clean),
      cleanupRule: cleanupRuleOfConfig(clean),
      normalize: normalizeOptionsOf(clean),
      batch: batchSpecOf(clean),
      impute: imputeOn(clean) ? { method: clean.imputeMethod ?? 'perseus' } : undefined,
      logTransform: clean.logTransform,
      logDisplay: clean.logDisplay
    })
    expect(std.rows.length).toBeGreaterThan(0)

    const kind = ex.analysis.kind
    const cfg = cfgOf<CompareConfig>(kind)
    const base = {
      rows: rowsArg(std),
      num: cfg.num,
      den: cfg.den,
      match: cfg.match,
      activeConditions: std.activeConditions,
      numericConditions: std.numericConditions ?? [],
      threshold: cfg.threshold
    }
    let rows: readonly { signf?: unknown }[]
    if (kind === 'curveFit') {
      const surface = !!cfg.surface
      const out =
        cfg.detection === 'spline' || surface
          ? runResponseSurface({
              ...base,
              curveAxis: surface ? 'surface' : (cfg.curveAxis ?? 'dose'),
              ...(cfg.surfacePair ? { surfacePair: cfg.surfacePair } : null),
              detector: cfg.detection === 'spline' ? 'spline' : '4pl',
              intent: cfg.surfaceIntent ?? 'shape',
              axisScales: cfg.axisScale,
              axisBaselines: cfg.axisBaseline,
              axisFits: cfg.axisFits,
              describeAll: describesAll(cfg, surface),
              interpolation: !!cfg.interpolation
            })
          : runCurveFit({
              ...base,
              curveAxis: cfg.curveAxis ?? 'dose',
              interpolation: !!cfg.interpolation,
              describeAll: describesAll(cfg, false)
            })
      rows = out.rows
    } else if (cfg.analysis === 'anova') {
      const factors = anovaFactorsOf(cfg, numericConds(std.numericConditions ?? []))
      expect(factors.length).toBe(cfg.compared?.length)
      rows = runFactorAnova({
        ...base,
        factors,
        transform: analysisScaleOf(std) !== 'linear'
      }).rows
    } else {
      rows = runCompare({
        ...base,
        compared: cfg.compared,
        pool: cfg.pool,
        method: cfg.method,
        transform: analysisScaleOf(std) !== 'linear'
      }).rows
    }
    expect(rows.length).toBeGreaterThan(0)
    const called = rows.filter((r) => r.signf === true).length
    console.log(`${id}: ${std.rows.length} cleaned rows; ${rows.length} results, ${called} called`)
    expect(called).toBeGreaterThan(0)
  })
})
