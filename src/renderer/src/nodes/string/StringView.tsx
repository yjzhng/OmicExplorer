import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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
import { CHIP, type HoverInfo, MODULE_KEY } from './chrome'
import { networkFigure } from './figure'
import { mountHoverHighlight } from './hoverHighlight'
import { legendFigure, NET_MIN } from './legend'
import { LEGEND_INSET } from '../kit/views/legendLook'
import { layoutNetwork } from './networkLayout'
import { Empty } from '../kit/views/common'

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
  minSize: { w: 0, h: 0 },
  frame: { top: 0, bottom: 0, side: 0 }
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
  // resized either way. The legend runs from 20px in to a little clear of the right edge (the
  // enrichment plot's LEGEND_INSET); 4px steps so dragging an edge rebuilds only when the flow
  // could change.
  const { ref: boxRef, width: viewW, height: viewH } = useElementSize<HTMLDivElement>()
  const legendBudget = viewW > 0 ? Math.max(160, Math.floor((viewW - LEGEND_INSET) / 4) * 4) : 520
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
  const { layout, hover, minSize, frame } = legend ?? NO_LEGEND
  // The network takes the view's height first — as tall as the view leaves under its title, up to
  // the height its own shape takes at the view's width (any taller is blank above and under it),
  // at least its least — and the legend goes under it, scrolled to where the view runs out: so
  // resizing grows the network before the legend shows more.
  const aspect = useMemo(() => shapeOf(data), [data])
  // What the network took of its area when last drawn at this width, px: Plotly widens the axes
  // for the outer nodes' labels, which the shape alone can't foresee — so the area stops at the
  // drawn network, not past it (onGraphMount reads it after each draw).
  const [took, setTook] = useState<{ of: unknown; w: number; px: number } | null>(null)
  const tookNow = took && took.of === data && took.w === viewW ? took.px : Infinity
  const netH = Math.max(
    NET_MIN,
    Math.min(
      (Math.max(viewW, minSize.w) - frame.side) * aspect + NET_PAD,
      viewH - frame.top,
      tookNow
    )
  )
  const drawnFor = useRef({ of: data as unknown, w: viewW })
  useEffect(() => {
    drawnFor.current = { of: data, w: viewW }
  }, [data, viewW])
  // just the network and its legend: a taller view leaves room under the legend, never round the
  // network (a figure the view's height gave the network area the rest, blank over and under it)
  const figH = frame.top + netH + frame.bottom

  // Hover a node → highlight it + its neighbours + the connecting edges. Done imperatively (restyle
  // + overlay traces) so it never re-renders/resets the pan-zoom. Dims the base nodes/edges and draws
  // the incident edges and the node's closed neighbourhood on top.
  const onGraphMount = useCallback(
    (el: PlotlyGraphDiv) => {
      const unmount = hover ? mountHoverHighlight(el, hover) : undefined
      // after each draw: the share of its area's height the network took (the y axis gives up
      // the rest of its domain — legend.ts), so the next layout makes the area just that
      const onDrawn = (): void => {
        const fl = (el as unknown as { _fullLayout?: FullLayout })._fullLayout
        const d = fl?.yaxis?.domain
        const h = fl?._size?.h
        if (!d || !h || d[1] - d[0] > 0.995) return
        const px = Math.ceil(h * (d[1] - d[0]))
        const { of, w } = drawnFor.current
        setTook((t) => (t && t.of === of && t.w === w && t.px === px ? t : { of, w, px }))
      }
      const ev = el as unknown as {
        on: (e: string, cb: () => void) => void
        removeListener?: (e: string, cb: () => void) => void
      }
      ev.on('plotly_afterplot', onDrawn)
      return (unmounting?: boolean) => {
        ev.removeListener?.('plotly_afterplot', onDrawn)
        unmount?.(unmounting)
      }
    },
    [hover]
  )

  // the selection, for the "not in view" count (the plot's own highlight reads the store itself)
  const pinnedIds = useSelection((s) => s.pinnedIds)

  if (genes.length < 2) return <Empty>Need at least 2 significant genes for a network.</Empty>
  if (!all) return <Empty>No network read for this facet — re-run the plot.</Empty>
  // No network at any level (a query-only read at the lowest one found no interaction at all).
  if (net != null && levels != null && levels.size === 0)
    return (
      <Empty>
        No network — the query genes have no STRING interactions, even at confidence ≥{' '}
        {stringLevelScore('low')}. Raise max genes or add interactors.
      </Empty>
    )
  if (net != null && nConnected === 0)
    return (
      <Empty>
        No interacting genes at this confidence — lower the confidence or raise max genes.
      </Empty>
    )

  // A cluster chip selects its module's genes (pins them, as a volcano legend click does); again
  // clears them.
  const toggleModule = (ci: number): void => {
    const ids = moduleIds[ci]
    if (ids?.length) useSelection.getState().togglePins(ids)
  }
  // A hull's module id → its genes, which a click on the hull selects (PlotlyChart's pinIdsOf).
  const pinIdsOf = (id: string): string[] | null =>
    id.startsWith(MODULE_KEY) ? (moduleIds[Number(id.slice(MODULE_KEY.length))] ?? []) : null
  const onAnnotationClick = (name: string): void => {
    if (name.startsWith(CHIP)) toggleModule(Number(name.slice(CHIP.length)))
  }

  // Selected genes this network doesn't draw (filtered out by the confidence or the node cap, or
  // not in it at all) — said top-right, so a selection that lights nothing here explains itself.
  const notInView = hover ? [...pinnedIds].filter((id) => !hover.indexByFocus.has(id)).length : 0

  return (
    // The view, measured (the legend's flow width, the network's height); the figure in it as tall
    // as the network and the legend under it need — past the view, the area it's in scrolls.
    <div ref={boxRef} style={{ width: '100%', height: '100%' }}>
      <div
        style={{
          position: 'relative',
          width: '100%',
          minWidth: minSize.w,
          height: figH || '100%'
        }}
      >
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
      </div>
    </div>
  )
}

/** Room past the network's drawn extent for its biggest node markers and hull outlines, px. */
const NET_PAD = 24

/** The network's shape: its height over its width, over everything drawn (hulls, edges, nodes) —
 *  1 (square) before there's anything. */
function shapeOf(data: readonly unknown[]): number {
  let x0 = Infinity
  let x1 = -Infinity
  let y0 = Infinity
  let y1 = -Infinity
  for (const t of data as { x?: unknown; y?: unknown }[]) {
    const xs = t.x as (number | null)[] | undefined
    const ys = t.y as (number | null)[] | undefined
    if (!Array.isArray(xs) || !Array.isArray(ys)) continue
    for (let i = 0; i < xs.length; i++) {
      const x = xs[i]
      const y = ys[i]
      if (typeof x !== 'number' || typeof y !== 'number') continue
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
  }
  return x1 > x0 && y1 > y0 ? (y1 - y0) / (x1 - x0) : 1
}

/** What a drawn figure tells about its y axis: the share of the plot area it takes, and the area. */
interface FullLayout {
  yaxis?: { domain?: [number, number] }
  _size?: { h: number }
}
