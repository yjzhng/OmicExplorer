/** A PlotlyChart's WebGL rationing (glBudget.ts): its slot, registered before its first render so
 *  that render is already in the right mode, and kept told whether the chart is dense and shown. */
import { type Dispatch, type SetStateAction, useLayoutEffect } from 'react'
import Plotly from 'plotly.js-strict-dist-min'
import { glSlot, type GlSlot } from '../glBudget'

/** Register the chart's WebGL slot (once per mount) and keep it up to date. A change of
 *  permission re-renders the chart in place through `setGlTick`; `blankRef` marks a plot emptied
 *  while hidden, `hiddenDrawRef` a draw skipped while hidden — both drawn for real when shown. */
export function useGlSlot(
  ref: { current: HTMLDivElement | null },
  dense: boolean,
  scenes: number,
  glSlotRef: { current: GlSlot | null },
  blankRef: { current: boolean },
  hiddenDrawRef: { current: boolean },
  setGlTick: Dispatch<SetStateAction<number>>
): void {
  useLayoutEffect(() => {
    const el = ref.current
    const slot = glSlot({ dense, shown: !!el && el.offsetParent !== null, scenes }, (allowed) => {
      // Its slot taken while it's hidden: free the WebGL context with an empty plot (at its size,
      // so showing it isn't a re-fit) rather than redraw it as SVG for nobody — that redraw, for
      // every plot of the tab just left, was a busy second or more after each tab switch. It's
      // drawn for real when its tab is shown again (below).
      if (!allowed && el && el.offsetParent === null) {
        const lay = (el as unknown as { _fullLayout?: { width?: number; height?: number } })
          ._fullLayout
        blankRef.current = true
        void Plotly.react(el, [], { width: lay?.width, height: lay?.height })
        return
      }
      // Granted while on screen and already drawn (as SVG): it takes WebGL at its next redraw for
      // its own reasons, not now — redrawing every plot of a tab just shown, for a look that
      // doesn't change, was a busy second after each switch. (Emptied ones are drawn on show.)
      if (
        allowed &&
        el &&
        el.offsetParent !== null &&
        !blankRef.current &&
        el.querySelector('.main-svg')
      )
        return
      setGlTick((n) => n + 1)
    })
    glSlotRef.current = slot
    // A dropped context (Chromium's per-page cap) → SVG from now on, never a blank plot. The event
    // doesn't bubble, so listen in the capture phase.
    const onLost = (): void => slot.lost()
    el?.addEventListener('webglcontextlost', onLost, true)
    // On screen or not: a hidden dashboard tab is display:none, so the box goes to 0×0.
    const ro =
      el && typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            const shown = el.offsetParent !== null
            slot.update({ shown })
            if (shown && (blankRef.current || hiddenDrawRef.current)) setGlTick((n) => n + 1)
          })
        : null
    if (el) ro?.observe(el)
    return () => {
      ro?.disconnect()
      el?.removeEventListener('webglcontextlost', onLost, true)
      slot.release()
      glSlotRef.current = null
    }
    // Registered once per mount; density changes go through update below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useLayoutEffect(() => {
    glSlotRef.current?.update({ dense, scenes })
  }, [dense, scenes, glSlotRef])
}
