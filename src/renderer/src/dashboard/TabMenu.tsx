/** The results tab row's overflow menu (shown while the tabs don't fit): every tab in a list, to
 *  open one or drag it to a new place. */
import { Fragment, type ReactNode, useEffect, useRef, useState } from 'react'
import { Chevron } from '../ui/controls/Chevron'
import { UI } from '../ui/app/theme'
import { styles } from './resultsViewStyles'

/** The tab row's overflow menu: a button at the row's right end (shown while the tabs don't fit)
 *  opening a list of every tab — click one to open it, drag one up or down to move it (the same
 *  order the row shows). Closes on a pick, a click outside, or Escape. */
export function TabMenu({
  tabs,
  activeId,
  onOpen,
  onMove
}: {
  tabs: Array<{ id: string; title: string; tip: string; count: number }>
  activeId: string | undefined
  onOpen: (id: string) => void
  /** drop tab `id` into insertion slot `index` (0..n in the current order) */
  onMove: (id: string, index: number) => void
}): ReactNode {
  const [open, setOpen] = useState(false)
  const [drag, setDrag] = useState<string | null>(null)
  const [slot, setSlot] = useState<number | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent): void => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('pointerdown', away)
    window.addEventListener('keydown', esc)
    return () => {
      window.removeEventListener('pointerdown', away)
      window.removeEventListener('keydown', esc)
    }
  }, [open])
  const end = (): void => {
    setDrag(null)
    setSlot(null)
  }
  const drop = (): void => {
    if (drag && slot != null) onMove(drag, slot)
    end()
  }
  return (
    <div ref={boxRef} style={styles.menuBox}>
      <button
        className="oe-press"
        style={{ ...styles.menuBtn, ...(open ? styles.menuBtnOpen : null) }}
        title="All groups — pick one, or drag to reorder"
        onClick={() => setOpen((o) => !o)}
      >
        {tabs.length}
        <Chevron deg={open ? -90 : 90} size={10} color="currentColor" />
      </button>
      {open && (
        <div
          className="oe-tabscroll"
          style={styles.menu}
          onDragOver={(e) => {
            if (drag) e.preventDefault()
          }}
          onDrop={(e) => {
            e.preventDefault()
            drop()
          }}
        >
          {tabs.map((t, i) => (
            <Fragment key={t.id}>
              {slot === i && drag && <div style={styles.menuDropMark} />}
              <div
                draggable
                role="button"
                title={t.tip}
                onClick={() => {
                  onOpen(t.id)
                  setOpen(false)
                }}
                onDragStart={(e) => {
                  setDrag(t.id)
                  e.dataTransfer.effectAllowed = 'move'
                }}
                onDragOver={(e) => {
                  if (!drag) return
                  e.preventDefault()
                  e.dataTransfer.dropEffect = 'move'
                  // before this row or after it, by which half the cursor is over
                  const r = e.currentTarget.getBoundingClientRect()
                  const idx = i + (e.clientY > r.top + r.height / 2 ? 1 : 0)
                  if (idx !== slot) setSlot(idx)
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  drop()
                }}
                onDragEnd={end}
                onMouseEnter={() => setHover(t.id)}
                onMouseLeave={() => setHover((h) => (h === t.id ? null : h))}
                style={{
                  ...styles.menuItem,
                  ...(hover === t.id ? { background: UI.panelAlt } : null),
                  ...(t.id === activeId ? styles.menuItemActive : null),
                  ...(drag === t.id ? { opacity: 0.4 } : null)
                }}
              >
                <span style={styles.menuGrip}>⋮⋮</span>
                <span style={styles.menuTitle}>{t.title}</span>
                <span style={styles.tabCount}>{t.count}</span>
              </div>
            </Fragment>
          ))}
          {slot === tabs.length && drag && <div style={styles.menuDropMark} />}
        </div>
      )}
    </div>
  )
}
