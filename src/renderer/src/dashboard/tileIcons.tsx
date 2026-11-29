/** A dashboard tile's header-button glyphs (16px stroke icons on currentColor): copy, copied,
 *  copying, download and data. */
import type { ReactNode } from 'react'

/** Header-button glyphs (16px stroke icons on currentColor). */
const glyph = {
  width: 16,
  height: 16,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const
}

/** Copy: two overlapping sheets. */
export function IconCopy(): ReactNode {
  return (
    <svg {...glyph}>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M15 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h3" />
    </svg>
  )
}

/** Copied: a tick, shown while the copy feedback is on. */
export function IconCheck(): ReactNode {
  return (
    <svg {...glyph}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  )
}

/** Copying: a faint ring with a turning arc, as StatusNote's progress glyph — turned as an HTML
 *  box round the SVG (app.css `oe-spin`), which the compositor keeps turning while the copy holds
 *  the main thread. */
export function IconSpin(): ReactNode {
  return (
    <span className="oe-spin" style={{ display: 'inline-flex' }}>
      <svg {...glyph}>
        <circle cx="12" cy="12" r="9" opacity="0.3" />
        <path d="M12 3a9 9 0 0 1 9 9" />
      </svg>
    </span>
  )
}

/** Download: tray with a downward arrow (matches the top-nav export glyph). */
/** Data (a file: folded corner, lines of text) — saving a table: a Data table tile's download, and
 *  the Enrichment / STRING tiles' Export data button. */
/** (also drawn by the User guide) */
export function IconData(): ReactNode {
  return (
    <svg {...glyph}>
      <path d="M6 3h8l4 4v14H6z" />
      <path d="M14 3v4h4" />
      <path d="M9 12h6M9 16h6" />
    </svg>
  )
}

/** (also drawn by the User guide) */
export function IconDownload(): ReactNode {
  return (
    <svg {...glyph}>
      <path d="M12 4v11" />
      <path d="M7.5 10.5L12 15l4.5-4.5" />
      <path d="M4 17v2.5h16V17" />
    </svg>
  )
}
