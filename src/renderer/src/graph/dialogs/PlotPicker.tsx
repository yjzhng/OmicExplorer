/** A plot group's plot picker in its details panel: ‹ [plot ▾] › stepping through and listing the
 *  group's plots. */
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { PagerTrigger } from '../../ui/controls/PagerTrigger'
import { PALETTES } from '../../ui/app/theme'
import { useUiTheme } from '../../ui/app/useUiTheme'
import { accentOf, plotLabel } from '../registry'
import { tileNameText } from '../canvas/tileNameStyles'
import type { PlotChild } from '../types'
import { sectionOfKind } from './plotMenu'
import { AddPlotItem } from './AddPlotItem'

/** The tile name's size, px (tileNameText) — the plot picker after it matches. */
const NAME_PX = tileNameText.fontSize as number

/** A group's plot picker for its details panel: the tile gene pager's ‹ [name ▾] › trigger
 *  (PagerTrigger) — the arrows step through the group's plots, the name opens the list — over the
 *  plot tile's own dropdown (AddPlotMenu's window, section headers and rows, the shown plot
 *  ticked): the group's plots in tile order, a category header over each run of plots from one of
 *  the menu's categories. The panel draws at screen scale, so the window does too (no zoom). */
export function PlotPicker({
  plots,
  current,
  onPick
}: {
  /** the group's plots, in tile order */
  plots: PlotChild[]
  current: string
  onPick: (id: string) => void
}): ReactNode {
  const p = PALETTES[useUiTheme((s) => s.mode)]
  const [open, setOpen] = useState(false)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent): void => {
      const t = e.target as Node
      if (!menuRef.current?.contains(t) && !btnRef.current?.contains(t)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  const sections = useMemo(() => {
    // each plot under the first menu section holding an entry it matches, else "Other"
    const sectionOf = (c: PlotChild): string => sectionOfKind(c.kind)
    // In tile order, so the list and the arrows read as the tile does; a new header wherever the
    // category changes (a category the plots were dragged apart from heads each of its runs).
    const runs: { key: string; label: string; items: { id: string; label: string }[] }[] = []
    for (const c of plots) {
      const label = sectionOf(c)
      const name = plotLabel(c.kind, c.config)
      // two plots of one kind told apart by their place among that kind
      const same = plots.filter((o) => plotLabel(o.kind, o.config) === name)
      const item = { id: c.id, label: same.length > 1 ? `${name} ${same.indexOf(c) + 1}` : name }
      const last = runs[runs.length - 1]
      if (last?.label === label) last.items.push(item)
      else runs.push({ key: c.id, label, items: [item] })
    }
    return runs
  }, [plots])
  const items = sections.flatMap((sec) => sec.items)
  const idx = items.findIndex((it) => it.id === current)
  // Step through the plots, wrapping.
  const step = (d: -1 | 1): void => {
    const n = items.length
    if (n) onPick(items[(((idx + d) % n) + n) % n].id)
  }
  const plotAccent = accentOf('plotting')
  // Sized to the tile name it follows (tileNameText's 14px): the trigger at that size, and the
  // dropdown — the tile menu's 12px rows — scaled up to it.
  const z = NAME_PX / 12
  return (
    <>
      <PagerTrigger
        name={items[idx]?.label ?? ''}
        open={open}
        onToggle={() => {
          if (!open && btnRef.current) setRect(btnRef.current.getBoundingClientRect())
          setOpen((o) => !o)
        }}
        btnRef={btnRef}
        onStep={step}
        canStep={items.length > 1}
        noun="plot"
        title="Jump to a plot"
        fontSize={NAME_PX}
      />
      {open &&
        rect &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: 'fixed',
              // Hung from whichever end of the trigger leaves it the room — from its right end in
              // the screen's right half — so the window keeps its rows' width, not squeezed by the
              // screen edge.
              ...(rect.left > window.innerWidth / 2
                ? { right: window.innerWidth - rect.right }
                : { left: rect.left }),
              top: rect.bottom + 4 * z,
              width: 'max-content',
              minWidth: Math.max(rect.width, 220 * z),
              zIndex: 5000,
              background: p.panelAlt,
              border: `1px solid ${p.border}`,
              borderRadius: 6 * z,
              boxShadow: '0 6px 20px rgba(0,0,0,0.45)',
              padding: 4 * z,
              maxHeight: 340 * z,
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column'
            }}
          >
            {sections.map((sec, si) => (
              <div key={sec.key}>
                <div
                  style={{
                    padding: `${(si === 0 ? 2 : 6) * z}px ${6 * z}px ${2 * z}px`,
                    fontSize: 9.5 * z,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: 0.5 * z,
                    color: p.textMuted
                  }}
                >
                  {sec.label}
                </div>
                {sec.items.map((it) => (
                  <AddPlotItem
                    key={it.id}
                    label={it.label}
                    checked={it.id === current}
                    z={z}
                    colors={{ text: p.text, hover: p.panel, accent: plotAccent }}
                    onClick={() => {
                      onPick(it.id)
                      setOpen(false)
                    }}
                  />
                ))}
              </div>
            ))}
          </div>,
          document.body
        )}
    </>
  )
}
