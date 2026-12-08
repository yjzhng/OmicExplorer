/** The Bar plot off a Contrast: one gene's two sides as grouped bars — a slot per level of one
 *  condition (`axis`), side A's bar and side B's side by side in it, the legend the two sides — for
 *  the feature and the other conditions on the switches (FacetedPlot, the axis excluded). The bars
 *  are the Contrast's own values (FC1 /
 *  FC2: fold changes off Compares, abundances off Clean data, or the feature on show), the dots
 *  the replicates behind them. */
import { useMemo, type ReactNode } from 'react'
import {
  buildContrastBar,
  type ConditionKey,
  contrastFeatureLabel,
  type ContrastResultRow,
  contrastYRangeOf,
  type NumericConds,
  rowsOfGene,
  type ValueScale
} from '../../engine'
import type { BarConfig } from '../../graph/config/genePlots'
import { FacetedPlot, type FacetSource } from '../../dashboard/FacetedPlot'
import { GeneSwitch } from '../../dashboard/GeneSwitch'
import { pagerGenes } from '../kit/views/helpers'
import { usePlotCached } from '../../ui/plot/plotCache'
import { GeneBarView } from './GeneBarView'
import { useBarLook } from './barLook'

export function ContrastBarTile({
  source,
  axis,
  names,
  displayMap,
  present,
  valueLabel,
  plainScale,
  numeric,
  facetSel,
  genes,
  config,
  controls,
  condTitle
}: {
  /** the Contrast as a faceted plot's source (contrastSource): an abundance contrast's on the
   *  scale the plots show Clean data on */
  source: FacetSource<ContrastResultRow>
  /** the condition along the axis (contrastBarAxis; none: one slot) — the rest on the switches */
  axis?: ConditionKey
  /** its two sides' names (its cmp1 / cmp2) */
  names: [string, string]
  displayMap: Record<string, string>
  /** the genes it has */
  present: ReadonlySet<string>
  /** the sides' own value's axis title (another feature is titled by its name) */
  valueLabel: string
  /** an abundance contrast's values shown plain (ui/plot/quantityAxis) */
  plainScale?: ValueScale
  numeric: NumericConds
  /** the shared switches' pick (feature, context) — the results header's */
  facetSel?: Record<string, string>
  genes: string[]
  config: BarConfig
  controls?: ReactNode
  condTitle?: (c: ConditionKey) => string
}): ReactNode {
  // the side colours: the plot's categorical palette; no colour by condition (the sides are)
  const { categorical, look } = useBarLook(config, undefined)
  const ctr = source.of
  const dims = useMemo(() => (axis ? [axis] : []), [axis])
  const title = condTitle ?? String
  return (
    // the feature and the other conditions on the switches; the axis' levels drawn as slots
    <FacetedPlot numeric={numeric} rows={source} facetSel={facetSel} exclude={dims}>
      {(rows) => {
        // the feature on show: the sides' own value, or another (its name on the axis)
        const feature = contrastFeatureLabel(rows)
        // the global axis: the whole Contrast's values of the feature, with their errors and dots,
        // from 0 as bars are
        const r =
          config.yScale === 'global'
            ? contrastYRangeOf(ctr, rows[0], source.scale, true, !!config.replicates)
            : null
        return (
          <GeneSwitch
            genes={pagerGenes(genes, present)}
            present={present}
            displayMap={displayMap}
            controls={controls}
          >
            {(gene) => (
              <ContrastBarBody
                rows={rows}
                gene={gene}
                axis={axis}
                numeric={numeric}
                names={names}
                error={config.error ?? 'sd'}
                title={displayMap[gene] ?? gene}
                orient={config.orient}
                valueLabel={feature ?? valueLabel}
                plainScale={feature ? undefined : plainScale}
                replicates={look}
                errorWidth={config.errorWidth}
                errorColor={config.errorColor}
                valueRangeFixed={r ? [Math.min(0, r[0]), Math.max(0, r[1])] : undefined}
                categorical={categorical}
                condTitle={condTitle}
                condAxisTitle={axis ? title(axis) : 'context'}
              />
            )}
          </GeneSwitch>
        )
      }}
    </FacetedPlot>
  )
}

function ContrastBarBody({
  rows,
  gene,
  axis,
  numeric,
  names,
  error,
  ...view
}: {
  /** the feature and context on show's rows, every level of the axis */
  rows: readonly ContrastResultRow[]
  gene: string
  axis?: ConditionKey
  numeric: NumericConds
  names: [string, string]
  error: NonNullable<BarConfig['error']>
} & Omit<Parameters<typeof GeneBarView>[0], 'bar'>): ReactNode {
  const [nameA, nameB] = names
  // kept app-wide by the facet's rows (plotCache): a gene, facet or tab switched back is at once
  const bar = usePlotCached(
    'contrastBar',
    [rows, gene, axis ?? '', numeric, nameA, nameB, error],
    () =>
      buildContrastBar(rowsOfGene(rows, gene), axis ? [axis] : [], numeric, [nameA, nameB], error)
  )
  return <GeneBarView {...view} bar={bar} />
}
