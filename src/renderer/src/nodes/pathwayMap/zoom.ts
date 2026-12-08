/** The pathway map's pinch zoom (MapChart): a trackpad pinch (or ctrl + wheel) over the map scales
 *  it about the cursor. The map is SVG, so it's scaled as it's drawn — a CSS scale, which the
 *  browser renders sharp at any size — never drawn again: instant at any zoom, on any map. The box
 *  it scrolls in is sized to the scaled map, and scrolled so the point under the cursor stays put;
 *  a map zoomed out smaller than the box is centred in it.
 *  Plotly reads the scale back for its hover; its tooltips are kept their own size (below).
 *
 *  On the workflow canvas a pinch over a tile zooms the canvas, as over every other tile, so
 *  there it's left alone. */
import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

/** The zoom's range, times the map's fitted scale. */
export const ZOOM_MIN = 0.25
export const ZOOM_MAX = 4
/** Zoom per unit of wheel delta, and the most one event moves (a mouse wheel's notch is ~100, a
 *  pinch's step a few). */
const RATE = 0.01
const STEP_MAX = 25

const clamp = (z: number): number => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z))

/** The zoom a map is shown at, back to 1 whenever the map shown changes. */
export function useMapZoom(key: string | null | undefined): [number, (z: number) => void] {
  const [state, setState] = useState({ key, zoom: 1 })
  const zoom = state.key === key ? state.zoom : 1
  const set = useCallback((z: number) => setState({ key, zoom: z }), [key])
  return [zoom, set]
}

/** The styles of the map's two boxes at a zoom: the outer one takes the scaled map's room in the
 *  scroll box, the inner one (the drawing's own size) is scaled into it. */
export function zoomBoxes(
  w: number,
  h: number,
  zoom: number
): {
  outer: { width: number; height: number }
  inner: { width: number; height: number; transformOrigin: string; transform: string }
} {
  return {
    outer: { width: w * zoom, height: h * zoom },
    inner: { width: w, height: h, transformOrigin: '0 0', transform: `scale(${zoom})` }
  }
}

/** Binds the pinch to the scroll box; gives the ref for the outer box (zoomBoxes), whose one child
 *  is the inner. A pinch sets both boxes at once, then hands the zoom over (`onZoom`), which
 *  renders them the same. */
export function usePinchZoom(
  /** the scroll box (null until it's mounted) */
  el: HTMLElement | null,
  /** the drawing's own size */
  w: number,
  h: number,
  zoom: number,
  onZoom: ((z: number) => void) | undefined
): RefObject<HTMLDivElement | null> {
  const outerRef = useRef<HTMLDivElement>(null)
  // the zoom shown: a pinch's at once, the one handed in otherwise
  const zoomRef = useRef(zoom)
  const onZoomRef = useRef(onZoom)
  const sizeRef = useRef({ w, h })
  useLayoutEffect(() => {
    zoomRef.current = zoom
    onZoomRef.current = onZoom
    sizeRef.current = { w, h }
  }, [zoom, onZoom, w, h])

  useEffect(() => {
    if (!el) return
    const onWheel = (e: WheelEvent): void => {
      if (!e.ctrlKey || !onZoomRef.current) return
      if (el.closest('.react-flow') && !el.closest('.nowheel')) return
      e.preventDefault()
      e.stopPropagation()
      const outer = outerRef.current
      const inner = outer?.firstElementChild as HTMLElement | null | undefined
      if (!outer || !inner) return
      const z0 = zoomRef.current
      const d = Math.max(-STEP_MAX, Math.min(STEP_MAX, e.deltaY))
      const z = clamp(z0 * Math.exp(-d * RATE))
      if (Math.abs(z - z0) < 1e-6) return
      // the point under the cursor, in the drawing's own px
      const box = el.getBoundingClientRect()
      const vx = e.clientX - box.left
      const vy = e.clientY - box.top
      const at = outer.getBoundingClientRect()
      const mx = (e.clientX - at.left) / z0
      const my = (e.clientY - at.top) / z0
      const s = zoomBoxes(sizeRef.current.w, sizeRef.current.h, z)
      outer.style.width = `${s.outer.width}px`
      outer.style.height = `${s.outer.height}px`
      inner.style.transform = s.inner.transform
      // (a map smaller than the box sits centred in it: its offset there, read after the resize)
      el.scrollTo({ left: outer.offsetLeft + mx * z - vx, top: outer.offsetTop + my * z - vy })
      zoomRef.current = z
      onZoomRef.current(z)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [el])
  return outerRef
}

/** Plotly's tooltips are drawn in the map's SVG, so the map's scale would scale them too: each is
 *  scaled back about its tip (where Plotly anchors it) as it's drawn. */
export function useTooltipsUnscaled(
  outerRef: RefObject<HTMLElement | null>,
  zoom: number,
  /** the drawing shown (the box comes and goes with it) */
  drawn: unknown
): void {
  useEffect(() => {
    const root = outerRef.current
    if (!root) return
    const fix = (): void => {
      root.querySelectorAll('.hoverlayer g.hovertext').forEach((g) => {
        const t = g.getAttribute('transform') ?? ''
        const bare = t.replace(/\s*scale\([^)]*\)$/, '')
        const want = zoom === 1 ? bare : `${bare} scale(${1 / zoom})`
        if (t !== want) g.setAttribute('transform', want)
      })
    }
    fix()
    const mo = new MutationObserver(fix)
    mo.observe(root, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['transform']
    })
    return () => mo.disconnect()
  }, [outerRef, zoom, drawn])
}
