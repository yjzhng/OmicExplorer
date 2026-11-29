/** PlotlyChart's label pass: collision-managed point labels placed as annotations, and the left
 *  margin pinned with room for bold-on-hover tick labels (so hovering can't move it). */
import Plotly, { type PlotlyGraphDiv } from 'plotly.js-strict-dist-min'
import {
  ABOVE_SIDES,
  annotKey,
  labelInputs,
  placeLabelAnnotations,
  sameAnnots,
  sameLabelInputs,
  SIDES
} from './labels'
import type { ChartRefs } from './chartRefs'

/** One label placement (PlotlyChart's placeLabels): collision-managed labels for the chart's
 *  candidates, set as annotations after the view's own — skipped when nothing it depends on moved. */
export function placeLabelsNow(
  el: PlotlyGraphDiv | null,
  r: Pick<
    ChartRefs,
    | 'labels'
    | 'labelColor'
    | 'baseAnnots'
    | 'labelsAbove'
    | 'active'
    | 'pinned'
    | 'labelsInPlace'
    | 'lastPlaced'
  >
): void {
  const labs = r.labels.current
  if (!el || !labs) return // this chart opted out of auto-labels
  // A placement is a pure function of its inputs and the plot's geometry: when none of them moved
  // since the last one and the live annotations are still the ones it set (a render, which resets
  // them, makes them differ), it would hand Plotly the same annotations again — a full annotation
  // redraw, after walking every marker for nothing. E.g. a tile resize schedules one before
  // Plotly's (deferred) re-fit has changed anything.
  const inputs = labelInputs(
    el,
    labs,
    r.labelColor.current ?? '#888',
    r.baseAnnots.current,
    r.labelsAbove.current ? ABOVE_SIDES : SIDES,
    r.active.current,
    r.pinned.current,
    r.labelsInPlace.current
  )
  const last = r.lastPlaced.current
  const liveAnns = (el as unknown as { layout?: { annotations?: unknown[] } }).layout?.annotations
  if (inputs && last && sameLabelInputs(inputs, last.inputs) && sameAnnots(liveAnns, last.out))
    return
  const merged = placeLabelAnnotations(
    el,
    labs,
    r.labelColor.current ?? '#888',
    r.baseAnnots.current,
    r.labelsAbove.current ? ABOVE_SIDES : SIDES,
    r.active.current,
    r.pinned.current,
    r.labelsInPlace.current
  )
  r.lastPlaced.current = merged && inputs ? { inputs, out: merged.map(annotKey) } : null
  if (merged) {
    // Only annotations change here (never the axis range), so this can't recurse into the
    // relayout handler, which reacts to xaxis/yaxis keys. (`relayout` isn't in the minified
    // type defs, hence the cast.)
    try {
      void (
        Plotly as unknown as {
          relayout: (el: PlotlyGraphDiv, u: Record<string, unknown>) => Promise<unknown>
        }
      ).relayout(el, { annotations: merged })
    } catch {
      /* labels are cosmetic — never take the panel down */
    }
  }
}

/** Headroom for the bold weight on the pinned left margin. */
const BOLD_MARGIN_PAD = 1.12

/** PlotlyChart's reserveBoldMargin (see there): pin the left margin with headroom for bold tick
 *  labels, or release a pin the plot no longer needs; labels are re-placed after. */
export function reserveBoldMarginNow(
  el: PlotlyGraphDiv | null,
  r: Pick<ChartRefs, 'layout' | 'boldTicks' | 'pinnedMargin'>,
  scheduleLabels: () => void,
  track: <T>(p: Promise<T>) => Promise<T>
): void {
  if (!el) return
  const R = Plotly as unknown as {
    relayout: (e: PlotlyGraphDiv, u: Record<string, unknown>) => Promise<unknown>
  }
  // Only the y-axis (enrichment, portrait bubble) case needs the left-margin reserve; an x-axis
  // gene tick (landscape bubble) relies on automargin and must not have its left margin pinned.
  // The pin is IMPERATIVE, so it outlives a re-render — when the gene ticks move to x (the
  // orientation toggle) it has to be undone here, or the old reserve keeps squeezing the plot.
  // A view that sizes the y labels' margin itself (yaxis.automargin: false — it measured them
  // bold, over every row) keeps it: re-measuring here would follow the rows on show.
  const viewPinned =
    (r.layout.current?.yaxis as { automargin?: unknown } | undefined)?.automargin === false
  if (viewPinned || !r.boldTicks.current || (r.boldTicks.current.axis ?? 'y') !== 'y') {
    if (!r.pinnedMargin.current) return
    r.pinnedMargin.current = false
    void track(
      R.relayout(el, {
        'yaxis.automargin': true,
        'margin.l': (r.layout.current?.margin as { l?: number } | undefined)?.l ?? 55
      })
    )
      .then(() => scheduleLabels())
      .catch(() => {})
    return
  }
  r.pinnedMargin.current = true
  const readL = (): number | undefined =>
    (el as unknown as { _fullLayout?: { _size?: { l: number } } })._fullLayout?._size?.l
  // MUST measure from automargin each time (idempotent). Plotly.react's minimal diff compares the
  // new layout to the LAST one it was given, not the live gd state — so our prior imperative pin
  // survives a re-render, and reading the current margin would compound it (runaway growth). So
  // first force automargin ON with a small base margin to measure the true required width for the
  // base (non-bold) labels, then pin a bit wider with automargin OFF so hover-bolding can't move it.
  void track(
    R.relayout(el, { 'yaxis.automargin': true, 'margin.l': 6 }).then(() => {
      const l = readL()
      if (!l || !(l > 0)) return undefined
      return R.relayout(el, {
        'yaxis.automargin': false,
        'margin.l': Math.ceil(l * BOLD_MARGIN_PAD) + 2
      })
    })
  )
    .then(() => scheduleLabels()) // legend container-left position depends on the final margin
    .catch(() => {})
}
