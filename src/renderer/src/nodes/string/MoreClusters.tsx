/** The STRING legend's "+N more" list: the clusters folded out of the legend, each a chip that
 *  selects its module's genes. */
import { type ReactNode, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useSelection } from '../../ui/plot/useSelection'
import { UI } from '../../ui/app/theme'
import { VirtualList } from '../../ui/table/VirtualRows'
import { hexA, LEG_FS, type LegChip, moduleKey } from './chrome'

/** The "+N more" chip's list: the folded clusters, in the legend's own look — ■ in the cluster's
 *  colour, its label (in full here), bold while active as a chip is (its genes selected, or the
 *  hovered gene one of them; the rest fade), tinted under the pointer — each clickable as a chip
 *  is. Opens under the chip; Escape or a click outside closes it (a click on the chip itself is
 *  the chip's own toggle). */
export function MoreClusters({
  anchor,
  items,
  moduleIds,
  onToggle,
  onClose
}: {
  anchor: DOMRect
  items: LegChip[]
  moduleIds: string[][]
  onToggle: (ci: number) => void
  onClose: () => void
}): ReactNode {
  const pinnedIds = useSelection((s) => s.pinnedIds)
  const hoverId = useSelection((s) => s.hoverId)
  // the entry under the pointer (its tint)
  const [under, setUnder] = useState(-1)
  useEffect(() => {
    const onDown = (e: MouseEvent): void => {
      const t = e.target as Element | null
      if (t?.closest?.('[data-oe-more-list]') || t?.closest?.('.annotation')) return
      onClose()
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [onClose])
  // Active as a legend chip is: its genes selected, the hovered gene (in any view) one of them, or
  // its hull hovered.
  const active = (ci: number): boolean =>
    ((moduleIds[ci]?.length ?? 0) > 0 && moduleIds[ci].every((id) => pinnedIds.has(id))) ||
    (hoverId != null && (moduleIds[ci]?.includes(hoverId) ?? false)) ||
    hoverId === moduleKey(ci)
  // any cluster at all — a visible chip's too — fades the others, as on the plot
  const anyActive = moduleIds.some((_, ci) => active(ci))
  return createPortal(
    <div
      data-oe-more-list
      className="oe-menu-in"
      style={{
        position: 'fixed',
        left: anchor.left,
        top: anchor.bottom + 4,
        zIndex: 4000,
        maxWidth: 360,
        maxHeight: Math.max(120, window.innerHeight - anchor.bottom - 16),
        overflowY: 'auto',
        background: UI.panel,
        border: `1px solid ${UI.border}`,
        borderRadius: 8,
        boxShadow: '0 8px 30px rgba(0,0,0,0.55)',
        padding: '6px 4px',
        display: 'flex',
        flexDirection: 'column'
      }}
    >
      <VirtualList
        count={items.length}
        style={{ display: 'flex', flexDirection: 'column' }}
        row={(i) => {
          const c = items[i]
          const on = active(c.ci)
          return (
            <button
              key={c.ci}
              onClick={() => onToggle(c.ci)}
              onMouseEnter={() => setUnder(c.ci)}
              onMouseLeave={() => setUnder((u) => (u === c.ci ? -1 : u))}
              style={{
                all: 'unset',
                cursor: 'pointer',
                padding: '3px 8px',
                borderRadius: 4,
                fontSize: LEG_FS,
                fontFamily: 'system-ui, sans-serif',
                fontWeight: on ? 700 : 400,
                // as the chips: full colour when active (or nothing is), faded when another is
                color: anyActive && !on ? hexA(c.color, 0.3) : c.color,
                background: under === c.ci ? UI.panelRaised : 'transparent',
                lineHeight: 1.35
              }}
            >
              ■ {c.label}
            </button>
          )
        }}
      />
    </div>,
    document.body
  )
}
