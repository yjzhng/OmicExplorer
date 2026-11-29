/**
 * The flow layout's two pages, Workflow (the canvas) and Results (the dashboard), and the slide
 * between them; Results stays mounted behind the canvas once opened.
 */
import { ReactFlowProvider } from '@xyflow/react'
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { setBackgroundPaused } from '../dashboard/renderQueue'
import { ResultsView } from '../dashboard/ResultsView'
import { EASE, MOTION_MS } from '../ui/app/theme'
import { type AppView, useAppView } from '../ui/app/useAppView'
import { styles } from './styles'
import { Canvas } from './Canvas'

/** How long the Workflow ⇄ Results slide takes, and its easing (quick out, gentle settle). */
export const VIEW_SLIDE = `${MOTION_MS.page}ms ${EASE.enter}`
/** The flow layout's two pages, side by side — Workflow on the left, Results on the right — with
 *  a switch between them sliding the whole page across. Both ways of switching (the canvas's
 *  "Results →", the dashboard's "← Workflow") set the same view, so both slide.
 *
 *  The canvas exists while on show (and for the length of a slide). Results, once opened, stays
 *  mounted behind the canvas, hidden (`display:none`, as a dashboard tab not on view): rebuilding
 *  every tile on each return held the UI thread for seconds, and going back and forth is the
 *  common way to check a step. Its charts stay in memory meanwhile; its tiles brought up to date
 *  by a run wait (the reveal queue's background lane, held) until it's back on show. */
export function FlowViews({ view }: { view: AppView }) {
  // The page on show, the one sliding out (null when settled), and the slide's phase: `start`
  // places the incoming page off-screen with no transition; `run` lets it glide in.
  const [slide, setSlide] = useState<{ to: AppView; from: AppView | null; run: boolean }>({
    to: view,
    from: null,
    run: false
  })
  // A new view: start a slide from the current page — adjusted during render, so the first frame
  // already has both pages in place. Reduced motion just swaps.
  if (view !== slide.to) {
    const still =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    setSlide({ to: view, from: still ? null : slide.to, run: false })
  }
  // Once the starting positions have painted, let the slide run (two frames: one to commit the
  // start, one to be sure it was drawn, or the browser skips straight to the end).
  useLayoutEffect(() => {
    if (!slide.from || slide.run) return
    let second = 0
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setSlide((s) => (s.from ? { ...s, run: true } : s)))
    })
    return () => {
      cancelAnimationFrame(first)
      cancelAnimationFrame(second)
    }
  }, [slide])
  // Results is kept once opened (see above); not mounted before then.
  const [resultsKept, setResultsKept] = useState(view === 'results')
  if (view === 'results' && !resultsKept) setResultsKept(true)
  // Its tiles' background rebuilds wait while it's hidden.
  useEffect(() => setBackgroundPaused(slide.to !== 'results'), [slide.to])
  const settle = (): void => setSlide((s) => (s.from ? { to: s.to, from: null, run: false } : s))
  // Settle even if transitionend never comes (a tab hidden mid-slide).
  useEffect(() => {
    if (!slide.run) return
    const t = window.setTimeout(settle, MOTION_MS.page * 1.5)
    return () => window.clearTimeout(t)
  }, [slide.run])
  // Settled (or swapped with no slide): the cues waiting on it — the tile you came back to, the
  // tab chip you jumped to — play now, on a page at rest.
  useEffect(() => {
    if (!slide.from) useAppView.getState().pageSettled()
  }, [slide.from])

  // The pages' content, built once: the slide re-renders this component three times (start, run,
  // settle), and re-rendering the canvas or a full dashboard at the moment the slide starts is
  // what made it stutter. The same elements let React skip them; they update from their own
  // stores as usual.
  const canvasPage = useMemo(
    () => (
      <div style={styles.canvasArea}>
        <ReactFlowProvider>
          <Canvas />
        </ReactFlowProvider>
      </div>
    ),
    []
  )
  const resultsPage = useMemo(
    () => (
      <div style={styles.resultsArea}>
        <ResultsView />
      </div>
    ),
    []
  )

  // Results sits to the right: going there moves everything left, and back moves it right.
  const dir = slide.to === 'results' ? 1 : -1
  const offset = (page: AppView): string => {
    if (!slide.from) return 'none'
    if (page === slide.to) return slide.run ? 'none' : `translateX(${dir * 100}%)`
    return slide.run ? `translateX(${-dir * 100}%)` : 'none'
  }
  const page = (p: AppView): ReactNode => (
    <div
      key={p}
      style={{
        ...styles.viewPage,
        // kept but not on show (Results behind the canvas)
        ...(p === slide.to || p === slide.from ? null : { display: 'none' }),
        transform: offset(p),
        transition: slide.run ? `transform ${VIEW_SLIDE}` : 'none',
        // Its own compositor layer while sliding, so the move doesn't repaint the page each frame.
        willChange: slide.from ? 'transform' : undefined
      }}
      // The incoming page finishing its glide ends the slide.
      onTransitionEnd={(e) => {
        if (p === slide.to && e.target === e.currentTarget) settle()
      }}
      // The outgoing page: inert, not aria-hidden — the button that started the slide still holds
      // focus, and aria-hidden over a focused element is blocked; inert also drops that focus.
      inert={p !== slide.to}
      // kept but not on show: its plots wait to be drawn until it is (PlotlyChart)
      data-offscreen={p === slide.to || p === slide.from ? undefined : true}
    >
      {p === 'canvas' ? canvasPage : resultsPage}
    </div>
  )
  return (
    <div style={styles.viewStage}>
      {/* Fixed order, so a page keeps its element (and its state) as the other comes and goes. */}
      {(['canvas', 'results'] as const)
        .filter((p) => p === slide.to || p === slide.from || (p === 'results' && resultsKept))
        .map(page)}
    </div>
  )
}
