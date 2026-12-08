/** The curve metrics plot's methods rows: a 2-D fit's per-slice values as they are or as their
 *  change from the reference slice (graph/results/metricBars.ts), and — drawing the potency — where
 *  a flat curve goes. Which metric is drawn and the genes paged are left out. */
import type { MetricsConfig } from '../../graph/config/dr'
import { methodRows } from '../../graph/methods/rows'
import { METRIC_IDS } from '../../graph/results/metricBars'
import type { MethodRow } from '../../graph/methods/types'
import { flatPotency } from '../kit/methods'

export function metricsMethods(config: unknown): MethodRow[] {
  const c = config as Partial<MetricsConfig>
  const m = methodRows()
  m.in('Metrics')
  m.add(
    'show',
    c.show === 'delta'
      ? 'a 2-D fit’s change (Δ) from the reference slice (the compared axis’s control level)'
      : 'values as they are'
  )
  // (a metric no longer offered reads as the potency, as the view does)
  const metric =
    c.metric && (METRIC_IDS as readonly string[]).includes(c.metric) ? c.metric : 'potency'
  if (metric === 'potency') m.add('flat curves', flatPotency(c.forcePEC50))
  return m.rows
}
