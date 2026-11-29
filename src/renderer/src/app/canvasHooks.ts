/**
 * The canvas's self-contained behaviours, each a hook the Canvas calls in its old place: the
 * tutorial's hold on the view, the folder hint's alignment to the top bar's chip, "New step"
 * placement, the MiniMap that shows only while the view moves, and dragging a connection out onto
 * empty canvas to make the next step there.
 */
import type {
  FinalConnectionState,
  OnConnectStartParams,
  useReactFlow,
  Viewport
} from '@xyflow/react'
import {
  type MouseEvent as ReactMouseEvent,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState
} from 'react'
import { ALL_OPS, canConnect, wiredKindOf } from '../graph/registry'
import { type GraphState, useGraph } from '../graph/store'
import { isStep } from '../graph/types'
import { MOTION_MS } from '../ui/app/theme'
import { setCanvasNav } from '../ui/tutorial/canvasNav'
import { lastViewports, viewportKey } from './canvasModel'

type Flow = ReturnType<typeof useReactFlow>

/** Room kept round what the tutorial brings into view (canvasNav's reveal), in screen pixels. */
const REVEAL_MARGIN = 48

/** The tutorial moves the view while its dimming covers the canvas (ui/tutorial/canvasNav). */
export function useTutorialCanvasNav(
  getViewport: Flow['getViewport'],
  setViewport: Flow['setViewport']
): void {
  useEffect(() => {
    setCanvasNav({
      setView: (v) => void setViewport(v),
      zoom: () => getViewport().zoom,
      reveal: (b, pane) => {
        const v = getViewport()
        const z = Math.max(v.zoom, 1)
        const k = z / v.zoom
        // the box at the new zoom, its centre kept where it is on screen, then moved just enough
        // to be inside the pane (centred, if it's bigger than the pane)
        const w = b.w * k
        const h = b.h * k
        const into = (start: number, size: number, room: number): number =>
          size + 2 * REVEAL_MARGIN > room
            ? (room - size) / 2
            : Math.min(Math.max(start, REVEAL_MARGIN), room - REVEAL_MARGIN - size)
        const left = into(b.x + b.w / 2 - pane.x - w / 2, w, pane.w)
        const top = into(b.y + b.h / 2 - pane.y - h / 2, h, pane.h)
        // the box's top-left in flow coordinates stays the same point
        const fx = (b.x - pane.x - v.x) / v.zoom
        const fy = (b.y - pane.y - v.y) / v.zoom
        void setViewport(
          { x: left - fx * z, y: top - fy * z, zoom: z },
          { duration: MOTION_MS.page }
        )
      },
      panBy: (dx, dy) => {
        const v = getViewport()
        void setViewport({ x: v.x - dx, y: v.y - dy, zoom: v.zoom })
      }
    })
    return () => setCanvasNav(null)
  }, [getViewport, setViewport])
}

/** Align the folder hint's left edge (and its ↑ arrow) to the folder chip in the top bar, whose x
 *  depends on the chips before it. Measured relative to the canvas container so the hint stays an
 *  in-canvas element (not a floating layer). */
export function useFolderHintLeft(
  needsFolder: boolean,
  canvasRef: RefObject<HTMLDivElement | null>
): number | null {
  const [hintLeft, setHintLeft] = useState<number | null>(null)
  useLayoutEffect(() => {
    if (!needsFolder) return
    const measure = (): void => {
      const chip = document.getElementById('oe-folder-chip')
      const box = canvasRef.current
      if (!chip || !box) return
      const c = chip.getBoundingClientRect()
      // Align to the chip's horizontal CENTRE (the arrow is centred on this x below).
      setHintLeft(c.left + c.width / 2 - box.getBoundingClientRect().left)
    }
    measure()
    // Re-measure on anything that can shift the chip's x: window resize, and any layout change in
    // the top bar (project/workflow name width, chip label) via a ResizeObserver on the header.
    window.addEventListener('resize', measure)
    const header = document.getElementById('oe-folder-chip')?.closest('header')
    const ro = header ? new ResizeObserver(measure) : null
    if (header && ro) ro.observe(header)
    return () => {
      window.removeEventListener('resize', measure)
      ro?.disconnect()
    }
    // canvasRef is the canvas's ref object — stable, listed for the linter only
  }, [needsFolder, canvasRef])
  return hintLeft
}

/** "New step" placement mode: a ghost tile follows the cursor; a pane click drops a
 *  free (source-less) placeholder there, which then shows its inline type picker. */
