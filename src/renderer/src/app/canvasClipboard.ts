/**
 * Copy / paste of canvas tiles (⌘C / ⌘V, Edit › Copy / Paste, the canvas's right-click Paste):
 * through the system clipboard as text, so a copy pastes into any workflow, window or project.
 */
import type { useReactFlow } from '@xyflow/react'
import {
  type MouseEvent as ReactMouseEvent,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState
} from 'react'
import { clipCorner, parseClip, type TileClip } from '../graph/canvas/tileClipboard'
import { useGraph } from '../graph/store'

/** The canvas's right-click menu: where it opened (screen), the flow point a paste lands on, and the
 *  clipboard's tiles once read (undefined while reading, null when it holds no copy of tiles). */
export interface PaneMenuState {
  x: number
  y: number
  at: { x: number; y: number }
  clip?: { text: string; clip: TileClip } | null
}

/** Copy / paste for the canvas. Left to the page while text is being typed or selected. A paste
 *  back into the workflow it came from lands beside the originals, stepping on with each paste of
 *  the same copy; elsewhere it lands in the middle of the view. `tick` marks Copy as just done. */
export function useTileClipboard(
  selectedIds: string[],
  tick: (label: string) => void,
  canvasRef: RefObject<HTMLDivElement | null>,
  screenToFlowPosition: ReturnType<typeof useReactFlow>['screenToFlowPosition']
): {
  copySelection: () => string | null
  pasteClip: (text: string, clip: TileClip, point?: { x: number; y: number }) => void
  paneMenu: PaneMenuState | null
  setPaneMenu: (m: PaneMenuState | null) => void
  openPaneMenu: (e: ReactMouseEvent | MouseEvent) => void
} {
  const pasteCount = useRef<{ text: string; n: number }>({ text: '', n: 0 })
  const copySelection = useCallback((): string | null => {
    const clip = useGraph.getState().copyTiles(selectedIds)
    if (!clip) return null
    tick('Copy')
    return JSON.stringify(clip)
  }, [selectedIds, tick])
  const pasteClip = useCallback(
    (text: string, clip: TileClip, point?: { x: number; y: number }) => {
      const g = useGraph.getState()
      let at: { x: number; y: number }
      if (point) at = point
      else if (g.copiedHere(clip)) {
        const k = pasteCount.current.text === text ? pasteCount.current.n + 1 : 1
        pasteCount.current = { text, n: k }
        const c = clipCorner(clip)
        at = { x: c.x + 40 * k, y: c.y + 40 * k }
      } else {
        const box = canvasRef.current?.getBoundingClientRect()
        const mid = box
          ? screenToFlowPosition({ x: box.left + box.width / 2, y: box.top + box.height / 2 })
          : { x: 0, y: 0 }
        const c = clipCorner(clip)
        const w = Math.max(...clip.nodes.map((n) => n.position.x)) - c.x
        const h = Math.max(...clip.nodes.map((n) => n.position.y)) - c.y
        at = { x: mid.x - w / 2 - 80, y: mid.y - h / 2 - 40 }
      }
      // The pasted tiles show up selected; a Load tile's input that couldn't be copied over
      // shows when it runs (its file not found).
      void g.pasteTiles(clip, at).then(({ errors }) => {
        if (errors.length) console.warn('Pasted Load tile inputs not copied:', errors)
      })
    },
    // canvasRef is the canvas's ref object — stable, listed for the linter only
    [screenToFlowPosition, canvasRef]
  )
  // The canvas's right-click menu: Paste (at the pointer), once the clipboard is read — greyed when
  // it holds no copy of tiles.
  const [paneMenu, setPaneMenu] = useState<PaneMenuState | null>(null)
  const openPaneMenu = useCallback(
    (e: ReactMouseEvent | MouseEvent) => {
      e.preventDefault()
      const at = screenToFlowPosition({ x: e.clientX, y: e.clientY })
      setPaneMenu({ x: e.clientX, y: e.clientY, at })
      const read =
        typeof window.api.readText === 'function'
          ? window.api.readText()
          : navigator.clipboard.readText()
      void read.then(
        (text) => {
          const clip = parseClip(text)
          setPaneMenu((m) => (m ? { ...m, clip: clip ? { text, clip } : null } : m))
        },
        () => setPaneMenu((m) => (m ? { ...m, clip: null } : m))
      )
    },
    [screenToFlowPosition]
  )
  useEffect(() => {
    if (!paneMenu) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setPaneMenu(null)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [paneMenu])
  useEffect(() => {
    const typing = (): boolean => {
      const el = document.activeElement as HTMLElement | null
      return (
        !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName ?? ''))
      )
    }
    const onCopy = (e: ClipboardEvent): void => {
      if (typing() || !!window.getSelection()?.toString()) return
      const text = copySelection()
      if (!text || !e.clipboardData) return
      e.clipboardData.setData('text/plain', text)
      e.preventDefault()
    }
    const onPaste = (e: ClipboardEvent): void => {
      if (typing()) return
      const text = e.clipboardData?.getData('text/plain') ?? ''
      const clip = parseClip(text)
      if (!clip) return
      e.preventDefault()
      pasteClip(text, clip)
    }
    document.addEventListener('copy', onCopy)
    document.addEventListener('paste', onPaste)
    return () => {
      document.removeEventListener('copy', onCopy)
      document.removeEventListener('paste', onPaste)
    }
  }, [copySelection, pasteClip])
  return { copySelection, pasteClip, paneMenu, setPaneMenu, openPaneMenu }
}
