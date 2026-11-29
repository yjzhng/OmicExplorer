/** What each axis of a PlotlyChart shows without an override, reported to its tile's settings
 *  (the placeholders there): the view's own title and the range actually drawn. */
import { useCallback, useEffect, useRef } from 'react'
import type { PlotlyGraphDiv } from 'plotly.js-strict-dist-min'
import { type AxisDefault, type AxisDefaults, axisTitleText } from '../plotAxes'

/** Publish the chart's axis defaults to `reportDefaults` (the tile's, while its settings window is
 *  open — see PlotlyChart) whenever they may have changed; returns the publisher. A signature
 *  check means an unchanged report can't loop with the tile's re-render. */
export function useAxisDefaults(
  ref: { current: HTMLDivElement | null },
  layout: Record<string, unknown> | undefined,
  reportDefaults: ((d: AxisDefaults) => void) | undefined
): () => void {
  const reportedRef = useRef('')
  const publishDefaults = useCallback((): void => {
    const el = ref.current as PlotlyGraphDiv | null
    if (!reportDefaults || !el) return
    const fl = (el as unknown as { _fullLayout?: Record<string, unknown> })._fullLayout
    const axisOf = (key: 'xaxis' | 'yaxis'): AxisDefault => {
      // Range from the LIVE layout (an autoranged axis only resolves at draw time); the title from
      // the view's own layout, since the live one may already carry an override.
      const live = fl?.[key] as
        | {
            range?: unknown
            showgrid?: unknown
            zeroline?: unknown
            showline?: unknown
            mirror?: unknown
          }
        | undefined
      const r = Array.isArray(live?.range) ? (live.range as unknown[]) : []
      const num = (v: unknown): number | undefined => (typeof v === 'number' ? v : undefined)
      const bool = (v: unknown): boolean | undefined => (typeof v === 'boolean' ? v : undefined)
      return {
        title: axisTitleText(layout?.[key]),
        min: num(r[0]),
        max: num(r[1]),
        grid: bool(live?.showgrid),
        zeroline: bool(live?.zeroline),
        line: bool(live?.showline),
        // a frame Plotly draws (mirror) — or none, where it's off or hand-drawn (frameShape)
        frame: live?.mirror == null ? undefined : live.mirror !== false
      }
    }
    const next: AxisDefaults = { x: axisOf('xaxis'), y: axisOf('yaxis') }
    const sig = JSON.stringify(next)
    if (sig === reportedRef.current) return
    reportedRef.current = sig
    reportDefaults(next)
  }, [layout, reportDefaults, ref])
  useEffect(publishDefaults, [publishDefaults])
  return publishDefaults
}
