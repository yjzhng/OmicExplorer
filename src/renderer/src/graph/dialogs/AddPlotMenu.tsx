/** A plot group tile's "Select plots" menu: the plots its upstream can feed, by section, each a
 *  toggle, with a select-all per section. */
import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { styles } from '../../nodes/kit/settings/styles'
import { Chevron } from '../../nodes/kit/settings/controls'
import { UI } from '../../ui/app/theme'
import { accentOf, canConnect, entryKey } from '../registry'
import { gatePlotEntries, UNWIRED, type UpstreamFacts } from '../run/requirements'
import type { NodeKind, PlotChild } from '../types'
import { useZoomDropdown } from './useZoomDropdown'
import { childMatchesEntry, entryPresent, plotMenuGroups, sectionCount } from './plotMenu'
import { AddPlotItem } from './AddPlotItem'

/** Themed "Select plots (n)" dropdown, replacing the native <select> so the menu matches the app UI
 *  (not the OS popup) and can flag plot kinds already in the group. The list is portaled to <body>
 *  as a FIXED overlay so it floats above the tile detail window (never growing it) and renders
 *  crisply at device resolution — but every metric is multiplied by the live canvas zoom `z`, and
 *  it's positioned at the trigger's on-screen rect, so it visually tracks the zoomed tile. It uses
 *  concrete palette colours (var(--…) don't resolve on <body>, outside the app root). */
export function AddPlotMenu({
  children,
  onAdd,
  onRemove,
  upstreamKind,
  upstream
}: {
  children: PlotChild[]
  /** append one or more plot subcards (each a kind + optional config override) */
  onAdd: (specs: { kind: NodeKind; override?: Record<string, unknown> }[]) => void
  /** remove the given subcards by id */
  onRemove: (childIds: string[]) => void
  /** the group's upstream node kind — hides plots that can't consume it (invalid data→plot combos) */
  upstreamKind?: NodeKind
  /** what the upstream data carries — hides plots whose requirement it can't meet */
  upstream?: UpstreamFacts
}) {
  const { open, toggle, rect, z, p, btnRef, menuRef } = useZoomDropdown()
  const facts = upstream ?? UNWIRED
  // Only offer plots the upstream can actually feed (an unwired group offers all), and drop those
  // whose data requirement (response axes, annotations, …) the upstream can't meet.
  const menuGroups = useMemo(
    () =>
      plotMenuGroups(facts)
        .map((g) => ({
          ...g,
          entries: gatePlotEntries(
            upstreamKind ? g.entries.filter((e) => canConnect(upstreamKind, e.kind)) : g.entries,
            facts
          )
        }))
        .filter((g) => g.entries.length > 0),
    [upstreamKind, facts]
  )
  const plotAccent = accentOf('plotting') // the plot-tile accent, for highlighting selected entries
  // Categories the user has collapsed (labels). All start expanded.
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
        <span>Select plots ({children.length})</span>
        {/* Same open chevron as the category headers: points down, rotates up while the menu is open. */}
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
              const active = sectionCount(g.entries, children)
              const total = g.entries.length
              const present = g.entries.filter((e) => entryPresent(e, children)).length
              const allOn = present === total // every entry in the category is added
              const isOpen = !collapsed.has(g.label)
              // Select-all toggles the whole category: all present → remove them all; otherwise add
              // the missing ones (in one undoable step).
              const toggleAll = (): void => {
                if (allOn) {
                  onRemove(
                    children
                      .filter((c) => g.entries.some((e) => childMatchesEntry(c, e)))
                      .map((c) => c.id)
                  )
                } else {
                  onAdd(
                    g.entries
                      .filter((e) => !entryPresent(e, children))
                      .map((e) => ({ kind: e.kind, override: e.override }))
                  )
                }
              }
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
                    {/* Select/deselect the whole category (LEFT). Tri-state: filled=all, dash=some, empty=none. */}
                    <button
                      title={allOn ? 'Remove all in category' : 'Add all in category'}
                      onClick={toggleAll}
                      style={{
                        flex: '0 0 auto',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: 15 * z,
                        height: 15 * z,
                        borderRadius: 4 * z,
                        border: `1px solid ${present > 0 ? plotAccent : p.border}`,
                        background: allOn ? plotAccent : 'transparent',
                        color: allOn ? p.panelAlt : plotAccent,
                        fontSize: 10 * z,
                        lineHeight: 1,
                        cursor: 'pointer',
                        padding: 0
                      }}
                    >
                      {allOn ? '✓' : present > 0 ? '–' : ''}
                    </button>
                    {/* Caret + label: click to expand/collapse the category. */}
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
                      {/* Open chevron: points right when collapsed, rotates to point down when expanded. */}
                      <Chevron size={10 * z} deg={isOpen ? 90 : 0} />
                      <span>{g.label}</span>
                    </button>
                    {/* Count of active plots (RIGHT) — accent when >0, muted grey at 0. */}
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
                        checked={entryPresent(e, children)}
                        z={z}
                        colors={{ text: p.text, hover: p.panel, accent: plotAccent }}
                        // A toggle: a ticked plot is taken out of the group (every copy of it),
                        // an unticked one added. The group's last plot stays — removing it would
                        // delete the tile from a menu.
                        onClick={() => {
                          const ids = children
                            .filter((c) => childMatchesEntry(c, e))
                            .map((c) => c.id)
                          if (!ids.length) onAdd([{ kind: e.kind, override: e.override }])
                          else if (ids.length < children.length) onRemove(ids)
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
