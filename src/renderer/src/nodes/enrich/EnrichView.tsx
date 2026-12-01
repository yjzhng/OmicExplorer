import { useCallback, useContext, useMemo, useState } from 'react'

import { GridPitchContext } from '../../dashboard/gridPitch'
import { useElementSize } from '../../dashboard/useElementSize'

import type { EnrichData } from '../../engine'
import { PlotlyChart } from '../../ui/plot/PlotlyChart'
import { PlotAxesContext } from '../../ui/plot/plotAxes'
import { CATEGORICAL, EFFECT_COLOR } from '../../ui/app/theme'
import { useUiTheme } from '../../ui/app/useUiTheme'
import type { EffectColors } from '../../graph/config/plotStyle'
import { CHIP, LEGEND_INSET, MODULE_CHIP } from './chrome'
import { enrichFigure } from './figure'
import { groupIndexer } from './groupOrder'

/** Diverging over-representation plot: enriched terms share one y axis, DOWN-regulated hits
 *  extend LEFT and UP-regulated hits extend RIGHT of centre. Bar style plots ±(−log₁₀ FDR),
 *  each side coloured by direction (red = up, blue = down); dot style plots ±gene ratio as a
 *  lollipop (stem from centre to the dot) with size = hit count and colour = −log₁₀ FDR on a
 *  Reds (up) / Blues (down) ramp. A faint gridline runs along each term, so a bar / dot tracks
 *  back to its label. A term enriched in both
 *  directions shows a marker on each side. Ticks read as absolute magnitudes; top = most significant. */
