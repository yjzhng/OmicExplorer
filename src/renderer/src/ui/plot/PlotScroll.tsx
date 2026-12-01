/** Every plot tile's scroll box: the area a plot draws in, scrolling where the plot needs more room
 *  than the tile has (its minimum size), with the short fade on each edge it's cut off at — the
 *  cue the data tables and the UpSet give that there's more. Used for the tile's body, the area
 *  under a plot's switches (kit StackBody) and under its facet switches (FacetedPlot), so every
 *  plot scrolls — and fades — the one way.
 *
 *  Its edges are re-read as it scrolls and as anything in it resizes: a plot sets its own minimum
 *  size deep inside, so every box in it (not the SVG Plotly draws) is watched, and re-found as
 *  they come and go. */
import {
  type CSSProperties,
  type ReactNode,
  type Ref,
  useCallback,
  useLayoutEffect,
  useRef,
  useState
} from 'react'

import { FADE, NO_EDGES, type ScrollEdges, scrollEdgesOf } from '../table/scrollEdges'

/** How deep into the box its boxes are watched for a resize (a plot's minimum size is set a few
 *  levels in), and the most watched. */
const WATCH_DEPTH = 6
const WATCH_MAX = 400

export function PlotScroll({
  children,
  style,
  ref
}: {
  children: ReactNode
  /** the box's own placing in its parent (a flex share, a position) */
  style?: CSSProperties
  /** the outer box (what a tile's copy searches for its plot) */
  ref?: Ref<HTMLDivElement>
}): ReactNode {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState<ScrollEdges>(NO_EDGES)
  // the scrollbars' thickness, so the bottom and right fades sit inside them
  const [bars, setBars] = useState({ x: 0, y: 0 })
  const update = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    const next = scrollEdgesOf(el)
    setEdges((p) =>
      p.top === next.top &&
      p.bottom === next.bottom &&
      p.left === next.left &&
      p.right === next.right
        ? p
        : next
    )
    const nb = { x: el.offsetHeight - el.clientHeight, y: el.offsetWidth - el.clientWidth }
    setBars((b) => (b.x === nb.x && b.y === nb.y ? b : nb))
  }, [])
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const ro = new ResizeObserver(update)
    const watch = (): void => {
      ro.disconnect()
      ro.observe(el)
      let n = 0
      const walk = (node: Element, depth: number): void => {
        for (const c of node.children) {
          if (n >= WATCH_MAX || !(c instanceof HTMLElement)) continue
          ro.observe(c)
          n++
          if (depth < WATCH_DEPTH) walk(c, depth + 1)
        }
      }
      walk(el, 1)
      update()
    }
    watch()
    // boxes come and go as the plot inside re-renders: watch the new ones (Plotly's own SVG
    // churn — every hover — is left out)
    const mo = new MutationObserver((records) => {
      if (records.some((r) => r.target instanceof HTMLElement)) watch()
    })
    mo.observe(el, { childList: true, subtree: true })
    el.addEventListener('scroll', update, { passive: true })
    return () => {
      ro.disconnect()
      mo.disconnect()
      el.removeEventListener('scroll', update)
    }
  }, [update])
  return (
    <div ref={ref} style={{ position: 'relative', minHeight: 0, minWidth: 0, ...style }}>
      <div ref={scrollRef} style={{ position: 'absolute', inset: 0, overflow: 'auto' }}>
        {children}
      </div>
      {edges.top && <div style={{ ...FADE.top, right: bars.y }} />}
      {edges.bottom && <div style={{ ...FADE.bottom, bottom: bars.x, right: bars.y }} />}
      {edges.left && <div style={{ ...FADE.left, bottom: bars.x }} />}
      {edges.right && <div style={{ ...FADE.right, right: bars.y, bottom: bars.x }} />}
    </div>
  )
}
