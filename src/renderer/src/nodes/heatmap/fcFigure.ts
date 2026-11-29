/** The fold-change heatmap's figure, pure: the cells (their colour scale capped at the 99th
 *  percentile), the gene and comparison axes, the condition tracks' band, and each side's
 *  clustering — its tree in a strip on its own axes, its cluster bars drawn in px off the cells'
 *  edge — with where those bars lie for a click (GeneBars). FcHeatmapView memoises the trees and
 *  the figure apart, so a resize re-lays the plot out on the same cell arrays. */
import type { FcHeatmapData } from '../../engine'
import { paletteRange, type PaletteRef, paletteScale } from '../../ui/color/palettes'
import { tooltip } from '../../ui/plot/condTooltip'
import { truncatedTicks } from '../../ui/plot/plotAxes'
import { GENE_TICK_PX } from '../../ui/plot/heatmapFocus'
import { axisBase, PALETTES, PLOT_TEXT, plotBase } from '../../ui/app/theme'
import type { ThemeMode } from '../../ui/app/useUiTheme'
import { type buildFcTracks, TRACK_BAND_GAP_PX, TRACK_MAX_FRAC, TRACK_PX } from './fcTracks'
import {
  CLUSTER_BAR_PX,
  cutTree,
  DENDRO_GAP_PX,
  DENDRO_MAX_FRAC,
  DENDRO_PX,
  evenHeights,
  type GeneBars,
  treeLine
} from './dendrogram'

/** The colour bar's shortest length (px): Plotly pads it 10px at each end and throws ("axis
 *  scaling") on one shorter than that. */
const COLORBAR_MIN_PX = 40

/** One side's clustering look (the gene rows', or the condition columns'). */
export interface ClusterSide {
  /** the tree cut into at most this many clusters (see cutTree) — for `modules` */
  max: number
  /** a coloured bar per cluster along its rows / columns, with or without the tree */
  modules: boolean
  /** the clustering tree, beside the cells (leaves facing them) */
  tree: boolean
  /** the cluster bars' colours, cycled in row order */
  colors: readonly string[]
}

/** Each side's tree, cut and drawn — they don't depend on the tile's size. */
export function fcTrees(
  data: FcHeatmapData,
  orient: 'landscape' | 'portrait',
  geneSide: ClusterSide,
  condSide: ClusterSide
) {
  const landscape = orient === 'landscape'
  // The trees, each in a strip on its own axes (a category axis can't take positions), its
  // position axis spanning the cells' range so the leaves line up with the rows / columns.
  // The side along y (to the cells' right) and along x (above them).
  const yLook = landscape ? condSide : geneSide
  const xLook = landscape ? geneSide : condSide
  const shown = (l: ClusterSide): boolean => l.tree || l.modules
  const yTree = shown(yLook) ? (landscape ? data.colTree : data.rowTree) : undefined
  const xTree = shown(xLook) ? (landscape ? data.rowTree : data.colTree) : undefined
  // Each tree's cut: the genes' and the comparisons' own.
  const yCut = yLook.modules ? yLook.max : 0
  const xCut = xLook.modules ? xLook.max : 0
  const yCl = yTree ? cutTree(yTree, yCut) : null
  const xCl = xTree ? cutTree(xTree, xCut) : null
  return {
    yLook,
    xLook,
    yCl,
    xCl,
    yLine: yCl && yLook.tree ? treeLine(evenHeights(yCl.links), false) : null,
    xLine: xCl && xLook.tree ? treeLine(evenHeights(xCl.links), true) : null
  }
}

/** The trees as fcTrees cuts and draws them. */
export type FcTrees = ReturnType<typeof fcTrees>

