/** Settings › Plot defaults' single-choice plot picker, drawn as the tile's "Select plots" menu. */
import { type ReactNode, useState } from 'react'
import { createPortal } from 'react-dom'
import { styles } from '../../nodes/kit/settings/styles'
import { Chevron } from '../../nodes/kit/settings/controls'
import { UI } from '../../ui/app/theme'
import { accentOf, entryKey, type PlotMenuEntry } from '../registry'
import type { NodeKind } from '../types'
import { useZoomDropdown } from './useZoomDropdown'
import { plotMenuGroupsFor } from './plotMenu'
import { AddPlotItem } from './AddPlotItem'

/** Settings › Plot defaults' plot picker: the plot tile's own "Select plots" menu (AddPlotMenu —
 *  same window, collapsible section headers with their count, rows), single-choice: the plots a
 *  step of `upstreamKind` feeds, each Response plot (Dose response, Time response…) its own entry. The
 *  section count is 1 where the picked plot sits. */
export function PlotEntryMenu({
  value,
  upstreamKind,
  onChange
}: {
  /** the picked entry's key (entryKey) */
  value: string
  upstreamKind: NodeKind
  onChange: (entry: PlotMenuEntry) => void
}): ReactNode {
  const { open, toggle, setOpen, rect, z, p, btnRef, menuRef } = useZoomDropdown()
  const menuGroups = plotMenuGroupsFor(upstreamKind)
  const picked = menuGroups.flatMap((g) => g.entries).find((e) => entryKey(e) === value)
  const plotAccent = accentOf('plotting')
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())
  const toggleSection = (label: string): void =>
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(label)) next.delete(label)
      else next.add(label)
      return next
    })
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <button ref={btnRef} onClick={toggle} style={{ ...styles.input, ...styles.menuTrigger }}>
        <span>{picked?.label ?? 'Select a plot'}</span>
        <span style={{ color: UI.textMuted, display: 'inline-flex' }}>
          <Chevron size={11} deg={open ? -90 : 90} />
        </span>
      </button>
      {open &&
        rect &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: 'fixed',
              left: rect.left,
              top: rect.bottom + 4 * z,
              minWidth: rect.width,
              zIndex: 4000,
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
            {menuGroups.map((g, gi) => {
              const active = g.entries.some((e) => entryKey(e) === value) ? 1 : 0
              const isOpen = !collapsed.has(g.label)
              return (
                <div key={g.label}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6 * z,
                      padding: `${gi === 0 ? 2 * z : 6 * z}px ${6 * z}px ${2 * z}px`,
                      fontSize: 9.5 * z,
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      letterSpacing: 0.5 * z,
                      color: p.textMuted
                    }}
                  >
                    <button
                      onClick={() => toggleSection(g.label)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 5 * z,
                        flex: 1,
                        minWidth: 0,
                        border: 'none',
                        background: 'transparent',
                        color: 'inherit',
                        font: 'inherit',
                        letterSpacing: 'inherit',
                        textTransform: 'inherit',
                        cursor: 'pointer',
                        padding: 0,
                        textAlign: 'left'
                      }}
                    >
                      <Chevron size={10 * z} deg={isOpen ? 90 : 0} />
                      <span>{g.label}</span>
                    </button>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        minWidth: 14 * z,
                        height: 14 * z,
                        padding: `0 ${4 * z}px`,
                        borderRadius: 7 * z,
                        fontSize: 9 * z,
                        fontWeight: 700,
                        lineHeight: 1,
                        color: active > 0 ? plotAccent : p.textMuted,
                        background: active > 0 ? `${plotAccent}26` : `${p.textMuted}22`
                      }}
                    >
                      {active}
                    </span>
                  </div>
                  {isOpen &&
                    g.entries.map((e) => (
                      <AddPlotItem
                        key={entryKey(e)}
                        label={e.label}
                        checked={entryKey(e) === value}
                        z={z}
                        colors={{ text: p.text, hover: p.panel, accent: plotAccent }}
                        onClick={() => {
                          onChange(e)
                          setOpen(false)
                        }}
                      />
                    ))}
                </div>
              )
            })}
          </div>,
          document.body
        )}
    </div>
  )
}
