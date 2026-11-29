/**
 * The canvas's right-click menu: Paste at the pointer, naming what the clipboard holds — greyed
 * while the clipboard is read, and when it holds no copy of tiles. A scrim behind it closes it.
 */
import type { TileClip } from '../graph/canvas/tileClipboard'
import type { PaneMenuState } from './canvasClipboard'
import { countText, MOD } from './canvasModel'
import { styles } from './styles'

export function CanvasPaneMenu({
  menu,
  onClose,
  onPaste
}: {
  menu: PaneMenuState
  onClose: () => void
  /** paste the clipboard's tiles at the flow point the menu opened on */
  onPaste: (text: string, clip: TileClip, point: { x: number; y: number }) => void
}) {
  return (
    <>
      <div
        style={styles.scrim}
        onClick={onClose}
        onContextMenu={(e) => {
          e.preventDefault()
          onClose()
        }}
      />
      <div
        role="menu"
        style={{
          ...styles.paneMenu,
          left: Math.min(menu.x, window.innerWidth - 200),
          top: Math.min(menu.y, window.innerHeight - 60)
        }}
      >
        <button
          role="menuitem"
          disabled={!menu.clip}
          title={
            menu.clip === undefined
              ? 'Reading the clipboard…'
              : menu.clip
                ? 'Paste the copied tiles here'
                : 'Nothing to paste: select tiles and Copy them first'
          }
          style={{
            ...styles.menuAction,
            display: 'flex',
            justifyContent: 'space-between',
            ...(menu.clip ? null : { opacity: 0.45, cursor: 'not-allowed' })
          }}
          onClick={() => {
            const c = menu.clip
            onClose()
            if (c) onPaste(c.text, c.clip, menu.at)
          }}
        >
          Paste
          <span style={styles.menuKey}>
            {menu.clip
              ? countText(menu.clip.clip.nodes.length, menu.clip.clip.frames.length)
              : `${MOD}V`}
          </span>
        </button>
      </div>
    </>
  )
}
