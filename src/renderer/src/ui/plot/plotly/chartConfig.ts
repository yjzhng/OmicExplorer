/** What PlotlyChart sets on every draw: its control-bar buttons, the base margin, categorical
 *  axes pinned strictly categorical, and the reset ranges pointed at what the draw asked for. */

/**
 * Layout with every categorical axis pinned strictly categorical. Plotly re-types an axis whenever a
 * trace's x/y data is restyled (as the overlay's is on each hover/pin), and with the default
 * `autotypenumbers: 'convert types'` numeric-looking category strings ("2.5", "10") then flip an
 * explicitly `type: 'category'` axis to linear — even spacing collapses to numeric spacing, and
 * the flip sticks through later renders. 'strict' keeps such strings categorical through any
 * restyle (verified against plotly.js 2.35). Applied centrally so no view needs the workaround.
 */
export function strictCategoryAxes(layout: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...layout }
  for (const key of Object.keys(layout)) {
    if (!/^[xy]axis\d*$/.test(key)) continue
    const ax = layout[key] as { type?: unknown; autotypenumbers?: unknown } | undefined
    if (ax && ax.type === 'category' && ax.autotypenumbers === undefined)
      out[key] = { ...ax, autotypenumbers: 'strict' }
  }
  return out
}

/**
 * Point Plotly's reset (the mode bar's Reset axes, a double-click) at the range this draw asked
 * for. Plotly keeps the range of a plot's FIRST draw as its reset target and never re-reads it, so
 * once a view's pinned range moved — another comparison, a threshold, the tile's own axis range —
 * reset went back to a stale range instead. Each axis the layout pins resets to that range; one
 * left to autorange, to autorange. (`_rangeInitial*` are Plotly 2.35 internals, kept
 * across draws with its other private axis keys.)
 */
export function syncResetRanges(el: HTMLElement, layout: Record<string, unknown>): void {
  const full = (el as unknown as { _fullLayout?: Record<string, unknown> })._fullLayout
  if (!full) return
  for (const key of Object.keys(layout)) {
    if (!/^[xy]axis\d*$/.test(key)) continue
    const asked = layout[key] as { range?: unknown; autorange?: unknown } | undefined
    const ax = full[key] as
      | {
          range?: unknown[]
          _rangeInitial0?: unknown
          _rangeInitial1?: unknown
          _autorangeInitial?: unknown
        }
      | undefined
    if (!ax) continue
    // (an autorange other than plain on — 'reversed', 'min', … — resets to what it drew, as
    // Plotly's own first-draw save does)
    const auto =
      asked?.autorange === true || (asked?.autorange === undefined && !Array.isArray(asked?.range))
    if (!auto && Array.isArray(ax.range)) {
      ax._rangeInitial0 = ax.range[0]
      ax._rangeInitial1 = ax.range[1]
    } else {
      ax._rangeInitial0 = undefined
      ax._rangeInitial1 = undefined
      ax._autorangeInitial = true
    }
  }
}

/** The control bar's buttons left out (PlotlyChart's config): all but zoom, pan, box / lasso select
 *  and reset. A 3-D scene keeps its own camera tools, with turntable rotation (the scene's drag
 *  default) the only rotation offered — orbital rotation tips the axes over. */
export const MODEBAR_REMOVE = [
  'zoomIn2d',
  'zoomOut2d',
  'autoScale2d',
  'toImage',
  'toggleSpikelines',
  'hoverClosestCartesian',
  'hoverCompareCartesian',
  'hoverClosest3d',
  'orbitRotation',
  'resetCameraLastSave3d'
]
export const MODEBAR_REMOVE_ZOOM = [...MODEBAR_REMOVE, 'select2d', 'lasso2d']

/** Which of Plotly's controls a plot offers — PlotlyChartProps.controls. */
export type PlotControls = 'points' | 'zoom' | 'none'

/** The chart's margin where a view sets none. */
export const BASE_MARGIN = { l: 55, r: 20, t: 30, b: 45 }
