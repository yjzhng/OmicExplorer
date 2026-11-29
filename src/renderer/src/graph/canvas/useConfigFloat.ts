/** Placing an open tile's detail panel beside it, above the canvas (never zoomed), and passing a
 *  pinch over the panel or tile on to the canvas zoom. */
import { useReactFlow, useStore, useStoreApi } from '@xyflow/react'
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { PANEL_WIDTH } from '../../nodes/kit/settings/layout'

/** The open tile's detail panel: which side of the tile it opens on, where it sits (screen px, in
 *  the React Flow container, beside the tile), and pinch-zoom over it. */
export function useConfigFloat(
  id: string,
  configOpen: boolean,
  configMounted: boolean,
  cardRef: RefObject<HTMLDivElement | null>
): {
  panelSide: 'right' | 'left'
  panelRef: RefObject<HTMLDivElement | null>
  container: HTMLDivElement | null
  panelAt: { top: number; left?: number; right?: number } | null
} {
  const rf = useReactFlow()
  const flowStore = useStoreApi()
  // Which side the detail panel opens on. Default right of the tile; flip to the left when the
  // panel would run past the canvas's right edge and there's room on the left. Decided ONCE when
  // the panel opens — it stays put while the user pans/zooms, so it never jumps mid-edit.
  const [panelSide, setPanelSide] = useState<'right' | 'left'>('right')
  // The canvas zoom, which places the panel beside the tile (the panel itself is never zoomed). Read
  // only while it's shown, so zooming doesn't re-render every tile.
  const zoom = useStore((s) => (configMounted ? s.transform[2] : 1))
  // Where the panel's middle sits, from the tile's outer top edge in flow units: the canvas's
  // vertical middle at the moment it opens. Fixed from then on, so the panel pans with the canvas
  // like the tile does.
  const [panelMid, setPanelMid] = useState(0)
  useLayoutEffect(() => {
    if (!configOpen) return
    const el = cardRef.current
    if (!el) return
    const card = el.getBoundingClientRect()
    const canvas = el.closest('.react-flow')?.getBoundingClientRect()
    const right = canvas?.right ?? window.innerWidth
    const left = canvas?.left ?? 0
    // The panel is drawn at full size whatever the zoom (see the float below), so its screen width
    // is fixed.
    const need = PANEL_WIDTH + PANEL_GAP
    const fitsRight = card.right + need <= right
    const fitsLeft = card.left - need >= left
    setPanelSide(!fitsRight && fitsLeft ? 'left' : 'right')
    // Centred on the view as it opens (lifted a little, PANEL_LIFT): the canvas's middle, measured from the tile's outer top edge
    // (the card's own top — its strip is its top border) and turned into flow units.
    const z = rf.getViewport().zoom
    const midY = (canvas ? (canvas.top + canvas.bottom) / 2 : window.innerHeight / 2) - PANEL_LIFT
    setPanelMid((midY - card.top) / z)
  }, [configOpen, rf, cardRef])
  // The panel's height (screen px — it isn't zoomed) and the tile's (flow units), kept current as
  // either changes (a setting that adds a section, a tile that grows), for clamping its place.
  const panelRef = useRef<HTMLDivElement>(null)
  const [panelH, setPanelH] = useState(0)
  const [tileH, setTileH] = useState(0)
  useLayoutEffect(() => {
    if (!configMounted) return
    const panel = panelRef.current
    const el = cardRef.current
    if (!panel || !el) return
    const measure = (): void => {
      setPanelH(panel.offsetHeight)
      setTileH(el.offsetHeight)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(panel)
    ro.observe(el)
    return () => ro.disconnect()
  }, [configMounted, cardRef])
  // The panel's middle, kept so it spans the tile's whole height: its top never below the tile's
  // top, its bottom never above the tile's bottom. A panel shorter than the tile can't do both, so
  // it top-aligns. In flow units from the tile's outer top edge.
  const half = panelH / 2 / zoom
  const mid = panelH ? Math.min(half, Math.max(Math.min(half, tileH - half), panelMid)) : panelMid
  // The panel sits ABOVE the canvas, not in it: drawn into the React Flow container (outside its
  // zoomed viewport), so no zoom ever scales its text — text through a scale and its undo landed
  // off the pixel grid, and blurred, whenever the canvas was zoomed out. Placed in screen px beside
  // the tile, on whole device pixels, and placed again as the view pans / zooms or the tile moves.
  const container = useStore((s) => (configMounted ? s.domNode : null))
  const viewport = useStore((s) => (configMounted ? s.transform.join(',') : ''))
  const tileAt = useStore((s) => {
    if (!configMounted) return ''
    const p = s.nodeLookup.get(id)?.internals.positionAbsolute
    return p ? `${p.x},${p.y}` : ''
  })
  const [panelAt, setPanelAt] = useState<{ top: number; left?: number; right?: number } | null>(
    null
  )
  useLayoutEffect(() => {
    const el = cardRef.current
    if (!configMounted || !el || !container) return
    const card = el.getBoundingClientRect()
    const box = container.getBoundingClientRect()
    const dpr = window.devicePixelRatio || 1
    const px = (v: number): number => Math.round(v * dpr) / dpr
    // centred on `mid` (flow units from the tile's outer top), its height from layout — not its own
    // box, which the open animation moves and scales
    const top = px(card.top + mid * zoom - (panelRef.current?.offsetHeight ?? 0) / 2 - box.top)
    setPanelAt(
      panelSide === 'left'
        ? { top, right: px(box.right - card.left + PANEL_GAP) }
        : { top, left: px(card.right - box.left + PANEL_GAP) }
    )
  }, [configMounted, container, viewport, tileAt, mid, zoom, panelH, tileH, panelSide, cardRef])
  // Scrolling over a tile pans (React Flow's pan-on-scroll, same as empty canvas) and zoom is
  // pinch / ctrl+scroll — except inside the detail window (`.nowheel`), which React Flow ignores
  // entirely so its content can scroll natively. A pinch there (a trackpad pinch arrives as a
  // wheel event with ctrlKey) would otherwise be lost, so it's handled here and drives the
  // viewport directly.
  useEffect(() => {
    // the card, and the panel (drawn outside it, above the canvas) while it's shown
    const els = [cardRef.current, configMounted ? panelRef.current : null].filter(
      (x): x is HTMLDivElement => !!x
    )
    const onWheel = (e: WheelEvent): void => {
      if (!e.ctrlKey || !(e.target as HTMLElement).closest?.('.nowheel')) return
      e.preventDefault()
      e.stopPropagation()
      const { x, y, zoom } = rf.getViewport()
      // Pinch deltas are small, so (like d3-zoom) they get a 10× rate. Held to the canvas's own
      // zoom range.
      const { minZoom, maxZoom } = flowStore.getState()
      const nextZoom = Math.min(maxZoom, Math.max(minZoom, zoom * Math.pow(1.0015, -e.deltaY * 10)))
      if (nextZoom === zoom) return
      // Keep the flow point under the cursor fixed: new translate = old + p·(zoom − nextZoom).
      const p = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY })
      rf.setViewport({
        x: x + p.x * (zoom - nextZoom),
        y: y + p.y * (zoom - nextZoom),
        zoom: nextZoom
      })
    }
    for (const el of els) el.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      for (const el of els) el.removeEventListener('wheel', onWheel)
    }
  }, [rf, flowStore, configMounted, cardRef])
  return { panelSide, panelRef, container, panelAt }
}
/** How far above the canvas's middle the detail panel centres as it opens (screen px): a touch
 *  high reads as centred, the eye's middle sitting above the geometric one. */
const PANEL_LIFT = 40
/** Gap between a tile and its detail panel (screen px — the panel isn't zoomed). */
const PANEL_GAP = 14
