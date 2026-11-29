/**
 * The app's one Plotly chart: renders a view's traces and layout, and wires what every plot
 * shares. The parts live in ui/plot/plotly/, each its own job:
 *   highlight.ts   linked selection — which points stand for the selected genes, the emphasis
 *                  overlay over them, the in-place fade of the rest
 *   labels.ts      collision-managed point labels and their leader lines
 *   pointer.ts     hovering / clicking a gene point, a tick label or a legend entry
 *   guides.ts, guideDrag.ts   dragging the threshold guides
 *   hoverTip.ts    the floating tooltip, above the tiles at the cursor
 *   legendHover.ts a per-gene legend entry hovers its gene
 *   cameras.ts     3-D scenes: the camera kept across redraws, trackpad pinch zoom
 * This file keeps the React side: the render, the refs the handlers read, the selection
 * subscription, label scheduling and margins.
 */
import Plotly from 'plotly.js-strict-dist-min'
import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import { createPortal } from 'react-dom'
import type { PlotlyGraphDiv } from 'plotly.js-strict-dist-min'
import { applyPlotAxes, PlotAxesContext, thinAxes, withoutLegend } from './plotAxes'
import { DEFAULT_HIGHLIGHT, type ResolvedHighlight } from './pointStyle'
import type { GlSlot } from './glBudget'
import { binDenseTraces, wouldBin } from './densityBins'
import { sceneCount, toGlTraces } from './glTraces'
import { Spinner } from '../controls/Spinner'
import { hasPlotValues, NO_DATA_NOTE } from './plotEmpty'
import { GENE_TITLE_BAND, GeneTitleContext, geneTitleLayout } from './geneTitle'
import { TileDrawContext } from './tileDraw'
import { applyFocus } from './traceFocus'
import { useSelection } from './useSelection'
import { reportError } from '../../shared/diagnostics'
import type { LabelInputs } from './plotly/labels'
import { PlotScopeContext, type Regions } from './plotly/selectRegion'
import { bindHoverParking } from './plotly/hoverTip'
import {
  applyHighlight,
  type BaseOpacity,
  decorateData,
  type OverlayNames,
  snapshotBases
} from './plotly/highlight'
import { bindLegendHover } from './plotly/legendHover'
import { type FitState, fitToBox } from './plotly/boxFit'
import { type Aspect, liveCameras } from './plotly/cameras'
import type { PlotlyChartProps } from './plotly/chartProps'
import {
  BASE_MARGIN,
  MODEBAR_REMOVE,
  MODEBAR_REMOVE_ZOOM,
  strictCategoryAxes,
  syncResetRanges
} from './plotly/chartConfig'
import { emptyNoteStyle, geneTitleStyle, tipStyle } from './plotly/chartStyles'
import { useAxisDefaults } from './plotly/useAxisDefaults'
import { placeLabelsNow, reserveBoldMarginNow } from './plotly/chartLabels'
import { useGlSlot } from './plotly/useGlSlot'
import { bindChartOnce } from './plotly/bindChart'
import { syncSelection } from './plotly/selectionSync'
import { observeResize } from './plotly/chartResize'

export type { PlotLabel } from './plotly/labels'
export type { GuideDrag } from './plotly/guides'

