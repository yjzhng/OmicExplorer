import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { FcHeatmapData } from '../../engine'
import { ROLE_DEFAULTS, type PaletteRef } from '../../ui/color/palettes'
import { PlotlyChart } from '../../ui/plot/PlotlyChart'
import { truncatedTicks } from '../../ui/plot/plotAxes'
import {
  bindHeatmapFocus,
  type PickedSamples,
  GENE_TICK_PX,
  LINK_DELAY
} from '../../ui/plot/heatmapFocus'
import { CATEGORICAL, PALETTES, withAlpha } from '../../ui/app/theme'
import { useSelection } from '../../ui/plot/useSelection'
import { useUiTheme } from '../../ui/app/useUiTheme'
import type { LevelPalettes } from './trackColours'
import { buildFcTracks, transpose } from './fcTracks'
import { barAt, type GeneBars } from './dendrogram'
import { type ClusterSide, fcHeatmapFigure, fcTrees } from './fcFigure'

/** How strongly a hovered heatmap veils the cells outside the hovered row and column. */
const HOVER_VEIL = 0.65
/** ms after its first draw a heatmap that hasn't settled (see `settled`) is shown anyway. */
const SETTLE_MS = 1000

const NO_CLUSTER_SIDE: ClusterSide = { max: 0, modules: false, tree: false, colors: CATEGORICAL }

/** log₂FC heatmap of genes × comparison columns on a diverging red/blue scale centred at 0
 *  (red = up, blue = down). Portrait keeps genes down y (comparisons across the top); landscape
 *  transposes so genes run across x. */