export function EnrichView({
  enrich,
  style = 'dot',
  title,
  effectColors,
  measure = 'log₂FC',
  comparison,
  groupOrder = [],
  categorical = CATEGORICAL,
  termOrder = 'significance',
  modules,
  moduleCategorical,
  top = Infinity,
  onePerModule = false
}: {
  /** every term computed, each direction's most significant first — the plot draws the top `top` */
  enrich: EnrichData
  /** the most terms drawn per direction: the top ones, or — with categories or modules chosen in
   *  the legend — THEIR top ones, from every term (termCut.ts); unset = all */
  top?: number
  /** with modules on: only each module's most significant term (a module chosen in the legend
   *  draws all of its own) */
  onePerModule?: boolean
  style?: 'dot' | 'bar' | 'ridge'
  title?: string
  /** what the genes' values are (the upstream analysis's fold change — see fcMeasure) */
  measure?: string
  /** the facet's comparison, named with the measure on the axis; unset when several share it */
  comparison?: string
  /** the upstream Compare's effect colours (with any of the plot's own on top); unset = the
   *  shared defaults */
  effectColors?: EffectColors
  /** every term group the source has in the dataset, in its fixed order (groupOrder.ts): a group's
   *  colour is its place here, so it's the same in every enrichment plot */
  groupOrder?: readonly string[]
  /** the term groups' palette (the plot's own, else the global one); unset = the global one */
  categorical?: readonly string[]
  /** stack the terms by significance alone, or by category first (in the fixed order), then by
   *  significance within each */
  termOrder?: 'significance' | 'category'
  /** with gene modules on: each term's module (terms in none absent) — the terms are stacked
   *  module by module, a bar beside each (chrome.ts moduleBars) */
  modules?: ReadonlyMap<string, string>
  /** the modules' palette (the plot's own, else the global one); unset = the categories' */
  moduleCategorical?: readonly string[]
}) {
  const mode = useUiTheme((s) => s.mode)
  // A term group's colour: its place in the source's fixed order, the same in every plot.
  const groupIndex = useMemo(() => groupIndexer(groupOrder), [groupOrder])
  // The groups a plot has, in that fixed order (any the order lacks after, as they came).
  const inGroupOrder = useCallback(
    (seen: string[]): string[] =>
      seen
        .map((c, i) => [c, groupIndex(c, i)] as const)
        .sort((a, b) => a[1] - b[1])
        .map(([c]) => c),
    [groupIndex]
  )
  const byCategory = termOrder === 'category'
  // A term's category's place in the fixed order (no category: after every one), for stacking by
  // category — the first at the top.
  const catRank = useCallback(
    (c: string | undefined): number => (c ? groupIndex(c, groupOrder.length) : Infinity),
    [groupIndex, groupOrder]
  )
  const upColor = effectColors?.up ?? EFFECT_COLOR.up
  const downColor = effectColors?.down ?? EFFECT_COLOR.down
  const noneColor = effectColors?.none ?? EFFECT_COLOR.none
  // The tile's width, so the group legend wraps to what fits instead of running off the edge (it
  // stays in the plot — not HTML beside it — so copies and downloads carry it).
  const { ref: boxRef, width: boxW, height: boxH } = useElementSize<HTMLDivElement>()
  // The tile's height, in 10px steps (0 = not measured yet) — to stack the dot plot's right-margin
  // keys in pixels under one another.
  const heightBudget = boxH > 0 ? Math.floor(boxH / 10) * 10 : 0
  // Room for the legend: the figure's width less its inset (chrome.ts); a fallback before
  // measuring. In 10px steps, so dragging a tile's edge rebuilds the figure only when the wrap
  // could change.
  const legendBudget = boxW > 0 ? Math.max(160, Math.floor((boxW - LEGEND_INSET) / 10) * 10) : 520
  // The figure's width for the labels / plot split (chrome.ts labelTextBudget), stepped with the
  // Results grid's columns — so a resize re-cuts the labels only as the tile passes a column, as
  // it will snap to (10px steps outside the grid).
  const pitch = useContext(GridPitchContext) || 10
  const figW = boxW > 0 ? Math.floor(boxW / pitch) * pitch : 0
  // Term groups to show — click a legend chip to show only its terms, click more to add them, click
  // a chosen one again to drop it; none chosen = every term. View state, not saved with the tile.
  // Modules likewise (with modules on): their chips choose modules, as the categories' do.
  const [onlyCats, setOnlyCats] = useState<string[]>([])
  const [onlyMods, setOnlyMods] = useState<string[]>([])
  const toggle = (c: string) => (cur: string[]) =>
    cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c]
  const onAnnotationClick = (name: string): void => {
    if (name.startsWith(CHIP)) setOnlyCats(toggle(name.slice(CHIP.length)))
    else if (name.startsWith(MODULE_CHIP)) setOnlyMods(toggle(name.slice(MODULE_CHIP.length)))
  }

  // The tile's legend switched off: no group chips and no size key (PlotlyChart drops the colour
  // bar) — and so no group filter either.
  const legendOff = useContext(PlotAxesContext)?.legend === false

  const { data, layout, labels, labelColor, boldTicks, genesById, memberIds, minWidth, minHeight } =
    useMemo(
      () =>
        enrichFigure({
          enrich,
          style,
          title,
          mode,
          legendBudget,
          heightBudget,
          figW,
          onlyCats,
          onlyMods,
          legendOff,
          measure,
          comparison,
          upColor,
          downColor,
          noneColor,
          groupIndex,
          inGroupOrder,
          categorical,
          byCategory,
          catRank,
          modules,
          moduleCategorical,
          groupOrder,
          top,
          onePerModule
        }),
      [
        enrich,
        style,
        title,
        mode,
        legendBudget,
        heightBudget,
        figW,
        onlyCats,
        onlyMods,
        legendOff,
        measure,
        comparison,
        upColor,
        downColor,
        noneColor,
        groupIndex,
        inGroupOrder,
        categorical,
        byCategory,
        catRank,
        modules,
        moduleCategorical,
        groupOrder,
        top,
        onePerModule
      ]
    )

  const pinIdsOf = useCallback((id: string) => genesById?.get(id) ?? null, [genesById])
  const memberIdsOf = useCallback((id: string) => memberIds?.get(id) ?? null, [memberIds])

  return (
    // Measured (for the legend's wrap width) and otherwise invisible — the chart fills it as before.
    // Never narrower than the labels' and the plot's minimums, nor shorter than its rows at a
    // label's line each: a smaller tile scrolls (its body already does) rather than squeezing the
    // plot to nothing or the labels over one another.
    <div ref={boxRef} style={{ width: '100%', height: '100%', minWidth, minHeight }}>
      <PlotlyChart
        data={data}
        layout={layout}
        labels={labels}
        labelColor={labelColor}
        labelsAbove
        boldTicks={boldTicks}
        // its own note when nothing is enriched (chrome.ts emptyLayout)
        emptyNote={false}
        onAnnotationClick={onAnnotationClick}
        // a click on a term's dot or bar selects its genes, in every plot
        pinIdsOf={pinIdsOf}
        // a module's bar focuses / selects its terms together
        memberIdsOf={memberIdsOf}
        // Its control bar would sit over the category chips (top right); drag-zoom and
        // double-click reset still work without it.
        controls="none"
      />
    </div>
  )
}