/** Thin React wrapper over plotly.js-strict-dist-min (bundled locally — CSP-safe, no CDN). */
export function PlotlyChart({
  data,
  layout,
  style,
  labels,
  labelColor,
  emphasis = DEFAULT_HIGHLIGHT,
  labelsAbove,
  labelsInPlace,
  boldTicks,
  onGraphMount,
  guides,
  onGuide,
  onAnnotationClick,
  pinIdsOf,
  memberIdsOf,
  controls = 'points',
  autoscale = true,
  linkDelay,
  onCamera,
  emptyNote = NO_DATA_NOTE
}: PlotlyChartProps) {
  const ref = useRef<HTMLDivElement>(null)
  const empty = useMemo(() => emptyNote !== false && !hasPlotValues(data), [data, emptyNote])
  // The latest camera callback, for the once-bound relayout handler.
  const onCameraRef = useRef(onCamera)
  useEffect(() => {
    onCameraRef.current = onCamera
  }, [onCamera])
  // The tile's per-axis overrides (title, fonts, range, ticks, …), merged over the view's layout
  // at render (see plotAxes.ts). Provided by the tile so no view has to thread it.
  const axesCtx = useContext(PlotAxesContext)
  const axes = axesCtx?.axes
  const legendOff = axesCtx?.legend === false
  // A single-gene plot's gene: its name as the figure's title, the live picker laid over it.
  const geneTitle = useContext(GeneTitleContext)
  const geneTitleText = geneTitle?.text
  const claimGeneTitle = geneTitle?.claim
  // Before paint, so the pager's own fallback copy never flashes.
  useLayoutEffect(() => claimGeneTitle?.(), [claimGeneTitle])
  // The dashboard tile around it (if any) waits for its draws before the next tile is revealed.
  const tileDraw = useContext(TileDrawContext)
  // Report what each axis shows WITHOUT an override — the view's own title and the range actually
  // drawn — so the tile's settings can use them as placeholders. The tile only supplies the
  // callback while its settings window is open, so a plot nobody is configuring never pays for it;
  // a signature check means an unchanged report can't loop with the tile's re-render.
  const reportDefaults = axesCtx?.onDefaults
  const publishDefaults = useAxisDefaults(ref, layout, reportDefaults)
  // Zoom/pan changes the drawn range, so re-publish (cheap: it no-ops unless something changed).
  const publishRef = useRef(publishDefaults)
  useEffect(() => {
    publishRef.current = publishDefaults
  }, [publishDefaults])
  // Floating tooltip that previews a guide's value while it's being dragged.
  const tipRef = useRef<HTMLDivElement>(null)
  // Buffering: show a spinner until the FIRST Plotly render resolves, then never again (updates
  // to an already-drawn chart shouldn't flash a spinner). No delay — the tile's DeferredMount
  // spinner is torn down the moment this mounts, so showing ours immediately keeps the buffering
  // continuous through the (sometimes slow) Plotly draw instead of leaving a blank gap.
  const [ready, setReady] = useState(false)

  // Latest data/active read imperatively so event handlers bind once (no stale closures).
  // Init-only here; kept current via the effect below (ref writes during render are unsafe).
  const dataRef = useRef(data)
  // Base opacities captured per render (Plotly mutates the trace objects on restyle).
  const basesRef = useRef<BaseOpacity[]>([])
  // Per-trace signature of the highlight last pushed to Plotly (see applyHighlight).
  const appliedRef = useRef<string[]>([])
  // The highlight look every apply site draws with; mirrored from the prop (see the effect below).
  const emphRef = useRef<ResolvedHighlight>(emphasis)

  // Selection is read IMPERATIVELY (not via a useSelection hook) so a hover anywhere doesn't
  // re-render every mounted chart — with many charts on a dashboard that made every hover
  // laggy. The affected traces are restyled directly instead (mirrors DataTableView's paint).
  const activeRef = useRef<Set<string>>(new Set())
  // Just the PINNED (click-selected) ids — used to fade non-selected gene labels. Kept separate from
  // `activeRef` (which also folds in the transient hover) so a hover doesn't dim every other label.
  const pinnedRef = useRef<Set<string>>(new Set())
  // True while a threshold guide is hovered/dragged → applyHighlight fades every point (read by all
  // apply sites so a concurrent selection change keeps the cloud dimmed).
  const guideDimRef = useRef(false)
  // True while the cursor is over a guide (hover OR drag) → Plotly hover is disabled so it can't
  // focus/tooltip the point beneath the line. Read by the render effect so a commit's re-render
  // keeps hover suppressed instead of resetting hovermode.
  const hoverSuppressedRef = useRef(false)
  // y-tick bolding (enrichment ridge): kept in a ref so the once-bound selection handler sees the
  // latest without rebinding; `boldSig` is the last-applied bold pattern to skip redundant relayouts.
  const boldTicksRef = useRef(boldTicks)
  const boldSigRef = useRef('')
  // The annotation-click handler, read by the once-bound Plotly listener.
  const annotationClickRef = useRef(onAnnotationClick)
  // A clicked point's genes (pinIdsOf), read by the once-bound click listeners.
  const pinIdsOfRef = useRef(pinIdsOf)
  // A group id's own marks (memberIdsOf), read by the highlight.
  const memberIdsOfRef = useRef(memberIdsOf)
  // The shared-hover delay (linkDelay), read by the once-bound hover listener.
  const linkDelayRef = useRef(linkDelay)
  // Bespoke imperative interaction (network neighbour highlight): kept in a ref so re-mounts see the
  // latest; `mountCleanup` runs the previous mount's teardown before re-mounting / on unmount.
  const onGraphMountRef = useRef(onGraphMount)
  const mountCleanupRef = useRef<((unmounting?: boolean) => void) | null>(null)
  // The box / lasso regions (bindSelectRegions), once bound.
  const regionsRef = useRef<Regions | null>(null)
  // Another context tab picked: the regions drawn on the last one's points go (selectRegion.ts).
  const plotScope = useContext(PlotScopeContext)
  useEffect(() => regionsRef.current?.reset(), [plotScope])
  // Guide-drag config + callback, kept in refs so the once-bound drag handlers always see the latest
  // (the guide `value` baselines update every render as the threshold changes).
  const guidesRef = useRef(guides)
  const onGuideRef = useRef(onGuide)

  // Collision-managed gene labels. Pre-sorted by priority (most important first); the placement
  // pass keeps as many as fit the current view. Read imperatively from refs so the (once-bound)
  // relayout/resize handlers always see the latest without rebinding.
  const sortedLabels = useMemo(
    () => (labels ? [...labels].sort((a, b) => b.priority - a.priority) : undefined),
    [labels]
  )
  // Init-only; kept in sync via the label effect below (writing refs during render is unsafe).
  const labelsRef = useRef(sortedLabels)
  const labelColorRef = useRef(labelColor)
  const labelsAboveRef = useRef(labelsAbove)
  const labelsInPlaceRef = useRef(!!labelsInPlace)
  // Each labelled gene's priority, for the overlay's name culling (see cullOverlayNames).
  const namePriorityRef = useRef(new Map<string, number>())
  const namesNow = (): OverlayNames => ({
    priority: namePriorityRef.current,
    first: useSelection.getState().hoverId
  })
  // Annotations the VIEW put in `layout` (e.g. cluster arrows) — labels are appended to these,
  // never replacing them.
  const baseAnnotsRef = useRef<unknown[]>([])
  const labelRaf = useRef(0)
  // The last placement's inputs, and the annotations it set (annotKey each) — see placeLabels.
  const lastPlacedRef = useRef<{ inputs: LabelInputs; out: string[] } | null>(null)
  // True while the left margin is pinned for bold tick labels (see reserveBoldMargin) — the pin is
  // imperative, so it must be released when the plot stops needing it.
  const pinnedMarginRef = useRef(false)
  // What the last draw fitted to its box (fitToBox): the unfitted traces and layout, each colour
  // bar's level and the margins — for the resize to refit from.
  const fitRef = useRef<FitState | null>(null)
  // The layout this chart was last rendered with, for restoring a margin the pin overwrote.
  const layoutRef = useRef(layout)
  /** True from the start of a Plotly.react until it resolves (see the react effect). */
  const reactPendingRef = useRef(false)
  /** Settles once every Plotly call this chart has in flight (a render, a margin relayout) has: the
   *  unmount purges only then — purging mid-draw left Plotly's own follow-up work (an automargin
   *  redraw, its events) running on a stripped div, throwing "emit is not a function". */
  const inFlightRef = useRef<Promise<unknown>>(Promise.resolve())
  const track = useCallback(<T,>(p: Promise<T>): Promise<T> => {
    inFlightRef.current = Promise.allSettled([inFlightRef.current, p])
    return p
  }, [])
  /** Per 3-D scene, the aspect ratio last asked for (see liveCameras). */
  const lastAspectRef = useRef<Record<string, Aspect | null>>({})
  // Detaches the current legend-hover listeners (rebound after each render, since Plotly
  // rebuilds the legend DOM).
  const legendCleanupRef = useRef<() => void>(() => {})
  // Detaches the tooltip-parking observer (rebound with the legend, in case a render rebuilt the
  // svg framework and with it the hover layer).
  const hoverParkCleanupRef = useRef<() => void>(() => {})

  const placeLabels = useCallback((): void => {
    placeLabelsNow(ref.current as PlotlyGraphDiv | null, {
      labels: labelsRef,
      labelColor: labelColorRef,
      baseAnnots: baseAnnotsRef,
      labelsAbove: labelsAboveRef,
      active: activeRef,
      pinned: pinnedRef,
      labelsInPlace: labelsInPlaceRef,
      lastPlaced: lastPlacedRef
    })
  }, [])
  const scheduleLabels = useCallback((): void => {
    cancelAnimationFrame(labelRaf.current)
    labelRaf.current = requestAnimationFrame(placeLabels)
  }, [placeLabels])

  // (Re)attach the legend-hover listeners. Plotly rebuilds the legend DOM on render, resize, and
  // zoom, so this runs after each of those.
  const rebindDom = useCallback((): void => {
    const el = ref.current as PlotlyGraphDiv | null
    if (!el) return
    legendCleanupRef.current()
    legendCleanupRef.current = bindLegendHover(el)
    hoverParkCleanupRef.current()
    hoverParkCleanupRef.current = bindHoverParking(el)
  }, [])

  // With bold-on-hover tick labels, bolding a label makes it wider — automargin would then re-measure
  // and the left margin would jump. So once automargin has sized the base (non-bold) labels, pin the
  // left margin a bit wider (headroom for the bold weight) and turn automargin OFF, so hovering can't
  // move the margin. Re-run after each render (which resets automargin ON via the passed layout).
  const reserveBoldMargin = useCallback((): void => {
    reserveBoldMarginNow(
      ref.current as PlotlyGraphDiv | null,
      { layout: layoutRef, boldTicks: boldTicksRef, pinnedMargin: pinnedMarginRef },
      scheduleLabels,
      track
    )
  }, [scheduleLabels, track])

  // Mirror the latest `data` / highlight look into the refs the once-bound hover/selection
  // handlers read.
  useEffect(() => {
    dataRef.current = data
  }, [data])
  useEffect(() => {
    emphRef.current = emphasis
  }, [emphasis])
  useEffect(() => {
    layoutRef.current = layout
  }, [layout])

  // WebGL rationing (glBudget.ts): this plot's slot, registered before its first render so that
  // render is already in the right mode; a change of permission re-renders it in place (glTick).
  const glSlotRef = useRef<GlSlot | null>(null)
  const [glTick, setGlTick] = useState(0)
  // Emptied while hidden (its WebGL slot taken by a plot on screen): drawn for real when shown.
  const blankRef = useRef(false)
  // A draw skipped while its Results tab was hidden: made when it's shown (see the draw effect).
  const hiddenDrawRef = useRef(false)
  // A very dense bulk drawn as a density (densityBins), keeping the labelled genes as markers.
  // The labels matter only to a plot that bins: elsewhere a change of labels must not redraw it.
  const bins = useMemo(() => wouldBin(data), [data])
  const binLabels = useMemo(() => (bins ? labels : undefined), [bins, labels])
  const binned = useMemo(() => {
    const keep = new Set<string>()
    for (const lab of binLabels ?? []) if (lab.id) keep.add(lab.id)
    return binDenseTraces(data, keep)
  }, [data, binLabels])
  const dense = useMemo(() => toGlTraces(binned.traces) !== binned.traces, [binned])
  // The 3-D scenes it draws: each holds a WebGL context however the budget goes (no SVG for them).
  const scenes = useMemo(() => sceneCount(data), [data])
  useGlSlot(ref, dense, scenes, glSlotRef, blankRef, hiddenDrawRef, setGlTick)

  useEffect(() => {
    const el = ref.current as PlotlyGraphDiv | null
    if (!el) return
    // On a Results tab that isn't shown (its pane display:none, aria-hidden), or on the Results page
    // kept behind the canvas (data-offscreen): drawn when it is — the resize below — not now. A plot
    // whose data arrives while you're elsewhere (a heatmap clustered meanwhile) was drawn for
    // nobody, at no size: a gene heatmap's then labelled every gene, ten seconds of the UI thread.
    if (el.closest('[aria-hidden="true"],[data-offscreen]')) {
      hiddenDrawRef.current = true
      return
    }
    hiddenDrawRef.current = false
    let cancelled = false
    blankRef.current = false
    // A placement scheduled while this render is in flight would measure the OLD plot and could
    // land after it — the render's own completion schedules the (only) placement instead.
    reactPendingRef.current = true
    // Tell the tile a draw is in flight (ended once it settles, fails, or is superseded).
    const endDraw = tileDraw?.begin()
    // Snapshot base opacities from this render's fresh (un-dimmed) trace objects.
    basesRef.current = snapshotBases(data)
    // Render with the current highlight already baked in (dims + overlay), so this pass shows the
    // final look at once; record the baked state so the in-place apply below skips those traces.
    const baked = decorateData(
      data,
      activeRef.current,
      basesRef.current,
      guideDimRef.current,
      emphasis,
      glSlotRef.current?.allowed() ?? false,
      binned
    )
    appliedRef.current = baked.sigs
    // Remember any view-owned annotations so the label pass appends to (not replaces) them. Clone
    // each object: Plotly mutates the layout we pass it (and strips unknown keys like our
    // __oeAlignContainerLeft flag), which would otherwise break re-placement on zoom/resize.
    baseAnnotsRef.current = Array.isArray(layout?.annotations)
      ? (layout!.annotations as unknown[]).map((a) =>
          a && typeof a === 'object' ? { ...(a as Record<string, unknown>) } : a
        )
      : []
    const shown = {
      traces: baked.traces,
      layout: {
        autosize: true,
        // A copy: Plotly writes into the layout it's given (a relayout of margin.l lands here), and
        // the shared constant would carry one plot's pinned margin into every other plot.
        margin: { ...BASE_MARGIN },
        ...strictCategoryAxes(applyPlotAxes(thinAxes(layout ?? {}), axes, data)),
        // Over the margin in effect (the view's, else the base) — not a bare top margin, which
        // would leave Plotly's own wide defaults on the other sides.
        ...(geneTitleText != null
          ? geneTitleLayout(geneTitleText, {
              ...layout,
              margin: (layout?.margin as object | undefined) ?? BASE_MARGIN
            })
          : null),
        // If a guide is under the cursor when this render fires (e.g. a drag's commit), keep hover
        // disabled so the re-render doesn't reset hovermode and let a point tooltip flash back.
        ...(hoverSuppressedRef.current ? { hovermode: false } : {}),
        ...liveCameras(el, layout, lastAspectRef.current)
      } as Record<string, unknown>
    }
    // The tile's legend switched off: no legend, no colour scale bars.
    const legendFree = legendOff ? withoutLegend(shown.traces, shown.layout) : shown
    // Margins and colour bars that fit the box (a small tile, a facet's cell): margins that left
    // the plot no room, or a colour bar too long for its plot (scaleFit), made Plotly throw
    // "Something went wrong with axis scaling", taking the tile down. Fitted to the smaller of the
    // box and the size Plotly will lay this draw out at — once it has autosized, a re-render keeps
    // its last size until the resize below catches up, so a tile just made bigger still draws at
    // the old, smaller size first (the resize then gives back what the new size has room for).
    const fitted = fitToBox(el, legendFree.traces, legendFree.layout)
    fitRef.current = {
      traces: legendFree.traces,
      layout: legendFree.layout,
      levels: fitted.levels,
      margin: fitted.margin
    }
    // no controls, no drag either: a drag would zoom with no button to say so
    const drawn = {
      traces: fitted.traces,
      layout: controls === 'none' ? { ...fitted.layout, dragmode: false } : fitted.layout
    }
    void track(
      Plotly.react(el, drawn.traces, drawn.layout, {
        responsive: true,
        displaylogo: false,
        ...(controls === 'none' ? { displayModeBar: false } : null),
        // The bar keeps zoom, pan, box and lasso select and reset (each where Plotly offers it — no
        // select tools without points to select): the app has its own copy / export, and Reset
        // covers zoom in / out and autoscale. 'zoom' drops the select tools too.
        modeBarButtonsToRemove: controls === 'zoom' ? MODEBAR_REMOVE_ZOOM : MODEBAR_REMOVE,
        ...(autoscale ? null : { doubleClick: 'reset' })
      })
    )
      .then(() => {
        if (cancelled) return
        syncResetRanges(el, drawn.layout)
        // A WebGL context Chromium wouldn't create (past its per-page cap, or no usable GPU):
        // Plotly draws its "WebGL is not supported" notice instead of the plot, and no context is
        // ever lost to tell us. SVG from now on, as for a dropped one (a 3-D scene has no SVG to
        // fall back to — its notice stays). A 2-D plot's notice is never shown (app.css), so
        // the fallback doesn't flash it.
        if (el.querySelector('.no-webgl') && !sceneCount(data)) {
          // its notice is an overlay Plotly leaves behind when the traces change: cleared, so
          // the SVG redraw shows — and what Plotly set on its container with it (a white
          // background, a click opening get.webgl.org)
          el.querySelectorAll('.no-webgl').forEach((n) => {
            const box = n.parentElement
            n.remove()
            if (box) {
              box.style.background = ''
              box.onclick = null
            }
          })
          glSlotRef.current?.lost()
        }
        // Bind linked-selection events once per graph div (idempotent).
        bindChartOnce(
          el,
          {
            pinIdsOf: pinIdsOfRef,
            linkDelay: linkDelayRef,
            boldTicks: boldTicksRef,
            annotationClick: annotationClickRef,
            regions: regionsRef,
            onCamera: onCameraRef,
            data: dataRef,
            active: activeRef,
            bases: basesRef,
            applied: appliedRef,
            guideDim: guideDimRef,
            emph: emphRef,
            publish: publishRef,
            guides: guidesRef,
            onGuide: onGuideRef,
            hoverSuppressed: hoverSuppressedRef,
            tip: tipRef
          },
          track,
          namesNow,
          scheduleLabels,
          rebindDom
        )
        reactPendingRef.current = false
        // This render reset the y-tick labels to their base (unbolded) text — force the next selection
        // apply to re-bold by clearing the last-applied signature.
        boldSigRef.current = ''
        // Freeze the left margin with bold headroom so hover-bolding a label can't move it.
        reserveBoldMargin()
        applyHighlight(
          el,
          dataRef.current,
          activeRef.current,
          basesRef.current,
          appliedRef,
          guideDimRef.current,
          emphRef.current,
          namesNow()
        )
        scheduleLabels()
        // Rebind legend-hover (the legend DOM was just (re)built).
        rebindDom()
        // (Re)run any bespoke imperative mount (network neighbour highlight), tearing down the prior.
        mountCleanupRef.current?.()
        mountCleanupRef.current = onGraphMountRef.current?.(el) ?? null
        // A redraw brings fresh traces: put a legend selection back on them.
        applyFocus(el)
        setReady(true)
        publishRef.current()
      })
      // A failed render must not leave placement deferred forever — nor the chart's spinner up
      // (a render that never got through would otherwise read as busy for good). Said, not
      // swallowed, so the cause can be found.
      .catch((err: unknown) => {
        reactPendingRef.current = false
        if (cancelled) return
        reportError(err, { where: 'plotly-render' })
        setReady(true)
      })
      .finally(() => endDraw?.())
    return () => {
      cancelled = true
      endDraw?.()
    }
  }, [
    data,
    binned,
    layout,
    axes,
    legendOff,
    geneTitleText,
    emphasis,
    scheduleLabels,
    rebindDom,
    reserveBoldMargin,
    controls,
    autoscale,
    glTick,
    track,
    tileDraw
  ])

  // Drive the highlight from the selection store imperatively: subscribe once, restyle the
  // affected traces on change (rAF-coalesced so a mouse sweep is one redraw), WITHOUT
  // re-rendering this React component — so N mounted charts don't all re-render per hover.
  useEffect(() => {
    const el = ref.current as PlotlyGraphDiv | null
    if (!el) return
    return syncSelection(
      el,
      {
        memberIdsOf: memberIdsOfRef,
        pinIdsOf: pinIdsOfRef,
        data: dataRef,
        active: activeRef,
        pinned: pinnedRef,
        bases: basesRef,
        applied: appliedRef,
        guideDim: guideDimRef,
        emph: emphRef,
        boldTicks: boldTicksRef,
        boldSig: boldSigRef,
        baseAnnots: baseAnnotsRef,
        labelsInPlace: labelsInPlaceRef
      },
      namesNow
    )
  }, [])

  // Plotly's `plotly_unhover` doesn't reliably fire when the cursor leaves the plot
  // (e.g. exits fast), which would leave points stuck dimmed. Clear on native leave.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const onLeave = (): void => useSelection.getState().clearHover()
    el.addEventListener('mouseleave', onLeave)
    return () => el.removeEventListener('mouseleave', onLeave)
  }, [])

  // Plotly's `responsive:true` only reacts to window resize, not container resize.
  // In the reconfigurable dashboard a tile resizes without the window changing, so
  // observe the element and tell Plotly to re-fit (rAF-debounced against drag churn).
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    return observeResize(
      el,
      {
        data: dataRef,
        active: activeRef,
        bases: basesRef,
        applied: appliedRef,
        guideDim: guideDimRef,
        emph: emphRef,
        fit: fitRef
      },
      namesNow,
      scheduleLabels,
      rebindDom
    )
  }, [scheduleLabels, rebindDom])

  // Re-place labels when the candidate set or colour changes (a new comparison, theme flip, or
  // a selection that reshuffles which genes are pre-labelled by their own traces). Sync the refs
  // the (once-bound) handlers read, then schedule a placement.
  useEffect(() => {
    labelsRef.current = sortedLabels
    labelColorRef.current = labelColor
    labelsAboveRef.current = labelsAbove
    labelsInPlaceRef.current = !!labelsInPlace
    namePriorityRef.current = new Map(
      (sortedLabels ?? []).flatMap((l) => (l.id ? [[l.id, l.priority] as [string, number]] : []))
    )
    // New candidates usually arrive together with new data: that render places them when it
    // completes (see the react effect). Placing now too would measure the outgoing plot.
    if (!reactPendingRef.current) scheduleLabels()
  }, [sortedLabels, labelColor, labelsAbove, labelsInPlace, scheduleLabels])

  useEffect(() => {
    annotationClickRef.current = onAnnotationClick
  }, [onAnnotationClick])
  useEffect(() => {
    pinIdsOfRef.current = pinIdsOf
  }, [pinIdsOf])
  useEffect(() => {
    memberIdsOfRef.current = memberIdsOf
  }, [memberIdsOf])
  useEffect(() => {
    linkDelayRef.current = linkDelay
  }, [linkDelay])
  // Keep the (once-bound) selection handler's view of the bold-tick config current.
  useEffect(() => {
    boldTicksRef.current = boldTicks
    boldSigRef.current = '' // config changed → re-evaluate on the next selection apply
  }, [boldTicks])

  useEffect(() => {
    onGraphMountRef.current = onGraphMount
  }, [onGraphMount])

  useEffect(() => {
    guidesRef.current = guides
    onGuideRef.current = onGuide
  }, [guides, onGuide])

  // Mounted — read by the deferred purge below: StrictMode (dev) unmounts and remounts at once on
  // the SAME div, and a purge landing after the remount would strip the plot it's now drawing.
  const aliveRef = useRef(false)
  useEffect(() => {
    const el = ref.current as PlotlyGraphDiv | null
    aliveRef.current = true
    return () => {
      aliveRef.current = false
      cancelAnimationFrame(labelRaf.current)
      legendCleanupRef.current()
      hoverParkCleanupRef.current()
      mountCleanupRef.current?.(true)
      // (set by bindChartOnce: the regions bound last are the ones to unbind)
      // eslint-disable-next-line react-hooks/exhaustive-deps
      regionsRef.current?.unbind()
      if (el) {
        el.removeAllListeners?.('plotly_hover')
        el.removeAllListeners?.('plotly_unhover')
        el.removeAllListeners?.('plotly_click')
        el.removeAllListeners?.('plotly_doubleclick')
        el.removeAllListeners?.('plotly_legendclick')
        el.removeAllListeners?.('plotly_legenddoubleclick')
        el.removeAllListeners?.('plotly_relayout')
        // after whatever Plotly still has in flight on it (see inFlightRef) — unless it's been
        // mounted again meanwhile (aliveRef)
        void inFlightRef.current.then(() => {
          if (!aliveRef.current) Plotly.purge(el)
        })
      }
    }
  }, [])

  return (
    // oe-plot-2d: no 3-D scene, so a WebGL failure falls back to SVG — its notice hidden (on this
    // box, not the graph div: a className there would overwrite the classes Plotly adds to it)
    <div
      className={scenes ? undefined : 'oe-plot-2d'}
      style={{ position: 'relative', width: '100%', height: '100%' }}
    >
      {/* Nothing to draw: the figure (axes, legend, control bar) hidden, the note alone — kept
          mounted, so the next conditions with data draw into it as ever. */}
      <div
        ref={ref}
        style={{
          width: '100%',
          height: '100%',
          ...style,
          ...(empty ? { visibility: 'hidden' } : null)
        }}
      />
      {geneTitle && (
        <div style={{ ...geneTitleStyle, height: GENE_TITLE_BAND }}>
          <span style={{ pointerEvents: 'auto', display: 'flex' }}>{geneTitle.picker}</span>
        </div>
      )}
      {!ready && <Spinner />}
      {ready && empty && <div style={emptyNoteStyle}>{emptyNote}</div>}
      {/* Drag preview: portaled to <body> so the tile's overflow can't crop it. Positioned
          imperatively (viewport coords) while a guide is being dragged. */}
      {createPortal(<div ref={tipRef} hidden style={tipStyle} />, document.body)}
    </div>
  )
}
