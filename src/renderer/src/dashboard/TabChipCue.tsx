/** The cue on a results tab chip when you jump to it from the canvas. */
import { type CSSProperties, type ReactNode, useLayoutEffect, useRef } from 'react'
import { EASE, NOTICE_MS } from '../ui/app/theme'
import { useUiTheme } from '../ui/app/useUiTheme'
import { useAppView } from '../ui/app/useAppView'
import { styles } from './resultsViewStyles'

/** A tab chip's cue when you jump to it from the canvas (useAppView.openResultsTab): the gene
 *  selector's — the same layer and animation (app.css oe-cue) — once the slide across settles.
 *  The chip lightens, fill and outline: the layer reaches over the chip's border, under its text.
 *  The chip is first scrolled into view in its row.
 *
 *  Its own component, subscribed on its own, so the dashboard doesn't re-render when the cue starts
 *  or clears; and the scroll moves only the tab row — `scrollIntoView` also scrolls every ancestor,
 *  the sliding page among them, and shook it mid-slide. */
export function TabChipCue({ id }: { id: string }): ReactNode {
  const key = useAppView((s) => (s.tabCue?.id === id && !s.paging ? s.tabCue.key : null))
  const mode = useUiTheme((s) => s.mode)
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const chip = ref.current?.parentElement
    const row = chip?.parentElement
    if (key === null || !chip || !row) return
    const c = chip.getBoundingClientRect()
    const r = row.getBoundingClientRect()
    if (c.left < r.left) row.scrollLeft -= r.left - c.left
    else if (c.right > r.right) row.scrollLeft += c.right - r.right
  }, [key])
  if (key === null) return null
  return (
    <span
      ref={ref}
      key={key}
      aria-hidden
      onAnimationEnd={() => useAppView.getState().endCue('tabCue', key)}
      style={
        {
          ...styles.tabCue,
          // toward white: all the way on the dark theme's light-grey chip, less on the light
          // theme's dark one, whose white text must stay readable
          background: `rgba(255, 255, 255, ${mode === 'dark' ? 1 : 0.55})`,
          animation: `oe-cue ${NOTICE_MS.cue}ms ${EASE.move} both`
        } as CSSProperties
      }
    />
  )
}
