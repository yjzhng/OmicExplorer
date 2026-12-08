/** Clean data's methods rows: the scale it tests on, clean-up, normalisation, batch correction and
 *  imputation — each with the defaults it takes when left unset (graph/config/standardize.ts). */
import type { StandardizeConfig } from '../../graph/config/standardize'
import {
  batchByOf,
  cleanupModeOfConfig,
  cleanupOn,
  imputeOn,
  refProteinsOf
} from '../../graph/config/standardize'
import { conds, methodRows } from '../../graph/methods/rows'
import type { MethodRow } from '../../graph/methods/types'

const CLEANUP_MODE: Record<string, string> = {
  overall: 'remove proteins below the threshold overall',
  anyGroup: 'keep proteins above the threshold in at least one group',
  everyGroup: 'keep proteins above the threshold in every group',
  withinGroup: 'remove values of proteins below the threshold within each group'
}

export function standardizeMethods(config: unknown): MethodRow[] {
  const c = config as StandardizeConfig
  const m = methodRows()
  m.in('Data')
  m.add('conditions', c.activeConditions ? conds(c.activeConditions) : 'all present')
  // the scale its values are presented and tested on (engine scale.ts: unset = none)
  m.add('log-transform', c.logTransform ?? 'none')

  m.in('Clean-up')
  const cleanup = cleanupOn(c)
  m.add('clean-up', cleanup)
  if (cleanup) {
    const mode = cleanupModeOfConfig(c)
    m.add('mode', CLEANUP_MODE[mode] ?? mode)
    if (mode !== 'overall') m.add('groups by', conds(c.minSamplePctBy))
    m.add(
      'threshold',
      c.minSampleUnit === 'count'
        ? `${c.minSampleCount ?? 2} samples`
        : `${c.minSamplePct ?? 0}% of samples`
    )
  }

  m.in('Normalisation')
  m.add('normalisation', !!c.normalizeEnabled)
  if (c.normalizeEnabled) {
    const ref = c.normalizeReference ?? 'shared'
    if (ref === 'protein') {
      const refs = refProteinsOf(c)
      m.add('method', 'reference proteins (each sample divided by their level)')
      m.add('reference proteins', refs.join(', '))
      if (refs.length > 1)
        m.add(
          'combined by',
          (c.normalizeCombine ?? 'median') === 'mean' ? 'geometric mean' : 'median of logs'
        )
      m.add('sample missing a reference', c.normalizeMissing ?? 'stop')
    } else {
      m.add(
        'method',
        c.normalizeSpread
          ? 'distribution (median and quartile half-widths to the samples’ medians)'
          : 'median (each sample’s log₂ median to the median of medians)'
      )
      m.add('genes', ref === 'shared' ? 'common to every sample (all, when too few)' : 'all')
    }
  }

  m.in('Batch correction')
  m.add('batch correction', !!c.batchEnabled)
  if (c.batchEnabled) {
    m.add(
      'method',
      'per gene on log₂, additive model condition cell + batch; batch part removed (as limma removeBatchEffect)'
    )
    const by = batchByOf(c)
    m.add('batches', by ? conds(by) : c.batchFrom === 'source' ? 'Merge inputs' : 'set by hand')
  }

  m.in('Imputation')
  const impute = imputeOn(c)
  m.add('imputation', impute)
  if (impute) {
    m.add('method', 'normal distribution below each sample’s (Perseus)')
    m.add('downshift (SD)', c.imputeShift ?? 1.8)
    m.add('width (× SD)', c.imputeWidth ?? 0.3)
  }
  return m.rows
}
