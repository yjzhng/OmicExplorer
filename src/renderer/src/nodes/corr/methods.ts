/** The correlation plot's methods rows: how each sample pair is scored and on what values, and the
 *  samples' clustering (engine/plot/corr.ts). The palette and the unclustered sample order are left
 *  out. */
import { CORR_METRIC_LABEL, corrMetricOf } from '../../engine'
import type { CorrConfig } from '../../graph/config/qc'
import { methodRows } from '../../graph/methods/rows'
import type { MethodRow } from '../../graph/methods/types'

const METRIC: Record<string, string> = {
  pearson: CORR_METRIC_LABEL.pearson,
  spearman: CORR_METRIC_LABEL.spearman,
  ccc: 'Lin’s concordance correlation coefficient (CCC)'
}

export function corrMethods(config: unknown): MethodRow[] {
  const c = config as Partial<CorrConfig>
  const m = methodRows()
  m.in('Correlation')
  // a metric no longer offered reads as Pearson (corrMetricOf)
  const metric = corrMetricOf(c.metric)
  m.add('metric', METRIC[metric] ?? metric)
  m.add('values', 'log₁₀ abundance when Clean data is log-transformed, else as they are')
  m.add('proteins', 'those measured in both samples (pairwise complete)')
  m.add('samples', 'each replicate of each condition')

  m.in('Clustering')
  const cluster = c.cluster ?? true
  m.add('cluster', cluster)
  if (cluster) m.add('method', 'hierarchical, average linkage (UPGMA), on 1 − the metric')
  return m.rows
}
