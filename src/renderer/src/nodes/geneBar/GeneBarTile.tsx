/** Gene-bar panel body: ONE gene's standardized value across every condition, with a
 *  gene switch-tab (like TDR). Selected genes get tabs,
 *  and a hovered gene transiently drives the bars. `std` comes on the scale Clean data's
 *  log-transform setting picks (presentStd), and the bars draw it as given — a plain axis, means
 *  and errors of those values — rather than guessing a log axis of their own. The look comes from
 *  the tile's BarConfig: the error type, the colouring, the replicate dots. */
import { useMemo, type ReactNode } from 'react'
import { type PaletteRef } from '../../ui/color/palettes'
import {
  quantityLabel,
  valueUnitOf,
  buildGeneBar,
  distinctOf,
  sampleIndex,
  type ConditionKey,
  type SampleOrder,
  type StandardizeResult,
  type ValueScale
} from '../../engine'
import { sampleOrderOf } from '../../graph/config/coloring'
import type { BarConfig } from '../../graph/config/genePlots'
import { type ValueRange } from '../../ui/color/colormap'
import { pagerGenes } from '../kit/views/helpers'
import { GeneBarView, type ReplicateLook } from './GeneBarView'
import { useBarLook, useBarRange } from './barLook'
import { GeneSwitch } from '../../dashboard/GeneSwitch'

function GeneBarBody({
  std,
  gene,
  orient,
  range,
  scale,
  error,
  replicates,
  colorCats,
  colorNum,
  errorWidth,
  errorColor,
  valueRangeFixed,
  categorical,
  valuePalette,
  condTitle,
  sampleOrder,
  plainScale
}: {
  plainScale?: ValueScale
  condTitle?: (c: ConditionKey) => string
  sampleOrder: SampleOrder
  std: StandardizeResult
  gene: string
  orient?: 'landscape' | 'portrait'
  range: ValueRange
  scale: ValueScale
  error: NonNullable<BarConfig['error']>
  replicates: ReplicateLook
  colorCats?: readonly ConditionKey[]
  colorNum?: ConditionKey
  errorWidth?: number
  errorColor?: string
  valueRangeFixed?: [number, number]
  categorical: readonly string[]
  valuePalette: PaletteRef
}) {
  const bar = useMemo(
    () =>
      // off the result's shared sample index (sampleIndex): the condition axis made once per
      // sample, the rows read as ids — no row built
      buildGeneBar(sampleIndex(std), [gene], std.displayMap, range.log, error, {
        by: sampleOrder,
        samples: std.samples
      }),
    [std, gene, range.log, error, sampleOrder]
  )
  return (
    <GeneBarView
      bar={bar}
      orient={orient}
      title={std.displayMap[gene] ?? gene}
      range={range}
      valueLabel={quantityLabel(scale, valueUnitOf(std), !!plainScale)}
      plainScale={plainScale}
      replicates={replicates}
      colorCats={colorCats}
      colorNum={colorNum}
      errorWidth={errorWidth}
      errorColor={errorColor}
      valueRangeFixed={valueRangeFixed}
      categorical={categorical}
      valuePalette={valuePalette}
      condTitle={condTitle}
    />
  )
}

export function GeneBarTile({
  std,
  genes,
  scale,
  config,
  controls,
  condTitle,
  plainScale
}: {
  /** its values shown plain on a log axis (ui/plot/quantityAxis): `scale`, when they are */
  plainScale?: ValueScale
  /** a condition's legend heading, with its unit (see GeneBarView) */
  condTitle?: (c: ConditionKey) => string
  /** on its presented scale (see presentStd) */
  std: StandardizeResult
  genes: string[]
  /** that scale — for the axis title */
  scale: ValueScale
  config: BarConfig
  /** the tile's quick switches, on the gene switcher's row, before the gene */
  controls?: ReactNode
}) {
  const { categorical, valuePalette, colorCats, colorNum, look } = useBarLook(config, std)
  const present = useMemo(() => distinctOf(std, 'uniqID') as Set<string>, [std])
  // Every gene by default; the selected ones (those in this data) once any are selected.
  const pager = pagerGenes(genes, present)
  const { range, globalRange } = useBarRange(std)
  return (
    <GeneSwitch genes={pager} present={present} displayMap={std.displayMap} controls={controls}>
      {(gene) => (
        <GeneBarBody
          std={std}
          gene={gene}
          orient={config.orient}
          range={range}
          scale={scale}
          error={config.error ?? 'sd'}
          replicates={look}
          colorCats={colorCats}
          colorNum={colorNum}
          errorWidth={config.errorWidth}
          errorColor={config.errorColor}
          valueRangeFixed={config.yScale === 'global' ? globalRange : undefined}
          categorical={categorical}
          valuePalette={valuePalette}
          condTitle={condTitle}
          sampleOrder={sampleOrderOf(config)}
          plainScale={plainScale}
        />
      )}
    </GeneSwitch>
  )
}
