/** The settings panel's title: the tile's name, renamed in place as on the tile. */
import { type ReactNode, useState } from 'react'
import { styles } from '../../nodes/kit/settings/styles'
import { safeTileName } from '../registry'
import { useGraph } from '../store'
import { nameChip, nameInput, tileNameText } from '../canvas/tileNameStyles'

/** The panel's title: the tile's name, exactly as the tile shows it and renames it (see
 *  tileNameStyles) — dashed outline in the accent under the pointer, click to edit, Enter or blur
 *  commits, Escape cancels, an emptied name falls back to the type. */
export function HeadName({
  id,
  name,
  fallback,
  accent
}: {
  id: string
  name?: string
  fallback: string
  accent: string
}): ReactNode {
  const renameNode = useGraph((s) => s.renameNode)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [hovered, setHovered] = useState(false)
  const commit = (): void => {
    renameNode(id, safeTileName(draft))
    setEditing(false)
  }
  return (
    // Its own line, as the tile's title column is.
    <div style={styles.headName}>
      {editing ? (
        <input
          autoFocus
          value={draft}
          placeholder={fallback}
          onChange={(e) => setDraft(safeTileName(e.target.value))}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit()
            else if (e.key === 'Escape') setEditing(false)
          }}
          aria-label="Step name"
          style={nameInput}
        />
      ) : (
        <span
          title="Click to rename"
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          onClick={() => {
            setDraft(name ?? '')
            setEditing(true)
            // The span unmounts into the input without a mouseleave, so clear it here.
            setHovered(false)
          }}
          style={{
            ...tileNameText,
            ...nameChip,
            border: `1px dashed ${hovered ? accent : 'transparent'}`
          }}
        >
          {name ?? fallback}
        </span>
      )}
    </div>
  )
}
