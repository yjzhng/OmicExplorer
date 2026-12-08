/** The heatmap's methods rows: its clustering. The tile draws Clean data (genes × samples) or a
 *  Compare's / Curve fit's fold changes (genes × comparisons), whichever it hangs off — the config
 *  can't tell which, so both are stated. From Clean data nothing is set (engine/plot/heatmap.ts,
 *  heatmapGroups.ts); from a comparison the run's settings are fcHeatmapRunOpts' (runKey.ts). The
 *  palettes, condition bar, sample order and the modules / trees drawn are left out. */
import type { HeatmapConfig } from '../../graph/config/heatmap'
import { HEATMAP_COND_DISTANCES, HEATMAP_LEAF_ORDERS } from '../../graph/config/heatmap'
import { TOP_SIDE_DEFAULT } from '../../graph/config/plotStyle'
import { methodRows } from '../../graph/methods/rows'
import type { MethodRow } from '../../graph/methods/types'
import { fcHeatmapRunOpts } from './runKey'

const LINKAGE = { ward: 'Ward', complete: 'complete' }

export function heatmapMethods(config: unknown): MethodRow[] {
  const c = config as HeatmapConfig
  const m = methodRows()
  m.in('Clustering (Clean data)')
  m.add('genes', 'every gene, on the scale Clean data shows')
  m.add('missing values', 'the sample’s mean (for the clustering only)')
  m.add('method', 'hierarchical, average linkage (UPGMA), euclidean distance')
  m.add('gene clusters', '8, ordered by mean value, highest first')

  m.in('Clustering (log₂FC)')
  const o = fcHeatmapRunOpts(c)
  m.add('genes', 'significant in at least one comparison')
  if (o.maxGenes > 0) m.add('gene cap', topCap(o.maxGenes, o))
  m.add('values', 'log₂FC capped at the colour limit (99th percentile of |log₂FC|)')
  m.add('missing values', 'the comparison’s mean (for the clustering only)')
  m.add('distance', 'euclidean')
  m.add('linkage', LINKAGE[o.linkage] ?? o.linkage)
  m.add('leaf order', HEATMAP_LEAF_ORDERS[o.leafOrder] ?? o.leafOrder)
  m.add('conditions by', HEATMAP_COND_DISTANCES[o.colPattern ? 'pattern' : 'size'])
  return m.rows
}

/** A top-N cap as stated: by largest |log₂FC|, split between up and down as set (topPick). */
function topCap(n: number, o: { topSplit?: string; topUp?: number; topDown?: number }): string {
  if (o.topSplit === 'fixed')
    return `top ${o.topUp ?? TOP_SIDE_DEFAULT} up and ${o.topDown ?? TOP_SIDE_DEFAULT} down by largest |log₂FC|`
  if (o.topSplit === 'size') return `top ${n} by largest |log₂FC|`
  return `top ${n} by largest |log₂FC|, split between up and down in proportion`
}