export function usePlacement(
  dismissPlaceholders: () => void,
  screenToFlowPosition: Flow['screenToFlowPosition'],
  addPlaceholder: GraphState['addPlaceholder']
): {
  placing: boolean
  ghost: { x: number; y: number } | null
  togglePlacing: () => void
  onCanvasMouseMove: (e: ReactMouseEvent) => void
  placeAt: (e: ReactMouseEvent) => void
} {
  const [placing, setPlacing] = useState(false)
  const [ghost, setGhost] = useState<{ x: number; y: number } | null>(null)
  const togglePlacing = useCallback(() => {
    dismissPlaceholders()
    if (placing) {
      setPlacing(false)
      setGhost(null)
    } else {
      // Enter placing mode with NO ghost yet — it appears only once the cursor leaves
      // the button area (see onCanvasMouseMove), so it never flashes under the button.
      setPlacing(true)
      setGhost(null)
    }
  }, [placing, dismissPlaceholders])
  const onCanvasMouseMove = useCallback(
    (e: ReactMouseEvent) => {
      if (!placing) return
      // Keep the ghost hidden while the pointer is over a floating canvas button (New step /
      // Cancel, Results →).
      if ((e.target as HTMLElement).closest?.('.new-step-btn')) {
        setGhost(null)
        return
      }
      setGhost({ x: e.clientX, y: e.clientY })
    },
    [placing]
  )
  // Drop a free placeholder at the click point (offset so it lands under the cursor).
  const placeAt = useCallback(
    (e: ReactMouseEvent) => {
      const flow = screenToFlowPosition({ x: e.clientX, y: e.clientY })
      addPlaceholder(null, ALL_OPS, { x: flow.x - 80, y: flow.y - 20 })
      setPlacing(false)
      setGhost(null)
    },
    [screenToFlowPosition, addPlaceholder]
  )
  // Esc cancels placement.
  useEffect(() => {
    if (!placing) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        setPlacing(false)
        setGhost(null)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [placing])
  return { placing, ghost, togglePlacing, onCanvasMouseMove, placeAt }
}

/** MiniMap is shown only while the user pans/zooms, then fades out. The view the move ends on is
 *  kept as the workflow's last viewport. */
export function useMiniMapFade(): {
  showMini: boolean
  onMoveStart: () => void
  onMoveEnd: (_e: unknown, viewport: Viewport) => void
} {
  const [showMini, setShowMini] = useState(false)
  const hideTimer = useRef<number | null>(null)
  const onMoveStart = useCallback(() => {
    if (hideTimer.current) window.clearTimeout(hideTimer.current)
    setShowMini(true)
  }, [])
  const onMoveEnd = useCallback((_e: unknown, viewport: Viewport) => {
    if (hideTimer.current) window.clearTimeout(hideTimer.current)
    hideTimer.current = window.setTimeout(() => setShowMini(false), 900)
    lastViewports.set(viewportKey(), viewport)
  }, [])
  // (Not read as the canvas unmounts: React Flow resets its store first, so that read gave the
  // origin at 1×, and every return landed there.)
  return { showMini, onMoveStart, onMoveEnd }
}

/** Drag from a node's output handle and release over empty canvas → create + connect a
 *  new tile right there (edge persists). A single valid next step is created directly; if
 *  several are valid, a placeholder tile with an inline type picker lands at the drop point. */
export function useConnectToEmpty(
  screenToFlowPosition: Flow['screenToFlowPosition'],
  addNode: GraphState['addNode'],
  addPlaceholder: GraphState['addPlaceholder'],
  dismissPlaceholders: () => void
): {
  onConnectStart: (_e: unknown, params: OnConnectStartParams) => void
  onConnectEnd: (event: MouseEvent | TouchEvent, connectionState: FinalConnectionState) => void
} {
  const connectingFrom = useRef<string | null>(null)

  const onConnectStart = useCallback((_e: unknown, params: OnConnectStartParams) => {
    connectingFrom.current = params.handleType === 'source' ? params.nodeId : null
  }, [])

  const onConnectEnd = useCallback(
    (event: MouseEvent | TouchEvent, connectionState: FinalConnectionState) => {
      const sourceId = connectingFrom.current
      connectingFrom.current = null
      if (!sourceId) return
      if (connectionState.isValid || connectionState.toNode) return // dropped on a node → normal connect
      const pt = 'changedTouches' in event ? event.changedTouches[0] : event
      const sourceNode = useGraph.getState().nodes.find((n) => n.id === sourceId)
      if (!sourceNode || !isStep(sourceNode)) return
      const from = wiredKindOf(useGraph.getState(), sourceId) ?? sourceNode.data.kind
      const ops = ALL_OPS.filter((o) => canConnect(from, o))
      if (ops.length === 0) return
      const flow = screenToFlowPosition({ x: pt.clientX, y: pt.clientY })
      const position = { x: flow.x, y: flow.y - 45 }
      dismissPlaceholders() // never stack two pending placeholders
      if (ops.length === 1) addNode(ops[0], { position, connectFrom: sourceId })
      else addPlaceholder(sourceId, ops, position)
    },
    [screenToFlowPosition, addNode, addPlaceholder, dismissPlaceholders]
  )
  return { onConnectStart, onConnectEnd }
}
