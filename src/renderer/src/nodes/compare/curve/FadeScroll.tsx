/** The Curve fit window's scroll box for the baseline grid: scrolls both ways and fades an edge
 *  while more is out of view past it, starting past the grid's pinned header chips. */
import { type ReactNode, useCallback, useLayoutEffect, useRef, useState } from 'react'
import { styles } from './styles'

/** A scroll box (both ways) that fades an edge while more is scrolled out of view past it, as the
 *  data table does; the top / left fades start past the pinned header chips (`data-pin`). */
export function FadeScroll({
  maxHeight,
  onWidth,
  children
}: {
  maxHeight: number
  /** the box's inner width (less any scrollbar), as it changes */
  onWidth?: (w: number) => void
  children: ReactNode
}): ReactNode {
  const ref = useRef<HTMLDivElement>(null)
  const [f, setF] = useState({
    top: false,
    bottom: false,
    left: false,
    right: false,
    headH: 0,
    headW: 0,
    barX: 0,
    barY: 0
  })
  const update = useCallback(() => {
    const el = ref.current
    if (!el) return
    const top = el.querySelector<HTMLElement>('[data-pin="top"]')
    const left = el.querySelector<HTMLElement>('[data-pin="left"]')
    const next = {
      top: el.scrollTop > 0,
      bottom: el.scrollTop + el.clientHeight < el.scrollHeight - 1,
      left: el.scrollLeft > 0,
      right: el.scrollLeft + el.clientWidth < el.scrollWidth - 1,
      headH: top?.offsetHeight ?? 0,
      headW: left?.offsetWidth ?? 0,
      barX: Math.max(0, el.offsetHeight - el.clientHeight),
      barY: Math.max(0, el.offsetWidth - el.clientWidth)
    }
    setF((p) =>
      (Object.keys(next) as Array<keyof typeof next>).every((k) => p[k] === next[k]) ? p : next
    )
    onWidth?.(el.clientWidth)
  }, [onWidth])
  useLayoutEffect(() => {
    update()
    const ro = new ResizeObserver(update)
    if (ref.current) {
      ro.observe(ref.current)
      if (ref.current.firstElementChild) ro.observe(ref.current.firstElementChild)
    }
    return () => ro.disconnect()
  }, [update])
  return (
    <div style={{ position: 'relative', minWidth: 0 }}>
      <div ref={ref} onScroll={update} style={{ overflow: 'auto', maxHeight, minWidth: 0 }}>
        {children}
      </div>
      {f.top && (
        <div
          style={{ ...styles.fade, ...styles.fadeTop, top: f.headH, left: f.headW, right: f.barY }}
        />
      )}
      {f.bottom && (
        <div
          style={{
            ...styles.fade,
            ...styles.fadeBottom,
            bottom: f.barX,
            left: f.headW,
            right: f.barY
          }}
        />
      )}
      {f.left && (
        <div
          style={{
            ...styles.fadeV,
            ...styles.fadeLeft,
            left: f.headW,
            top: f.headH,
            bottom: f.barX
          }}
        />
      )}
      {f.right && (
        <div
          style={{
            ...styles.fadeV,
            ...styles.fadeRight,
            right: f.barY,
            top: f.headH,
            bottom: f.barX
          }}
        />
      )}
    </div>
  )
}
