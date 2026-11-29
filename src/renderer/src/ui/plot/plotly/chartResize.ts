/** PlotlyChart's container resize: Plotly's `responsive` only follows the window, so a dashboard
 *  tile's own resize is observed here — the margins and colour bars refitted, the highlight
 *  flushed, labels re-placed and the legend / tick hover listeners reattached. */
import Plotly, { type PlotlyGraphDiv } from 'plotly.js-strict-dist-min'
import { applyHighlight, type OverlayNames } from './highlight'
import { refitForResize } from './boxFit'
import type { ChartRefs } from './chartRefs'

/** Observe `el`'s box (rAF-debounced against drag churn); returns the disconnect. */
export function observeResize(
  el: HTMLDivElement,
  r: Pick<ChartRefs, 'data' | 'active' | 'bases' | 'applied' | 'guideDim' | 'emph' | 'fit'>,
  namesNow: () => OverlayNames,
  scheduleLabels: () => void,
  rebindDom: () => void
): () => void {
  let raf = 0
  const ro = new ResizeObserver(() => {
    cancelAnimationFrame(raf)
    raf = requestAnimationFrame(() => {
      if (el.offsetParent === null) return
      // The size Plotly last laid out at: a hidden tab revealed at the size it was drawn (0×0 →
      // back to its own box) needs no re-fit — only the highlight it skipped while hidden.
      const lay = (el as unknown as { _fullLayout?: { width?: number; height?: number } })
        ._fullLayout
      const same =
        lay?.width != null &&
        Math.abs(lay.width - el.clientWidth) < 1 &&
        Math.abs((lay.height ?? 0) - el.clientHeight) < 1
      if (same) {
        applyHighlight(
          el as unknown as PlotlyGraphDiv,
          r.data.current,
          r.active.current,
          r.bases.current,
          r.applied,
          r.guideDim.current,
          r.emph.current,
          namesNow()
        )
        return
      }
      // Refit the margins and colour bars for the new size, in the order that never draws one
      // too big for the plot: what the new size takes away before Plotly resizes, what it gives
      // back after.
      const after = refitForResize(el, r.fit)
      void Promise.resolve(Plotly.Plots.resize(el))
        .then(after)
        .catch(() => {})
      // Also the moment a hidden tab is revealed (0×0 → sized): flush the highlight
      // that was skipped while it was hidden.
      applyHighlight(
        el as unknown as PlotlyGraphDiv,
        r.data.current,
        r.active.current,
        r.bases.current,
        r.applied,
        r.guideDim.current,
        r.emph.current,
        namesNow()
      )
      // The plot area changed size — labels must be re-placed against the new geometry, and the
      // legend/tick DOM re-rendered, so reattach their hover listeners.
      scheduleLabels()
      rebindDom()
    })
  })
  ro.observe(el)
  return () => {
    cancelAnimationFrame(raf)
    ro.disconnect()
  }
}
