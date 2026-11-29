/**
 * The layout switch (Flowchart / Form): the top bar's toggle with its icons, and the large tiles
 * Settings and the user guide pick it with.
 */
import type { ReactNode } from 'react'
import { UI } from '../ui/app/theme'
import { ToggleSwitch } from '../ui/controls/ToggleSwitch'
import { useAppSettings } from '../ui/app/useAppSettings'
import { LAYOUTS } from './shared'
import { styles } from './styles'

/** Flowchart / Form, in the main nav after the workflow selector: the same setting as the Settings
 *  tiles. */
export function LayoutToggle() {
  const uiStyle = useAppSettings((s) => s.uiStyle)
  const update = useAppSettings((s) => s.update)
  // The app's sliding switch, pill-shaped and in the subtle tone, so it sits as quietly as the
  // folder / workflow chip beside it.
  return (
    <ToggleSwitch
      label="Workflow editor mode"
      size="lg"
      tone="subtle"
      value={uiStyle}
      options={LAYOUTS.map((o) => ({
        value: o.v,
        label: (
          // One text line tall, so the switch matches the workflow chip's height; the negative
          // margin takes back some of the padding meant for a word.
          <span style={styles.layoutIconBox} aria-label={o.label}>
            <LayoutIcon kind={o.v} />
          </span>
        ),
        title: `${o.label} — ${o.hint}`
      }))}
      onChange={(v) => update({ uiStyle: v })}
    />
  )
}
/** A layout's small icon for the nav switch: the Settings glyph (below) redrawn at icon size —
 *  Flow, one node wired to two; Form, a step list beside two panels. */
export function LayoutIcon({ kind }: { kind: 'flow' | 'form' }): ReactNode {
  const common = {
    width: 14,
    height: 14,
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.7,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
    style: { display: 'block', flex: '0 0 auto' }
  }
  return kind === 'flow' ? (
    <svg {...common}>
      <rect x="1" y="6" width="4" height="4" rx="1" />
      <rect x="11" y="1.5" width="4" height="4" rx="1" />
      <rect x="11" y="10.5" width="4" height="4" rx="1" />
      <path d="M5 8 C8 8 8 3.5 11 3.5" />
      <path d="M5 8 C8 8 8 12.5 11 12.5" />
    </svg>
  ) : (
    <svg {...common}>
      <rect x="1" y="1.5" width="5" height="13" rx="1" />
      <rect x="8" y="1.5" width="7" height="5.5" rx="1" />
      <rect x="8" y="9" width="7" height="5.5" rx="1" />
    </svg>
  )
}
/** A layout's glyph for its Settings tile, drawn in currentColor. Flow: three nodes wired left to
 *  right, the canvas in miniature. Form: a step list down the left beside a stack of panels. */
export function LayoutGlyph({ kind }: { kind: 'flow' | 'form' }): ReactNode {
  const common = {
    width: 72,
    height: 48,
    viewBox: '0 0 72 48',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true
  }
  return kind === 'flow' ? (
    <svg {...common}>
      <rect x="3" y="18" width="16" height="12" rx="3" />
      <rect x="29" y="5" width="16" height="12" rx="3" />
      <rect x="29" y="31" width="16" height="12" rx="3" />
      <rect x="54" y="18" width="15" height="12" rx="3" />
      <path d="M19 24 C24 24 24 11 29 11" />
      <path d="M19 24 C24 24 24 37 29 37" />
      <path d="M45 11 C50 11 49 24 54 24" />
    </svg>
  ) : (
    <svg {...common}>
      <rect x="3" y="4" width="20" height="40" rx="3" />
      <path d="M8 12h10M8 20h10M8 28h10M8 36h6" />
      <rect x="29" y="4" width="40" height="17" rx="3" />
      <rect x="29" y="27" width="40" height="17" rx="3" />
      <path d="M35 12h20M35 35h14" />
    </svg>
  )
}
/** The workflow editor mode as two tiles, each a glyph, a name and a line — Settings › Appearance,
 *  and the User guide, which shows (and sets) the same choice. */
export function LayoutPicker() {
  const uiStyle = useAppSettings((s) => s.uiStyle)
  const update = useAppSettings((s) => s.update)
  return (
    <div style={styles.layoutTiles} role="radiogroup" aria-label="Workflow editor mode">
      {LAYOUTS.map((o) => {
        const on = uiStyle === o.v
        return (
          <button
            key={o.v}
            role="radio"
            aria-checked={on}
            onClick={() => update({ uiStyle: o.v })}
            style={{
              ...styles.layoutTile,
              // Whole shorthand, so nothing is left behind when the choice moves.
              border: `2px solid ${on ? UI.accent : UI.border}`,
              background: on ? UI.panelAlt : 'transparent'
            }}
          >
            <span style={{ color: on ? UI.accent : UI.textMuted }}>
              <LayoutGlyph kind={o.v} />
            </span>
            <span style={styles.layoutTileTitle}>{o.label}</span>
            <span style={styles.layoutTileText}>{o.hint}</span>
          </button>
        )
      })}
    </div>
  )
}
