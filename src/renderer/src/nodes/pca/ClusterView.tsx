import { type CSSProperties, useContext, useMemo } from 'react'
import {
  type ClusterData,
  type ClusterPoint,
  colorByCond,
  type ConditionKey,
  condLabel,
  isNumericCond,
  type NumericConds
} from '../../engine'
import { clusterStyle, type ClusterStyle } from '../../graph/config/cluster'
import type { PlanOverrides } from '../../ui/plot/clusterPlan'
import { valueLine } from '../../ui/plot/condTooltip'
import { bindSampleLink } from '../../ui/plot/sampleLink'
import { shade } from '../../ui/color/condColor'
import { PlotlyChart } from '../../ui/plot/PlotlyChart'
import { PlotAxesContext, type PlotAxesCtx } from '../../ui/plot/plotAxes'
import { axisBase, CATEGORICAL, PALETTES, PLOT_TEXT, plotBase, UI } from '../../ui/app/theme'
import { useUiTheme } from '../../ui/app/useUiTheme'
import {
  condGroupTraces,
  type Mode,
  territoriesBehind,
  type Territory,
  territoryTrace
} from './clusterTraces'
import { buildComplex, rankT } from './clusterComplex'
import { minimalAxes } from './minimalAxes'

type Legend = 'simple' | 'complex'
/** The axes: Plotly's full axes ('standard'), or only a short L at the bottom-left corner with
 *  the axis titles along it ('minimal') — an embedding's coordinates carry no meaning of their own,
 *  so the ticks and numbers are often just clutter. */
type AxisMode = 'standard' | 'minimal'

/** Sample/condition embedding (PCA / UMAP / t-SNE). Two independent settings: `display` is what
 *  marks the data — 'replicate' every underlying data point, 'centroid' one marker per condition —
 *  and `territory` a filled region per condition group (colour × fade) under those markers
 *  ('hull' / 'gaussian'), or 'none'. `legend` picks single-condition colouring ('simple') or the
 *  multi-condition aesthetics ('complex'). */
