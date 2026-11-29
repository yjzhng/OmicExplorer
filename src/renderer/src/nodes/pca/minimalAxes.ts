/** The cluster plot's minimal axes: Plotly's axes stripped and a short pixel-sized L drawn at
 *  the plot area's bottom-left corner, each segment titled along its length. */
import type { AxisStyle, PlotAxes } from '../../graph/config/plotStyle'
import { AXIS_LINE_WIDTH } from '../../ui/plot/plotAxes'
import type { Palette } from '../../ui/app/theme'

/** minimal axes: each segment's length (px) */
const MINIMAL_AXIS_PX = 40

/** The layout with minimal axes: Plotly's own axes stripped to nothing (no line, ticks, numbers or
 *  title) and, in their place, two short segments meeting at the plot area's bottom-left corner,
 *  each titled along its length — the x title under the horizontal one, the y title (rotated)
 *  beside the vertical one. Pixel-sized, so the L stays the same size whatever the tile's shape.
 *  Of the tile's axis overrides only the title size (the L's titles) and the axis-line width (its
 *  segments) apply. */
export function minimalAxes(
  lay: Record<string, unknown>,
  xLabel: string,
  yLabel: string,
  p: Palette,
  axes: PlotAxes | undefined
): Record<string, unknown> {
  const bare = (ax: unknown): Record<string, unknown> => ({
    ...(ax as Record<string, unknown>),
    title: { text: '' },
    showline: false,
    showticklabels: false,
    ticks: '',
    zeroline: false
  })
  // Each segment as thick as its axis's line-width setting (unset: the default, as the Axes section's box shows).
  const line = (st: AxisStyle | undefined): Record<string, unknown> => ({
    color: p.textMuted,
    width: st?.lineWidth || AXIS_LINE_WIDTH
  })
  const corner = { type: 'line', xref: 'paper', yref: 'paper', layer: 'above' }
  const shapes = [
    {
      ...corner,
      line: line(axes?.x),
      xsizemode: 'pixel',
      xanchor: 0,
      x0: 0,
      x1: MINIMAL_AXIS_PX,
      y0: 0,
      y1: 0
    },
    {
      ...corner,
      line: line(axes?.y),
      ysizemode: 'pixel',
      yanchor: 0,
      y0: 0,
      y1: MINIMAL_AXIS_PX,
      x0: 0,
      x1: 0
    }
  ]
  const font = (st: AxisStyle | undefined): Record<string, unknown> =>
    st?.titleSize ? { size: st.titleSize } : {}
  const label = { xref: 'paper', yref: 'paper', x: 0, y: 0, showarrow: false }
  const annotations = [
    {
      ...label,
      text: xLabel,
      font: font(axes?.x),
      xanchor: 'left',
      yanchor: 'top',
      yshift: -3
    },
    {
      ...label,
      text: yLabel,
      font: font(axes?.y),
      textangle: -90,
      xanchor: 'right',
      yanchor: 'bottom',
      xshift: -3
    }
  ]
  const ownShapes = Array.isArray(lay.shapes) ? (lay.shapes as unknown[]) : []
  const ownNotes = Array.isArray(lay.annotations) ? (lay.annotations as unknown[]) : []
  return {
    ...lay,
    xaxis: bare(lay.xaxis),
    yaxis: bare(lay.yaxis),
    shapes: [...ownShapes, ...shapes],
    annotations: [...ownNotes, ...annotations]
  }
}
