/** PlotlyChart's event wiring, bound once per graph div after its first draw: pinch zoom, the
 *  gene pointer (hover / click on points, ticks, legend), box / lasso regions, the relayout
 *  handler (camera hand-back, re-highlight and re-label on a new range) and the guide drag. */
import type { PlotlyGraphDiv } from 'plotly.js-strict-dist-min'
import { bindGuides, type GuideState } from './guideDrag'
import { bindPointer } from './pointer'
import { bindSelectRegions } from './selectRegion'
import { applyHighlight, type OverlayNames, repaintPoints } from './highlight'
import { bindPinchZoom } from './cameras'
import { useSelection } from '../useSelection'
import type { ChartRefs } from './chartRefs'

/** Bind linked-selection events once per graph div (idempotent). Handlers read `r` (the chart's
 *  refs) so they always see the latest props without rebinding. */
export function bindChartOnce(
  el: PlotlyGraphDiv,
  r: Pick<
    ChartRefs,
    | 'pinIdsOf'
    | 'linkDelay'
    | 'boldTicks'
    | 'annotationClick'
    | 'regions'
    | 'onCamera'
    | 'data'
    | 'active'
    | 'bases'
    | 'applied'
    | 'guideDim'
    | 'emph'
    | 'publish'
    | 'guides'
    | 'onGuide'
    | 'hoverSuppressed'
    | 'tip'
  >,
  track: <T>(p: Promise<T>) => Promise<T>,
  namesNow: () => OverlayNames,
  scheduleLabels: () => void,
  rebindDom: () => void
): void {
  const div = el as PlotlyGraphDiv & { __oeBound?: boolean }
  if (!div.__oeBound) {
    div.__oeBound = true
    bindPinchZoom(div)
    // the threshold guides' state, shared by the gene pointer handlers and the guide drag
    const guide: GuideState = { dragging: false, over: false }
    bindPointer(
      el,
      {
        pinIdsOf: () => r.pinIdsOf.current,
        linkDelay: () => r.linkDelay.current,
        boldTicks: () => r.boldTicks.current,
        onAnnotation: (name) => r.annotationClick.current?.(name)
      },
      guide
    )
    // box / lasso selections, kept as regions you can move and resize (selectRegion.ts)
    r.regions.current = bindSelectRegions(el, {
      pinIdsOf: () => r.pinIdsOf.current,
      track
    })
    // Re-place labels whenever the VIEW RANGE changes (zoom / pan / autorange reset), so a
    // zoomed-in view surfaces labels that were crowded out at full extent. Match only range keys
    // ('xaxis.range[0]', 'yaxis.autorange', …) — NOT our own cosmetic writes (yaxis.ticktext,
    // annotations[i].text, margin.l), which would otherwise re-run placement and clobber the
    // hover bolding we just applied to the ticks/legend.
    ;(el as unknown as { on: (ev: string, cb: (ed: Record<string, unknown>) => void) => void }).on(
      'plotly_relayout',
      (ed) => {
        // A 3-D scene's camera (turned or zoomed) — handed to the view that keeps it.
        for (const [k, v] of Object.entries(ed ?? {})) {
          const m = /^(scene\d*)\.camera$/.exec(k)
          if (m && v && typeof v === 'object')
            r.onCamera.current?.(m[1], v as Record<string, unknown>)
        }
        if (Object.keys(ed ?? {}).some((k) => k.includes('range'))) {
          // A zoom box (or the reset button) can start with the cursor on a point, and Plotly
          // then never sends that point's unhover — the hover stuck, every other gene stayed
          // faded and its label lingered, until a hover elsewhere replaced it. A new view range
          // always ends any hover.
          if (useSelection.getState().hoverId) useSelection.getState().clearHover()
          repaintPoints(el)
          // the overlay's names are culled in pixels: a new range re-culls them
          applyHighlight(
            el,
            r.data.current,
            r.active.current,
            r.bases.current,
            r.applied,
            r.guideDim.current,
            r.emph.current,
            namesNow()
          )
          scheduleLabels()
          rebindDom() // ticks (and legend) re-render on zoom/pan → reattach hover listeners
          r.publish.current()
        }
      }
    )
    bindGuides(
      el,
      {
        guides: () => r.guides.current,
        onGuide: (key, value, done) => r.onGuide.current?.(key, value, done),
        // Gated so it only restyles on the true/false transitions.
        setGuideDim: (on) => {
          if (r.guideDim.current === on) return
          r.guideDim.current = on
          applyHighlight(
            el,
            r.data.current,
            r.active.current,
            r.bases.current,
            r.applied,
            on,
            r.emph.current,
            namesNow()
          )
        },
        hoverSuppressed: r.hoverSuppressed,
        tip: () => r.tip.current
      },
      guide
    )
  }
}
