/** The Home page's Example project button: a menu of the example projects (catalog.ts); picking
 *  one opens it as a new unsaved project. */
import { type CSSProperties, type ReactNode, useState } from 'react'
import { createPortal } from 'react-dom'

import { PALETTES } from '../../ui/app/theme'
import { useUiTheme } from '../../ui/app/useUiTheme'
import { placeMenu } from '../../ui/controls/placeMenu'
import { styles } from '../styles'
import { EXAMPLES } from './catalog'
import { openExample } from './openExample'

const MENU_W = 400

export function ExamplePicker({ style }: { style: CSSProperties }): ReactNode {
  const [at, setAt] = useState<CSSProperties | null>(null)
  // Portalled to <body>, outside the themed app root: coloured from the palette itself.
  const p = PALETTES[useUiTheme((s) => s.mode)]
  return (
    <>
      <button
        className="oe-press oe-home-action"
        style={style}
        aria-haspopup="menu"
        aria-expanded={!!at}
        title="Open a ready-made project on published data"
        onClick={(e) => {
          if (at) return setAt(null)
          // Under the button, its right edge lined up with the button's.
          const r = e.currentTarget.getBoundingClientRect()
          const place = placeMenu(r, MENU_W, 420)
          setAt({ ...place, left: Math.max(8, r.right - MENU_W), width: MENU_W })
        }}
      >
        Example project
      </button>
      {at &&
        createPortal(
          <>
            <div style={styles.scrim} onClick={() => setAt(null)} />
            <div
              className="oe-menu-in oe-row-menu"
              role="menu"
              style={{ ...styles.rowMenu, background: p.panel, borderColor: p.border, ...at }}
            >
              {EXAMPLES.map((ex) => (
                <button
                  key={ex.id}
                  role="menuitem"
                  style={{ ...styles.menuAction, color: p.text }}
                  title={ex.source}
                  onClick={() => {
                    setAt(null)
                    void openExample(ex)
                  }}
                >
                  <div style={{ ...line, fontWeight: 600 }}>{ex.title}</div>
                  {/* the reference never cut: only the description gives way */}
                  <div style={{ ...desc, color: p.textMuted }}>
                    <span style={line}>{ex.blurb}</span>
                    <span style={ref}>· {ex.ref}</span>
                  </div>
                </button>
              ))}
            </div>
          </>,
          document.body
        )}
    </>
  )
}

const desc: CSSProperties = { display: 'flex', marginTop: 2, fontSize: 12 }
const ref: CSSProperties = { flex: 'none', marginLeft: 6, fontSize: 11, alignSelf: 'center' }
const line: CSSProperties = {
  minWidth: 0,
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis'
}