export function ClusterView({
  cluster,
  title,
  display = 'replicate',
  territory = 'none',
  legend = 'simple',
  axisMode = 'standard',
  look = DEFAULT_STYLE,
  scheme = NO_SCHEME,
  categorical = CATEGORICAL,
  condTitle = condLabel,
  colorTitle,
  numeric
}: {
  /** the dataset's numeric conditions (its schema): ordered colour, shade and arrows */
  numeric: NumericConds
  /** a condition's legend heading — with its unit for dose / time (default: its name) */
  condTitle?: (c: ConditionKey) => string
  /** the legend's heading when the colours aren't one condition's (the condition groups: their
   *  conditions, "cmpd × time") */
  colorTitle?: string
  cluster: ClusterData
  title?: string
  display?: Mode
  /** outline the replicates' convex hull, a ~95% Gaussian ellipse, or nothing */
  territory?: Territory
  legend?: Legend
  /** full axes, or a short corner L with the titles (see AxisMode) */
  axisMode?: AxisMode
  /** markers' and arrow trails' look (the tile's settings; see ClusterStyle) */
  look?: ClusterStyle
  /** complex legend: the user's colour / shade / arrow choices (unset = automatic) */
  scheme?: PlanOverrides
  /** the categorical palette its groups cycle (the plot's own, else the global one) */
  categorical?: readonly string[]
}) {
  const mode = useUiTheme((s) => s.mode)

  const {
    data,
    layout: own,
    xLabel,
    yLabel
  } = useMemo(() => {
    const p = PALETTES[mode]
    // Axis labels per method: PCA reports variance explained; UMAP/t-SNE are unitless.
    const pct = (v: number): string => `${(v * 100).toFixed(1)}%`
    const [xLabel, yLabel] =
      cluster.method === 'pca'
        ? [`PC1 (${pct(cluster.varExplained[0])})`, `PC2 (${pct(cluster.varExplained[1])})`]
        : cluster.method === 'umap'
          ? ['UMAP 1', 'UMAP 2']
          : ['t-SNE 1', 't-SNE 2']
    const lay: Record<string, unknown> = {
      ...plotBase(p),
      title: title ? { text: title, font: { size: PLOT_TEXT.heading } } : undefined,
      xaxis: { ...axisBase(p), title: xLabel, zeroline: false },
      yaxis: { ...axisBase(p), title: yLabel, zeroline: false }
    }
    const hover = `%{text}<br>${valueLine(xLabel, '%{x:.3~g}')}<br>${valueLine(yLabel, '%{y:.3~g}')}<extra></extra>`

    // ── Complex legend: aesthetics driven by every varying condition ──────────────
    if (legend === 'complex') {
      const complex = buildComplex(
        cluster,
        display,
        p,
        hover,
        territory,
        look,
        scheme,
        categorical,
        condTitle,
        numeric
      )
      if (complex) {
        lay.legend = complex.legend
        if (complex.annotations.length) lay.annotations = complex.annotations
        return { data: complex.traces, layout: lay, xLabel, yLabel }
      }
      // Not enough varying conditions to be meaningful — fall through to simple.
    }

    // ── Simple legend: colour by the single chosen condition ──────────────────────
    const groups = new Map<string, ClusterPoint[]>()
    for (const pt of cluster.points) {
      let arr = groups.get(pt.group)
      if (!arr) {
        arr = []
        groups.set(pt.group, arr)
      }
      arr.push(pt)
    }
    // A numeric condition (dose, time, any declared numeric) is quantitative: colour its groups in
    // shades of the palette's primary colour, dark = high value, light = low (as the shade channel
    // and QC / the gene bar do) — instead of unordered categorical colours. Groups are then ordered
    // by value so the legend reads low→high.
    const quant =
      colorByCond(cluster.colorBy) &&
      isNumericCond(cluster.colorBy, numeric) &&
      [...groups.keys()].every((g) => g === '' || Number.isFinite(Number(g)))
    const nums = [...new Set([...groups.keys()].map(Number).filter(Number.isFinite))].sort(
      (a, b) => a - b
    )
    const colorOf = (g: string, idx: number): string => {
      if (quant && Number.isFinite(Number(g))) return shade(categorical[0], rankT(nums, Number(g)))
      return categorical[idx % categorical.length]
    }
    const groupEntries = quant
      ? [...groups.entries()].sort((a, b) => Number(a[0]) - Number(b[0]))
      : [...groups.entries()]

    const traces: Array<Record<string, unknown>> = []
    const groupColor = new Map<string, string>()
    let i = 0
    for (const [g, pts] of groupEntries) {
      const color = colorOf(g, i)
      groupColor.set(g, color)
      traces.push(...condGroupTraces(pts, color, g || '(none)', display, p, hover, look))
      i++
    }
    // A territory per colour group — the condition(s) coloured by, or a computed cluster — around
    // all its points, in its colour. (With a fade, the complex build's: one per colour × shade.)
    if (territory !== 'none')
      for (const [g, pts] of groupEntries)
        traces.push(...territoryTrace(pts, territory, groupColor.get(g)!, g || '(none)'))
    // the legend headed by what the colours are: the condition (dose / time with its unit). On top
    // of the theme's placement (plotBase) — replacing it had left the title flush against the
    // plot — set a little further out, so the heading has room from the frame; and no gap between
    // the entries: each colour is its own legend group (territory + markers toggle together), and
    // Plotly's default gap between groups spread them far apart.
    const heading = colorByCond(cluster.colorBy) ? condTitle(cluster.colorBy) : colorTitle
    lay.legend = {
      ...(lay.legend as object),
      x: 1.05,
      tracegroupgap: 0,
      ...(heading ? { title: { text: heading } } : null)
    }
    return { data: territoriesBehind(traces), layout: lay, xLabel, yLabel }
  }, [
    cluster,
    title,
    display,
    territory,
    legend,
    mode,
    look,
    scheme,
    categorical,
    condTitle,
    colorTitle,
    numeric
  ])

  // Minimal axes take only the tile's title size and axis-line width (drawn into the corner L
  // here); every other override is for axes that aren't drawn, so none is passed on to the chart.
  const outer = useContext(PlotAxesContext)
  const minimal = axisMode === 'minimal'
  const layout = useMemo(
    () => (minimal ? minimalAxes(own, xLabel, yLabel, PALETTES[mode], outer?.axes) : own),
    [minimal, own, xLabel, yLabel, mode, outer?.axes]
  )
  const axesCtx = useMemo((): PlotAxesCtx | undefined => {
    if (!minimal || !outer) return outer
    const report = outer.onDefaults
    return {
      // the tile's legend switch still applies (only the axis overrides are dropped)
      legend: outer.legend,
      // the settings' title placeholders: the titles the L shows, not the hidden axes' blank ones
      onDefaults:
        report && ((d) => report({ x: { ...d.x, title: xLabel }, y: { ...d.y, title: yLabel } }))
    }
  }, [minimal, outer, xLabel, yLabel])

  const diag = cluster.diag
  // Nothing to embed: say why rather than draw an empty plot.
  if (!cluster.points.length)
    return (
      <div style={styles.empty}>
        {diag && diag.items < 2
          ? 'Needs at least two samples to embed.'
          : 'No genes left to embed — every gene was filtered out (missing values or the top-variance cap).'}
      </div>
    )
  return (
    <div style={styles.wrap}>
      <PlotAxesContext.Provider value={axesCtx}>
        <PlotlyChart data={data} layout={layout} onGraphMount={bindSampleLink} />
      </PlotAxesContext.Provider>
      {/* 'complete' kept too few genes (a gap somewhere in nearly every one): embedded on every
          gene, gaps imputed — said here so the setting isn't silently overridden. */}
      {diag?.completeFallback != null && (
        <div
          style={styles.note}
          title={`Missing values is set to “complete”, but only ${diag.completeFallback} gene${diag.completeFallback === 1 ? ' is' : 's are'} quantified in every sample — embedded on all ${diag.features.toLocaleString()} genes with gaps imputed instead.`}
        >
          {diag.completeFallback} complete gene{diag.completeFallback === 1 ? '' : 's'} — gaps
          imputed
        </div>
      )}
    </div>
  )
}

const styles: Record<string, CSSProperties> = {
  wrap: { position: 'relative', height: '100%', minHeight: 0 },
  empty: {
    height: '100%',
    display: 'grid',
    placeItems: 'center',
    padding: 16,
    fontSize: 12,
    color: UI.textMuted,
    textAlign: 'center'
  },
  note: {
    position: 'absolute',
    left: 8,
    bottom: 4,
    fontSize: 10,
    color: UI.textMuted,
    background: UI.panel,
    borderRadius: 3,
    padding: '1px 5px',
    opacity: 0.9,
    cursor: 'help'
  }
}
const DEFAULT_STYLE = clusterStyle({})
const NO_SCHEME: PlanOverrides = {}