/** The heatmap's traces and layout, and where its gene and condition cluster bars lie. */
export function fcHeatmapFigure(o: {
  data: FcHeatmapData
  /** the cells' arrays, oriented (FcHeatmapView's `cells`) */
  cells: { z: (number | null)[][]; customdata: string[][] }
  trees: FcTrees
  tracks: ReturnType<typeof buildFcTracks> | null
  title: string | undefined
  orient: 'landscape' | 'portrait'
  mode: ThemeMode
  /** the tile's size, px */
  size: { w: number; h: number }
  /** the plot area as Plotly last laid it out (null before the first draw) */
  area: { w: number; h: number; gene: number } | null
  palette: PaletteRef
  unsigned: boolean
}): {
  data: Record<string, unknown>[]
  layout: Record<string, unknown>
  geneBars: GeneBars | null
  condBars: GeneBars | null
} {
  const { data, cells, trees, tracks, title, orient, mode, size, area, palette, unsigned } = o
  let geneBars: GeneBars | null = null
  let condBars: GeneBars | null = null
  const p = PALETTES[mode]
  const landscape = orient === 'landscape'
  // the colour limit (the 99th percentile of |log₂FC|); beyond it the colour saturates, and
  // the colour bar's ends say so (≥ / ≤) — the hover still gives each cell's own value
  const m = data.colorMax
  const capped = data.absMax > m
  const r = (v: number): string => (Math.abs(v) >= 10 ? v.toFixed(0) : v.toFixed(1))
  const capTicks = capped
    ? unsigned
      ? {
          tickmode: 'array',
          tickvals: [0, m / 2, m],
          ticktext: ['0', r(m / 2), `≥ ${r(m)}`]
        }
      : {
          tickmode: 'array',
          tickvals: [-m, -m / 2, 0, m / 2, m],
          ticktext: [`≤ ${r(-m)}`, r(-m / 2), '0', r(m / 2), `≥ ${r(m)}`]
        }
    : {}
  const trace: Record<string, unknown> = {
    type: 'heatmap',
    z: cells.z,
    x: landscape ? data.genes : data.columns,
    y: landscape ? data.columns : data.genes,
    customdata: cells.customdata,
    // The fold-change palette, symmetric about 0: down its low end, up its high end. Unsigned
    // effect sizes (a two-way ANOVA's terms): its upper half, from its centre (0) out.
    ...(unsigned
      ? { colorscale: paletteRange(palette, 0.5, 1), zmin: 0, zmax: m }
      : { colorscale: paletteScale(palette), zmid: 0, zmin: -m, zmax: m }),
    // Three quarters of the plot area as Plotly last laid it out (30% of the tile's height
    // before the first draw), centred on the plot — in px, never shorter than COLORBAR_MIN_PX:
    // long comparison labels (angled under the cells) can leave a small tile a plot area of a
    // few dozen px, a bar a share of it shorter than Plotly's 10px padding at each end, and
    // Plotly throws ("axis scaling") — the tile shows its error box. Kept within the area, so
    // the bar never pushes the margins (and the area) about.
    colorbar: {
      title: { text: unsigned ? 'effect (log₂)' : 'log₂FC', side: 'right' },
      thickness: 12,
      lenmode: 'pixels',
      len: Math.max(COLORBAR_MIN_PX, area ? 0.75 * area.h : 0.3 * size.h),
      y: 0.5,
      yanchor: 'middle',
      ...capTicks
    },
    hovertemplate: tooltip(
      {
        title: landscape ? '%{x}' : '%{y}',
        conds: [['condition', landscape ? '%{y}' : '%{x}']],
        values: [[unsigned ? 'effect (log₂)' : 'log₂FC', '%{z:.2f}']]
      },
      p.textMuted,
      { template: true }
    )
  }
  const geneAxis = {
    ...axisBase(p),
    title: 'gene',
    automargin: true,
    tickfont: { size: PLOT_TEXT.dense },
    // Gene names cut short like every plot's (the full name is in the hover), spaced along the
    // gene axis as last laid out — the same ticks heatmapFocus draws there. A guess at its
    // length (before the first draw) gave other ticks than heatmapFocus's: each render put the
    // guessed ones back, their labels moved the margin, the margin moved the area, and the
    // area re-rendered — the gene-side edge shook.
    ...truncatedTicks(
      data.genes,
      area?.gene ?? (landscape ? size.w - 140 : size.h - 75),
      GENE_TICK_PX
    ),
    ...(landscape ? { tickangle: -45 } : {})
  }
  const compAxis = {
    ...axisBase(p),
    title: data.columnsTitle ?? 'comparison',
    automargin: true,
    tickfont: { size: PLOT_TEXT.dense },
    ...(landscape ? {} : { tickangle: -45 })
  }
  const lay: Record<string, unknown> = {
    ...plotBase(p),
    title: title ? { text: title, font: { size: PLOT_TEXT.heading } } : undefined,
    xaxis: landscape ? geneAxis : compAxis,
    yaxis: landscape ? compAxis : geneAxis
  }
  const traces: Record<string, unknown>[] = [trace]
  // The trees (cut and drawn above): each in a strip on its own axes.
  const { yLook, xLook, yCl, xCl, yLine, xLine } = trees
  const nX = landscape ? data.genes.length : data.columns.length
  const nY = landscape ? data.columns.length : data.genes.length
  // The strips are laid out in shares of the plot (from its rough size); the bars are drawn
  // in pixels off the cells' edge (paper-anchored shapes), so their gap and thickness match
  // exactly on both sides. A strip starts just past its bars — the bars sit on top, so a
  // rough size never shows the stems short of them or through them.
  const plotW = area?.w ?? size.w - 140
  const plotH = area?.h ?? size.h - 120
  const share = (px: number, len: number): number => (len > 0 ? px / len : 0.01)
  // One depth in px for both strips (the shorter side's cap applies to both), as a share of
  // each side's length.
  const depthPx =
    plotW > 0 && plotH > 0
      ? Math.min(DENDRO_PX, DENDRO_MAX_FRAC * Math.min(plotW, plotH))
      : DENDRO_PX
  const frac = (len: number): number => (len > 0 ? depthPx / len : DENDRO_MAX_FRAC / 2)
  const offPx = (cl: ReturnType<typeof cutTree> | null): number =>
    DENDRO_GAP_PX + (cl?.clusters.length ? CLUSTER_BAR_PX - 1 : 0)
  const offX = share(offPx(yCl), plotW)
  const offY = share(offPx(xCl), plotH)
  // A side shows when it has a tree to draw or bars (modules alone: no tree strip).
  const ySide = !!yCl && (yLook.tree || yCl.clusters.length > 0)
  const xSide = !!xCl && (xLook.tree || xCl.clusters.length > 0)
  // Where the cells and the tracks end — the edge the cluster bars and trees stand off.
  const xEnd = ySide ? 1 - (yLook.tree ? frac(plotW) : 0) - offX : 1
  const yEnd = xSide ? 1 - (xLook.tree ? frac(plotH) : 0) - offY : 1
  // The condition tracks: a band along the comparison columns between the cells and the
  // comparisons' cluster bars and tree — above the cells in portrait, right of them in landscape.
  // Sized in px off the plot's length — but never more than TRACK_MAX_FRAC of the cells' side: a
  // short tile (or a rough size before the first draw) would otherwise give the tracks more than
  // the whole side, and the cells a negative domain (Plotly: "axis scaling" error).
  const trackLen = landscape ? plotW : plotH
  const cellsEnd = landscape ? xEnd : yEnd
  const wantGap = tracks ? share(TRACK_BAND_GAP_PX, trackLen) : 0
  const wantBand = tracks ? share(tracks.n * TRACK_PX, trackLen) + wantGap : 0
  const fit = wantBand > 0 ? Math.min(1, (TRACK_MAX_FRAC * cellsEnd) / wantBand) : 1
  const bandGap = wantGap * fit
  const band = wantBand * fit
  // the cells' own ends: short of the tracks on the columns' cross axis
  const xCells = landscape ? xEnd - band : xEnd
  const yCells = landscape ? yEnd : yEnd - band
  const shapes: Record<string, unknown>[] = []
  if (tracks) {
    traces.push(tracks.trace)
    shapes.push(...tracks.shapes)
    const trackAxis = {
      ...axisBase(p),
      automargin: true,
      showgrid: false,
      zeroline: false,
      fixedrange: true,
      // every track named (Plotly thins a category axis's labels when the tracks are short)
      dtick: 1,
      tickfont: { size: PLOT_TEXT.dense }
    }
    if (landscape)
      lay.xaxis4 = {
        ...trackAxis,
        domain: [xCells + bandGap, xEnd],
        anchor: 'y',
        tickangle: -45
      }
    else lay.yaxis4 = { ...trackAxis, domain: [yCells + bandGap, yEnd], anchor: 'x' }
  }
  if (tracks || yCl || xCl) {
    lay.xaxis = { ...(lay.xaxis as object), domain: [0, xCells] }
    lay.yaxis = { ...(lay.yaxis as object), domain: [0, yCells] }
  }
  if (yCl || xCl) {
    const bare = {
      visible: false,
      fixedrange: true,
      showgrid: false,
      zeroline: false
    }
    // heights on 0–1 (evenHeights), with a little headroom for the root's bar
    const top = 1.02
    // A bar per cluster along its rows, DENDRO_GAP_PX off the edge, the colours cycling. The
    // cells span their axis's domain exactly ([-0.5, n − 0.5]), so a row maps onto paper.
    const bars = (
      cl: ReturnType<typeof cutTree>,
      alongX: boolean,
      n: number,
      colors: readonly string[]
    ): void =>
      cl.clusters.forEach(([s0, s1], i) => {
        const end = alongX ? xCells : yCells
        const at = (pos: number): number => (pos / n) * end
        const from = at(s0)
        const to = at(s1 + 1)
        const across = alongX
          ? {
              ysizemode: 'pixel',
              yanchor: yEnd,
              y0: DENDRO_GAP_PX,
              y1: DENDRO_GAP_PX + CLUSTER_BAR_PX
            }
          : {
              xsizemode: 'pixel',
              xanchor: xEnd,
              x0: DENDRO_GAP_PX,
              x1: DENDRO_GAP_PX + CLUSTER_BAR_PX
            }
        shapes.push({
          type: 'rect',
          xref: 'paper',
          yref: 'paper',
          ...(alongX ? { x0: from, x1: to } : { y0: from, y1: to }),
          ...across,
          fillcolor: colors[i % colors.length],
          line: { width: 0.5, color: p.panel },
          layer: 'above'
        })
      })
    const line = (
      xy: ReturnType<typeof treeLine>,
      xa: string,
      ya: string
    ): Record<string, unknown> => ({
      type: 'scatter',
      mode: 'lines',
      ...xy,
      xaxis: xa,
      yaxis: ya,
      line: { color: p.textMuted, width: 1 },
      hoverinfo: 'skip',
      showlegend: false
    })
    if (ySide && yCl) {
      if (yLine) {
        lay.xaxis2 = { ...bare, domain: [xEnd + offX, 1], range: [0, top], anchor: 'y2' }
        lay.yaxis2 = { ...bare, domain: [0, yCells], range: [-0.5, nY - 0.5], anchor: 'x2' }
        traces.push(line(yLine, 'x2', 'y2'))
      }
      bars(yCl, false, nY, yLook.colors)
    }
    if (xSide && xCl) {
      if (xLine) {
        lay.xaxis3 = { ...bare, domain: [0, xCells], range: [-0.5, nX - 0.5], anchor: 'y3' }
        lay.yaxis3 = { ...bare, domain: [yEnd + offY, 1], range: [0, top], anchor: 'x3' }
        traces.push(line(xLine, 'x3', 'y3'))
      }
      bars(xCl, true, nX, xLook.colors)
    }
    // The gene side: on the right in portrait (rows along y), on top in landscape.
    const geneCl = landscape ? xCl : yCl
    const condCl = landscape ? yCl : xCl
    const onX = (cl: { clusters: Array<[number, number]> }): GeneBars => ({
      alongX: true,
      edge: yEnd,
      span: xCells,
      n: nX,
      clusters: cl.clusters
    })
    const onY = (cl: { clusters: Array<[number, number]> }): GeneBars => ({
      alongX: false,
      edge: xEnd,
      span: yCells,
      n: nY,
      clusters: cl.clusters
    })
    if (geneCl?.clusters.length && (landscape ? xLook : yLook).modules)
      geneBars = landscape ? onX(geneCl) : onY(geneCl)
    if (condCl?.clusters.length && (landscape ? yLook : xLook).modules)
      condBars = landscape ? onY(condCl) : onX(condCl)
  }
  if (shapes.length) lay.shapes = shapes
  return { data: traces, layout: lay, geneBars, condBars }
}
