import type { ReactNode } from 'react'
import { SwitchBar } from '../../dashboard/SwitchBar'
import {
  type ConditionKey,
  condLabel,
  contextOf,
  contrastBarAxes,
  contrastBarAxis,
  distinctOf,
  presentStd,
  quantityLabel
} from '../../engine'
import { firstRow } from '../../engine/columns/lazyRows'
import { quickOn } from '../../graph/registry'
import { plotCached } from '../../ui/plot/plotCache'
import type { BarConfig } from '../../graph/config/genePlots'
import { SAMPLE_ORDERS, sampleOrderOf } from '../../graph/config/coloring'
import { Empty } from '../kit/views/common'
import { type ViewContext } from '../kit/views/context'
import { styles } from '../kit/views/styles'
import { GeneBarTile } from './GeneBarTile'
import { ContrastBarTile } from './ContrastBarTile'

/** The geneBar result body (nodes/views.ts). Plain render function: it runs inside
 *  PanelBody, so it must not call hooks — derive what needs a hook in usePlotContext. */
export function geneBarView(v: ViewContext): ReactNode {
  const { upstream, quantityScale, quantityUnit, plainScale, cfgSource, condTitle, genes } = v
  const barCfg = cfgSource as BarConfig
  // On the scale every abundance plot shows Clean data on (see quantityScale).
  const scale = quantityScale
  // Off a Contrast: its two sides as grouped bars along one condition, for the feature and the
  // other conditions on the switches (ContrastBarTile) — abundances on that scale, fold changes as
  // they are.
  if (upstream?.kind === 'contrast') {
    const ctx = contextOf(upstream.ctr).rows
    const axes = plotCached('contrastBarAxes', [ctx], () => contrastBarAxes(ctx))
    const axis = contrastBarAxis(ctx, v.numeric, barCfg.axis)
    const first = firstRow(upstream.ctr)
    const quantity = upstream.ctr.valueKind === 'quantity'
    return (
      <div style={styles.chart}>
        <ContrastBarTile
          key={barCfg.orient ?? 'auto'}
          source={v.contrastSource(upstream)}
          axis={axis}
          names={[first?.cmp1 ?? 'A', first?.cmp2 ?? 'B']}
          displayMap={upstream.displayMap}
          present={distinctOf(upstream.ctr, 'uniqID') as Set<string>}
          valueLabel={quantity ? quantityLabel(scale, quantityUnit, !!plainScale) : 'log₂FC'}
          plainScale={quantity ? plainScale : undefined}
          numeric={v.numeric}
          facetSel={v.facetSel}
          genes={genes}
          config={barCfg}
          condTitle={condTitle}
          controls={controls(v, { axes, axis })}
        />
      </div>
    )
  }
  if (upstream?.kind !== 'standardize')
    return <Empty text="Connect a Clean data or Contrast tile and run it." />
  return (
    <div style={styles.chart}>
      <GeneBarTile
        condTitle={condTitle}
        key={barCfg.orient ?? 'auto'}
        std={presentStd(upstream.std, scale)}
        scale={scale}
        genes={genes}
        config={barCfg}
        plainScale={plainScale}
        // The quick switches on the gene switcher's row, before the gene.
        controls={controls(v)}
      />
    </div>
  )

  return <Empty text="No output." />
}

/** The bar tile's quick switches, on the gene switcher's row before the gene: off a Contrast
 *  (`contrast`) the condition along the axis, else the condition order. */
function controls(
  { cfgSource, patchConfig }: ViewContext,
  contrast?: { axes: ConditionKey[]; axis?: ConditionKey }
): ReactNode {
  const barCfg = cfgSource as BarConfig
  return (
    <>
      {contrast?.axis && contrast.axes.length > 1 && quickOn(barCfg, 'axis') && (
        <SwitchBar
          inline
          label="axis"
          value={contrast.axis}
          options={contrast.axes}
          optionLabel={(o) => condLabel(o as ConditionKey)}
          onChange={(v) => patchConfig({ axis: v as ConditionKey })}
        />
      )}
      {quickOn(barCfg, 'yScale') && (
        <SwitchBar
          inline
          label="scale"
          value={barCfg.yScale ?? 'gene'}
          options={['gene', 'global']}
          optionLabel={(o) => (o === 'gene' ? 'adjusted' : 'global')}
          onChange={(v) => patchConfig({ yScale: v })}
        />
      )}
      {!contrast && quickOn(barCfg, 'sampleOrder') && (
        <SwitchBar
          inline
          label="sort"
          value={sampleOrderOf(barCfg)}
          options={SAMPLE_ORDERS}
          onChange={(v) => patchConfig({ sampleOrder: v })}
        />
      )}
    </>
  )
}
