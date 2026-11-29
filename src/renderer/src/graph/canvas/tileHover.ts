/** A canvas tile's hover: when its "+" and drag hint show (and which way the hint bends), and
 *  ending the hover once the pointer is no longer over the tile. */
import { type RefObject, useEffect, useState } from 'react'
import { useGraph } from '../store'

/** The tile's "+" (and its drag arrow): shown only while hovering a tile that isn't open, after the
 *  pointer has rested a moment; and which way the tile's outgoing connections run, for the hint's
 *  curve. */
export function usePlusHint(
  id: string,
  hovered: boolean,
  configOpen: boolean
): { showPlus: boolean; outBend: Bend } {
  // The "+" (and its drag arrow) only while hovering a tile that isn't open — an open tile's
  // settings are showing, and the prompt would compete with them.
  // …and only after the pointer has rested on the tile for a moment, so passing over tiles doesn't
  // flash them.
  const [lingered, setLingered] = useState(false)
  useEffect(() => {
    if (!hovered) return
    const t = setTimeout(() => setLingered(true), PLUS_DELAY_MS)
    return () => {
      clearTimeout(t)
      setLingered(false)
    }
  }, [hovered])
  const showPlus = hovered && lingered && !configOpen
  // Which way the tile's existing outgoing connections run, for the drag hint's curve.
  const outBend = useGraph((s): Bend => {
    const me = s.nodes.find((n) => n.id === id)
    if (!me) return 'none'
    const sx = me.position.x + (me.measured?.width ?? 230)
    const sy = me.position.y + (me.measured?.height ?? 120) / 2
    let flatOrUp = false
    let down = false
    for (const e of s.edges) {
      if (e.source !== id) continue
      const t = s.nodes.find((n) => n.id === e.target)
      if (!t) continue
      const ty = t.position.y + (t.measured?.height ?? 120) / 2
      // Angle above horizontal (screen y runs down), whichever side the target sits on.
      const deg = (Math.atan2(sy - ty, Math.abs(t.position.x - sx) || 1) * 180) / Math.PI
      if (deg >= -FLAT_DEG) flatOrUp = true
      else down = true
    }
    return flatOrUp ? 'down' : down ? 'up' : 'none'
  })
  return { showPlus, outBend }
}

/** Ends a tile's hover when the pointer is no longer over it (see below). */
export function useHoverEnd(
  hovered: boolean,
  setHovered: (on: boolean) => void,
  cardRef: RefObject<HTMLDivElement | null>
): void {
  // The hover can outlive the pointer: mouseleave never fires when the tile moves out from under a
  // still cursor (Tidy, undo, a pan or zoom), when a drag holds the pointer (a connection dragged
  // out of the "+"), or when the cursor leaves the window — and the "+" kept animating on a tile
  // nowhere near the cursor. While hovered, every pointer move re-checks that it's still over the
  // tile, and leaving the window ends it.
  useEffect(() => {
    if (!hovered) return
    const onMove = (e: PointerEvent): void => {
      const card = cardRef.current
      if (!card || !(e.target instanceof Node) || !card.contains(e.target)) setHovered(false)
    }
    const onLeave = (): void => setHovered(false)
    document.addEventListener('pointermove', onMove, true)
    document.documentElement.addEventListener('mouseleave', onLeave)
    window.addEventListener('blur', onLeave)
    return () => {
      document.removeEventListener('pointermove', onMove, true)
      document.documentElement.removeEventListener('mouseleave', onLeave)
      window.removeEventListener('blur', onLeave)
    }
  }, [hovered, setHovered, cardRef])
}
/** How long the pointer rests on a tile before its "+" and drag hint appear. */
const PLUS_DELAY_MS = 1500
/** An existing connection within ±this many degrees of horizontal counts as flat. */
const FLAT_DEG = 10
/** The drag hint's shape: straight, or a sigmoid bending down / up. */
export type Bend = 'none' | 'down' | 'up'
