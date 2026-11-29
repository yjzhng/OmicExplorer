import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { usePlotCached } from '../../ui/plot/plotCache'
import type { PlotlyGraphDiv } from 'plotly.js-strict-dist-min'

import type { CompareResultRow } from '../../engine'
import {
  buildStringModel,
  stringNetFromResponse,
  stringQueryGenes,
  stringSendLimit,
  type StringGene,
  stringLevelScore,
  stringLevelsFromScore,
  stringVariant,
  type StringAll,
  type StringLevel
} from '../../ui/plot/stringModel'
import { useElementSize } from '../../dashboard/useElementSize'
import { PlotlyChart, type PlotLabel } from '../../ui/plot/PlotlyChart'
import { useSelection } from '../../ui/plot/useSelection'
import { ROLE_DEFAULTS, paletteScale, type PaletteRef } from '../../ui/color/palettes'
import { UI } from '../../ui/app/theme'
import { useUiTheme } from '../../ui/app/useUiTheme'
import { STRING_OUTLINE, type StringConfig } from '../../graph/config/enrich'
import { CHIP, type HoverInfo, type LegChip, MODULE_KEY, MORE } from './chrome'
import { networkFigure } from './figure'
import { mountHoverHighlight } from './hoverHighlight'
import { legendFigure } from './legend'
import { layoutNetwork } from './networkLayout'
import { MoreClusters } from './MoreClusters'

/** What's drawn while there's no network (module-level, so it's the same objects every render). */
const NO_GRAPH = {
  data: [] as unknown[],
  nConnected: 0,
  labels: [] as PlotLabel[],
  labelColor: undefined as string | undefined,
  moduleIds: [] as string[][]
}
const NO_LEGEND = {
  layout: {} as Record<string, unknown>,
  hover: undefined as HoverInfo | undefined,
  more: { at: -1, items: [] as LegChip[] }
}

/**
 * STRING PPI network for the top differential genes, laid out force-directed and drawn as nodes
 * (log₂FC colour, degree size) over confidence-scored edges. Territories come from Markov clustering
 * of the interactions. Optionally pulls in first-shell interactors (proteins that connect to the
 * query set) as context; query genes get a black outline, interactors a background one (both
 * settable — `outlines`).
 * All data is read locally from the cached organism files (fetched in the import).
 */