export function FcHeatmapView({
  data,
  title,
  orient = 'portrait',
  palette = ROLE_DEFAULTS.fc,
  geneSide = NO_CLUSTER_SIDE,
  condSide = NO_CLUSTER_SIDE,
  unsigned = false,
  condBar = false,
  levels
}: {
  data: FcHeatmapData
  /** the cells are unsigned effect sizes (a two-way ANOVA's terms): drawn from 0 on the palette's
   *  upper half */
  unsigned?: boolean
  title?: string
  orient?: 'landscape' | 'portrait'
  /** the fold-change palette (its low end down, its middle 0, its high end up) */
  palette?: PaletteRef
  /** the gene rows' and the condition (comparison) columns' clustering looks. A side's tree sits
   *  to the cells' right when it runs along y, above them along x — clear of the labels. */
  geneSide?: ClusterSide
  condSide?: ClusterSide
  /** draw the condition tracks along the comparison columns (see buildFcTracks) */
  condBar?: boolean
  /** the numeric conditions' track palettes (and which conditions are numeric) */
  levels?: LevelPalettes
}) {
  const mode = useUiTheme((s) => s.mode)
  // The tile's size, for how many gene labels fit along the gene axis.
  const wrapRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  // The plot area as Plotly last laid it out (the tile less its margins, which the gene labels
  // size) — what the dendrogram strips are shared out of, so the pixel-drawn cluster bars and the
  // trees behind them meet where intended — and the gene axis's own length, which the gene ticks
  // are spaced along. Null until the first draw: a rough guess stands in.
  const [area, setArea] = useState<{ w: number; h: number; gene: number } | null>(null)
  // Hidden until it settles: the first draw lays the gene ticks out along a guessed axis, and the
  // labels the measured one takes move the margin — the plot would jump sideways as it opened.
  // Shown at the first draw whose ticks are the measured axis's and whose area held still (the
  // spinner stays up meanwhile), or SETTLE_MS after the first draw if it never does.
  const [settled, setSettled] = useState(false)
  const lastReadRef = useRef<{ w: number; h: number; gene: number } | null>(null)
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(settleTimerRef.current), [])
  useLayoutEffect(() => {
    const el = wrapRef.current
    if (!el) return
    // hidden (its tab left, 0×0): keep the last size rather than redraw for nobody (HeatmapView)
    const measure = (): void => {
      if (el.clientWidth === 0 && el.clientHeight === 0) return
      setSize({ w: el.clientWidth, h: el.clientHeight })
    }
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    measure()
    return () => ro.disconnect()
  }, [])

  // The cells' arrays (the genes × columns part) and the trees' cuts and lines don't depend on the
  // tile's size: built once per data/look, so a resize — or the area settling after a draw —
  // hands Plotly the same arrays, and it re-lays the plot out instead of recalculating every cell.
  const cells = useMemo(() => {
    const landscape = orient === 'landscape'
    return {
      z: landscape ? transpose(data.z) : data.z,
      // each cell's gene uniqID: PlotlyChart's linked hover and click-to-pin read it
      customdata: landscape
        ? data.columns.map(() => data.geneIds)
        : data.geneIds.map((id) => data.columns.map(() => id))
    }
  }, [data, orient])
  const trees = useMemo(
    () => fcTrees(data, orient, geneSide, condSide),
    [data, orient, geneSide, condSide]
  )
  const tracks = useMemo(
    () =>
      condBar && levels
        ? buildFcTracks(data, orient === 'landscape', PALETTES[mode].panel, levels)
        : null,
    [data, orient, condBar, levels, mode]
  )

  const {
    data: traces,
    layout,
    geneBars,
    condBars
  } = useMemo(
    () =>
      fcHeatmapFigure({
        data,
        cells,
        trees,
        tracks,
        title,
        orient,
        mode,
        size,
        area,
        palette,
        unsigned
      }),
    [data, cells, trees, tracks, title, orient, mode, size, area, palette, unsigned]
  )

  // Clicking a gene cluster's bar selects its genes (a second click unselects them) — as a legend
  // group does. Clicking a condition cluster's bar picks its columns, adding to any picked already
  // (again: unpicks them): they light, and with genes selected only the block the two make does
  // (heatmapFocus). Shapes take no
  // Plotly events, so the bars are found by the pointer's position.
  const barsRef = useRef<{ bars: GeneBars | null; cond: GeneBars | null; ids: string[] }>({
    bars: null,
    cond: null,
    ids: []
  })
  useLayoutEffect(() => {
    barsRef.current = { bars: geneBars, cond: condBars, ids: data.geneIds }
  }, [geneBars, condBars, data.geneIds])
  // The picked columns (each picked condition cluster's first and last), read by the focus at
  // each draw.
  const pickRef = useRef<{ spans: Array<[number, number]>; redraw: Set<() => void> }>({
    spans: [],
    redraw: new Set()
  })
  const picked = useMemo(
    (): PickedSamples => ({
      get: () => {
        const out = new Set<number>()
        for (const [a, b] of pickRef.current.spans) for (let i = a; i <= b; i++) out.add(i)
        return out
      },
      subscribe: (redraw) => {
        pickRef.current.redraw.add(redraw)
        return () => pickRef.current.redraw.delete(redraw)
      }
    }),
    []
  )
  const pick = (spans: Array<[number, number]>): void => {
    pickRef.current.spans = spans
    for (const redraw of pickRef.current.redraw) redraw()
  }
  // new columns (a re-run, a re-cluster, the bars switched or cut otherwise): the pick no longer
  // stands for them
  useEffect(() => pick([]), [data, orient, condSide])
  const bindBars = (el: HTMLElement & { _fullLayout?: unknown }): (() => void) => {
    const hitOn = (bars: GeneBars | null, e: MouseEvent): [number, number] | null => {
      const sz = (el._fullLayout as { _size?: { l: number; t: number; w: number; h: number } })
        ?._size
      if (!bars || !sz) return null
      const r = el.getBoundingClientRect()
      return barAt(bars, e.clientX - r.left - sz.l, e.clientY - r.top - sz.t, sz.w, sz.h)
    }
    const hit = (e: MouseEvent): boolean =>
      !!hitOn(barsRef.current.bars, e) || !!hitOn(barsRef.current.cond, e)
    const onClick = (e: MouseEvent): void => {
      const g = hitOn(barsRef.current.bars, e)
      if (g) return useSelection.getState().togglePins(barsRef.current.ids.slice(g[0], g[1] + 1))
      const c = hitOn(barsRef.current.cond, e)
      if (!c) return
      const now = pickRef.current.spans
      const on = now.some(([a, b]) => a === c[0] && b === c[1])
      pick(on ? now.filter(([a, b]) => a !== c[0] || b !== c[1]) : [...now, c])
    }
    // a pointer over a bar says it can be clicked (Plotly's drag layer sets its own elsewhere)
    let over = false
    const onMove = (e: MouseEvent): void => {
      const now = hit(e)
      if (now === over) return
      over = now
      const drag = el.querySelector<HTMLElement>('.nsewdrag')
      el.style.cursor = now ? 'pointer' : ''
      if (drag) drag.style.cursor = now ? 'pointer' : ''
    }
    el.addEventListener('click', onClick)
    el.addEventListener('mousemove', onMove)
    return () => {
      el.removeEventListener('click', onClick)
      el.removeEventListener('mousemove', onMove)
    }
  }

  return (
    <div ref={wrapRef} style={{ width: '100%', height: '100%' }}>
      <PlotlyChart
        controls="none"
        data={traces}
        layout={layout}
        style={settled ? undefined : { opacity: 0 }}
        // the other plots follow a hover once it rests (a sweep down the rows redraws none)
        linkDelay={LINK_DELAY}
        // the lit genes (hovered here or elsewhere, pinned) and hovered column — see heatmapFocus
        onGraphMount={(el) => {
          const unbind = bindHeatmapFocus(el, withAlpha(PALETTES[mode].panel, HOVER_VEIL), {
            landscape: orient === 'landscape',
            geneLabels: data.genes,
            tickPx: GENE_TICK_PX,
            labelInk: PALETTES[mode].text,
            labelBg: PALETTES[mode].panel,
            geneIds: data.geneIds,
            picked
          })
          // After each draw, the plot area Plotly settled on (kept unless it moved a pixel, so a
          // relayout from it doesn't loop).
          const ev = el as unknown as {
            on: (e: string, cb: () => void) => void
            removeListener?: (e: string, cb: () => void) => void
            _fullLayout?: {
              _size?: { w: number; h: number }
              xaxis?: { _length?: number; tickvals?: unknown[] }
              yaxis?: { _length?: number; tickvals?: unknown[] }
            }
          }
          const read = (): void => {
            const fl = ev._fullLayout
            const sz = fl?._size
            const ga = orient === 'landscape' ? fl?.xaxis : fl?.yaxis
            const gene = ga?._length
            if (!sz || !gene) return
            if (!settled) {
              settleTimerRef.current ??= setTimeout(() => setSettled(true), SETTLE_MS)
              const last = lastReadRef.current
              const still =
                !!last &&
                Math.abs(last.w - sz.w) < 1 &&
                Math.abs(last.h - sz.h) < 1 &&
                Math.abs(last.gene - gene) < 1
              lastReadRef.current = { w: sz.w, h: sz.h, gene }
              const want = truncatedTicks(data.genes, gene, GENE_TICK_PX).tickvals
              const live = ga.tickvals ?? []
              if (still && live.length === want.length && want.every((v, i) => live[i] === v))
                setSettled(true)
            }
            setArea((a) =>
              a &&
              Math.abs(a.w - sz.w) < 1 &&
              Math.abs(a.h - sz.h) < 1 &&
              Math.abs(a.gene - gene) < 1
                ? a
                : { w: sz.w, h: sz.h, gene }
            )
          }
          ev.on('plotly_afterplot', read)
          read()
          const unbindBars = bindBars(el as unknown as HTMLElement)
          return () => {
            unbind()
            unbindBars()
            ev.removeListener?.('plotly_afterplot', read)
          }
        }}
      />
    </div>
  )
}
