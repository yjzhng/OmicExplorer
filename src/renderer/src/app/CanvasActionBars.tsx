/**
 * The bars that take the bottom-centre of the canvas: the selection's actions (Run, Group, Tidy,
 * Copy, Delete …), and, while a group's tiles are edited, what's marked with Cancel / Done.
 */
import { Panel } from '@xyflow/react'
import { useFrameEdit } from '../graph/canvas/frameEdit'
import { ACT_DONE } from './canvasModel'
import { styles } from './styles'

/** Action bar for the current marquee selection (Group/Ungroup/Duplicate/Delete). */
export function SelectionActions({
  count,
  canGroup,
  canUngroup,
  onGroup,
  onUngroup,
  onTidy,
  onCascade,
  canExpand,
  canCollapse,
  onExpand,
  onCollapse,
  onDuplicate,
  onCopy,
  onDelete,
  running,
  onRun,
  onStop,
  done
}: {
  count: number
  /** any selected tile running: Run turns to Stop */
  running: boolean
  onRun: () => void
  onStop: () => void
  canGroup: boolean
  canUngroup: boolean
  onGroup: () => void
  onUngroup: () => void
  onTidy: () => void
  canExpand: boolean
  canCollapse: boolean
  onExpand: () => void
  onCollapse: () => void
  onCascade: () => void
  onDuplicate: () => void
  onCopy: () => void
  onDelete: () => void
  /** the action just done: its button shows the tick (held by the canvas, so a selection that
   *  changes with it — Duplicate's — keeps it) */
  done: string | null
}) {
  const btn = (label: string, enabled: boolean, fn: () => void, title: string, danger = false) => {
    const ticked = done === label
    return (
      <button
        disabled={!enabled && !ticked}
        title={title}
        onClick={fn}
        style={{
          ...styles.actBtn,
          ...(danger ? styles.actBtnDanger : {}),
          ...(ticked ? styles.actBtnDone : {}),
          opacity: enabled || ticked ? 1 : 0.4,
          cursor: enabled ? 'pointer' : 'not-allowed'
        }}
      >
        {ticked ? `✓ ${ACT_DONE[label] ?? label}` : label}
      </button>
    )
  }
  return (
    <Panel position="bottom-center">
      <div style={styles.actBar}>
        <span style={styles.actCount}>{count} selected</span>
        {running
          ? btn('Stop', true, onStop, 'Stop running the selection')
          : btn(
              'Run',
              true,
              onRun,
              'Run the selection — and any step above it that it needs and hasn’t run'
            )}
        {btn(
          'Group',
          canGroup,
          onGroup,
          'Frame the selected tiles: a labelled area that moves them together'
        )}
        {btn(
          'Ungroup',
          canUngroup,
          onUngroup,
          'Remove the frame around the selection (the tiles stay)'
        )}
        {btn(
          'Tidy',
          count > 1,
          onTidy,
          'Lay the selection out left to right along its connections'
        )}
        {btn('Cascade', count > 1, onCascade, 'Auto-arrange the selection in a cascade')}
        {btn('Expand', canExpand, onExpand, 'Show the plots in the selected plot groups')}
        {btn(
          'Collapse',
          canCollapse,
          onCollapse,
          'Fold away the plots in the selected plot groups'
        )}
        {btn('Duplicate', true, onDuplicate, 'Duplicate the selection')}
        {btn(
          'Copy',
          true,
          onCopy,
          'Copy the selection (⌘C) — paste it with ⌘V into any workflow, window or project'
        )}
        {btn('Delete', true, onDelete, 'Delete the selection', true)}
      </div>
    </Panel>
  )
}
/** In the selection bar's place while a group's tiles are edited (its frame's pencil): what to
 *  click, how many went in or out, and Cancel / Done (Done = the frame's ✓). */
export function EditGroupBar({
  label,
  adding,
  removing
}: {
  label: string
  adding: number
  removing: number
}) {
  const marked = [adding && `${adding} added`, removing && `${removing} taken out`].filter(Boolean)
  return (
    <Panel position="bottom-center">
      <div style={styles.actBar}>
        <span style={styles.actCount}>
          Editing {label}: click tiles or groups to select or deselect them
          {marked.length ? ` · ${marked.join(', ')}` : ''}
        </span>
        <button
          title="Leave the group as it was (Esc)"
          onClick={() => useFrameEdit.getState().cancel()}
          style={{ ...styles.actBtn, cursor: 'pointer' }}
        >
          Cancel
        </button>
        <button
          title="Apply the changes to the group"
          onClick={() => useFrameEdit.getState().finish()}
          style={{ ...styles.actBtn, cursor: 'pointer' }}
        >
          Done
        </button>
      </div>
    </Panel>
  )
}