export function StringView({
  rows,
  displayMap,
  annotationMap,
  all,
  level,
  maxGenes,
  capOptions,
  addInteractors = false,
  title,
  onLevels,
  palette,
  outlines
}: {
  rows: CompareResultRow[]
  displayMap?: Record<string, string>
  annotationMap?: Record<string, Record<string, string>>
  /** this facet's network for every setting, from the plot's run (graph/run/plotRun.ts); undefined
   *  when the run read none for it */
  all: StringAll | undefined
  /** the confidence level drawn */
  level: StringLevel
  maxGenes: number
  /** the gene caps the run covered (its result's caps) — switching between them only
   *  re-renders; unset = just `maxGenes` */
  capOptions?: number[]
  /** also pull in first-shell interactors of the query set; they count toward `maxGenes` */
  addInteractors?: boolean
  title?: string
  /** report the confidence levels at which this setting has any network (null = unknown, until
   *  the read is back), so the tile can grey out the empty ones and resolve its "auto" level.
   *  Omitted (e.g. export) = not reported. */
  onLevels?: (levels: Set<StringLevel> | null) => void
  /** the fold-change palette the nodes are coloured on (the plot's own, else the global one) */
  palette?: PaletteRef
  /** the nodes' outline widths and colours (the plot's config); unset = the defaults */
  outlines?: Pick<
    StringConfig,
    'queryOutline' | 'queryOutlineColor' | 'interactorOutline' | 'interactorOutlineColor'
  >
}) {
  const mode = useUiTheme((s) => s.mode)
  // The tile's width, so the cluster legend flows into what fits — and re-flows as the tile is
  // resized either way. The plot area is the width less its margins (6 left, 60 right); 20px steps
  // so dragging an edge rebuilds only when the flow could change.
  const { ref: boxRef, width: boxW } = useElementSize<HTMLDivElement>()
  const legendBudget = boxW > 0 ? Math.max(160, Math.floor((boxW - 74) / 20) * 20) : 520
  // The "+N more" chip's open list: where it opens, and the legend it belongs to.
  const [moreOpen, setMoreOpen] = useState<{ at: DOMRect; of: unknown } | null>(null)
  // Whether that list is open, for the legend's imperative re-texting (a closed list folding an
  // active cluster says so on its chip), and the mount's re-text, to call when it opens or closes.
  const moreOpenRef = useRef(false)
  const legendRefresh = useRef<(() => void) | null>(null)
  // The nodes' log₂FC on the fold-change palette (the plot's own, else the global one).
  const fcScale = useMemo(() => paletteScale(palette ?? ROLE_DEFAULTS.fcObject), [palette])

  // The caps one read covers (always including the one drawn), and the widest query among them —
  // significant genes, one per feature (max |log₂FC|), strongest first. A smaller cap's query is a
  // prefix of it. (A cap sends a multiple of itself — stringSendLimit — since only connected genes
  // are drawn.)
  const capKey = (capOptions ?? []).join(',')
  const caps = useMemo(
    () =>
      [...new Set([...(capKey ? capKey.split(',').map(Number) : []), maxGenes])].sort(
        (a, b) => a - b
      ),
    [capKey, maxGenes]
  )
  const widest = useMemo<StringGene[]>(
    () => stringQueryGenes(rows, displayMap, annotationMap, stringSendLimit(caps[caps.length - 1])),
    [rows, displayMap, annotationMap, caps]
  )
  // This setting's query: the drawn cap's prefix of the widest.
  const genes = useMemo(
    () => widest.slice(0, Math.max(2, stringSendLimit(maxGenes))),
    [widest, maxGenes]
  )

  // The setting drawn — and the best link score its kind of network draws from at any level
  // (query–query, or query–anything with interactors), which says the levels that have a network.
  const reply = useMemo(
    () => (all ? stringVariant(all, genes, caps, maxGenes, level, addInteractors) : null),
    [all, genes, caps, maxGenes, level, addInteractors]
  )
  const net = useMemo(() => (reply ? stringNetFromResponse(reply, genes) : null), [reply, genes])
  const best = reply ? ((addInteractors ? reply.maxLinkScore : reply.maxQueryScore) ?? null) : null

  // Which levels have a network: from the read's best score; none at all when there aren't 2
  // significant genes to make one (nothing is read); unknown until the read is back.
  const tooFew = genes.length < 2
  const levels = useMemo(
    () => (tooFew ? new Set<StringLevel>() : stringLevelsFromScore(best)),
    [tooFew, best]
  )
  useEffect(() => {
    onLevels?.(levels)
  }, [levels, onLevels])

  const qLine = outlines?.queryOutline ?? STRING_OUTLINE
  const qInk = outlines?.queryOutlineColor
  const iLine = outlines?.interactorOutline ?? STRING_OUTLINE
  const iInk = outlines?.interactorOutlineColor
  // The network's model — what's drawn, its modules and their labels — shared with the
  // background export of the tile's tables (stringModel.ts), and its force layout. The costly
  // part (Markov clustering, the layout), so it's cached on what it's built from alone: a resize
  // (legendBudget), a theme flip or an outline change never re-runs it.
  // Kept app-wide (ui/plot/plotCache): the tile shown again takes the network it laid out.
  const model = usePlotCached('stringModel', [net, genes, annotationMap, maxGenes], () => {
    if (!net) return null
    const m = buildStringModel(net, genes, annotationMap, maxGenes)
    return { ...m, pos: layoutNetwork(m.vis.length, m.eIdx, 0x1a2b3c) }
  })
  // The traces, labels and hover geometry — none of it depends on the tile's width, so a resize
  // hands the chart the SAME traces (only the legend's layout below re-flows).
  const graph = useMemo(
    () => (model ? networkFigure(model, mode, fcScale, qLine, qInk, iLine, iInk) : null),
    [model, mode, fcScale, qLine, qInk, iLine, iInk]
  )
  // The cluster legend, and the layout carrying it: re-flowed to the tile's width.
  const legend = useMemo(
    () => (model && graph ? legendFigure(model, graph, mode, title, legendBudget) : null),
    [model, graph, mode, title, legendBudget]
  )
  const { data, nConnected, labels, labelColor, moduleIds } = graph ?? NO_GRAPH
  const { layout, hover, more } = legend ?? NO_LEGEND

  // Hover a node → highlight it + its neighbours + the connecting edges. Done imperatively (restyle
  // + overlay traces) so it never re-renders/resets the pan-zoom. Dims the base nodes/edges and draws
  // the incident edges and the node's closed neighbourhood on top.
  const onGraphMount = useCallback(
    (el: PlotlyGraphDiv) =>
      hover ? mountHoverHighlight(el, hover, moreOpenRef, legendRefresh) : undefined,
    [hover]
  )

  // Open only for the legend it was opened from: a new network (another level, cap, facet) has
  // other chips, so its list starts closed.
  const moreAt = moreOpen && moreOpen.of === more ? moreOpen.at : null
  const moreIsOpen = moreAt != null
  useEffect(() => {
    moreOpenRef.current = moreIsOpen
    legendRefresh.current?.()
  }, [moreIsOpen])
  // the selection, for the "not in view" count (the plot's own highlight reads the store itself)
  const pinnedIds = useSelection((s) => s.pinnedIds)

  if (genes.length < 2) return <Center>Need at least 2 significant genes for a network.</Center>
  if (!all) return <Center>No network read for this facet — re-run the plot.</Center>
  // No network at any level (a query-only read at the lowest one found no interaction at all).
  if (net != null && levels != null && levels.size === 0)
    return (
      <Center>
        No network — the query genes have no STRING interactions, even at confidence ≥{' '}
        {stringLevelScore('low')}. Raise max genes or add interactors.
      </Center>
    )
  if (net != null && nConnected === 0)
    return (
      <Center>
        No interacting genes at this confidence — lower the confidence or raise max genes.
      </Center>
    )

  // A cluster chip selects its module's genes (pins them, as a volcano legend click does); again
  // clears them. "+N more" opens (or closes) the folded clusters' list, under the chip.
  const toggleModule = (ci: number): void => {
    const ids = moduleIds[ci]
    if (ids?.length) useSelection.getState().togglePins(ids)
  }
  // A hull's module id → its genes, which a click on the hull selects (PlotlyChart's pinIdsOf).
  const pinIdsOf = (id: string): string[] | null =>
    id.startsWith(MODULE_KEY) ? (moduleIds[Number(id.slice(MODULE_KEY.length))] ?? []) : null
  const onAnnotationClick = (name: string): void => {
    if (name === MORE) {
      const el = boxRef.current?.querySelector(`.annotation[data-index="${more.at}"]`)
      setMoreOpen(moreAt || !el ? null : { at: el.getBoundingClientRect(), of: more })
      return
    }
    if (name.startsWith(CHIP)) toggleModule(Number(name.slice(CHIP.length)))
  }

  // Selected genes this network doesn't draw (filtered out by the confidence or the node cap, or
  // not in it at all) — said top-right, so a selection that lights nothing here explains itself.
  const notInView = hover ? [...pinnedIds].filter((id) => !hover.indexByFocus.has(id)).length : 0

  return (
    // Measured (for the legend's flow width) and otherwise invisible — the chart fills it.
    <div ref={boxRef} style={{ position: 'relative', width: '100%', height: '100%' }}>
      <PlotlyChart
        controls="none"
        data={data}
        layout={layout}
        labels={labels}
        labelColor={labelColor}
        onGraphMount={onGraphMount}
        onAnnotationClick={onAnnotationClick}
        pinIdsOf={pinIdsOf}
        labelsInPlace
      />
      {notInView > 0 && (
        <div
          style={{
            position: 'absolute',
            top: 6,
            right: 10,
            pointerEvents: 'none',
            fontSize: 11,
            fontFamily: 'system-ui, sans-serif',
            color: UI.textMuted
          }}
        >
          {notInView}/{pinnedIds.size} selected not in view
        </div>
      )}
      {moreAt && more.items.length > 0 && (
        <MoreClusters
          anchor={moreAt}
          items={more.items}
          moduleIds={moduleIds}
          onToggle={toggleModule}
          onClose={() => setMoreOpen(null)}
        />
      )}
    </div>
  )
}

/** Small centered message, matching the dashboard's empty-state look. */
function Center({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        textAlign: 'center',
        fontSize: 12,
        color: 'var(--text-muted)'
      }}
    >
      {children}
    </div>
  )
}
