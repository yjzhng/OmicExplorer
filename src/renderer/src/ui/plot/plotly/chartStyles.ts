/** PlotlyChart's overlay styles: the gene picker over the title band, the no-data note and the
 *  guide-drag value tooltip. */
import type { CSSProperties } from 'react'
import { UI } from '../../app/theme'

/** The gene picker over the figure's title band: top-centre; only the picker itself takes clicks. */
export const geneTitleStyle: CSSProperties = {
  position: 'absolute',
  top: 0,
  left: 0,
  right: 0,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  pointerEvents: 'none'
}

/** The no-data note, centred in the chart's box (the figure under it hidden). */
export const emptyNoteStyle: CSSProperties = {
  position: 'absolute',
  inset: 0,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 16,
  textAlign: 'center',
  color: UI.textMuted,
  fontSize: 13,
  pointerEvents: 'none'
}

/** Floating tooltip for the guide-drag value preview (positioned imperatively during a drag). */
export const tipStyle: CSSProperties = {
  position: 'fixed',
  pointerEvents: 'none',
  zIndex: 2000,
  background: 'rgba(20,20,20,0.85)',
  color: '#fff',
  padding: '2px 6px',
  borderRadius: 4,
  fontSize: 11,
  fontWeight: 600,
  whiteSpace: 'nowrap'
}
