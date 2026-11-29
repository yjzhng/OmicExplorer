/**
 * The workflow column's tiles: a step (accent, name with inline rename, state, Run) and a group
 * block (fold, rename, drag handle) holding its steps, each with its drag grip.
 */
import {
  type DragEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  useMemo,
  useState
} from 'react'
import {
  accentOf,
  CATEGORIES,
  categoryOf,
  nothingToRerun,
  plotLabel,
  runsIn,
  safeTileName,
  stepTitle
} from '../graph/registry'
import { pendingInputs } from '../graph/run/runGate'
import { useGraph } from '../graph/store'
import type { CanvasFrame, StepNode } from '../graph/types'
import type { LoadConfig } from '../graph/config/load'
import { LoadRunControl, RunControl, StatusDot, useStepStatus } from '../graph/canvas/StatusDot'
import { Chevron } from '../ui/controls/Chevron'
import { UI } from '../ui/app/theme'
import { styles, UNREACHABLE_OPACITY } from './formStyles'

/** A group in the column: a shaded block with a header — fold arrow, name (click to rename), drag
 *  handle — over its steps. Clicking the header selects the group. A piece of a group the wiring
 *  splits (see frameOrder) is marked "continued". */
export function GroupBlock({
  frame,
  continued,
  count,
  selected,
  dragging,
  onSelect,
  onDragStart,
  onDragEnd,
  tail,
  children
}: {
  frame: CanvasFrame
  continued: boolean
  count: number
  selected: boolean
  dragging: boolean
  onSelect: (e: ReactMouseEvent) => void
  onDragStart: (ev: DragEvent) => void
  onDragEnd: () => void
  /** the drop slot at the end of the group */
  tail: ReactNode
  children: ReactNode
}): ReactNode {
  const renameFrame = useGraph((s) => s.renameFrame)
  const setFrameFolded = useGraph((s) => s.setFrameFolded)
  const [draft, setDraft] = useState<string | null>(null)
  const [nameHovered, setNameHovered] = useState(false)
  const commit = (): void => {
    if (draft != null) renameFrame(frame.id, draft)
    setDraft(null)
  }
  const folded = !!frame.folded
  return (
    <div
      style={{
        ...styles.group,
        border: `1px solid ${selected ? UI.accent : 'transparent'}`,
        opacity: dragging ? 0.45 : 1
      }}
    >
      <div style={styles.groupHead} onClick={onSelect}>
        <button
          aria-label={folded ? 'Show the steps' : 'Fold the steps away'}
          title={folded ? 'Show the steps' : 'Fold the steps away'}
          onClick={(e) => {
            e.stopPropagation()
            setFrameFolded(frame.id, !folded)
          }}
          style={styles.fold}
        >
          <Chevron deg={folded ? 0 : 90} />
        </button>
        {draft != null ? (
          <input
            autoFocus
            value={draft}
            onChange={(e) => setDraft(safeTileName(e.target.value))}
            onFocus={(e) => e.currentTarget.select()}
            onBlur={commit}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commit()
              else if (e.key === 'Escape') setDraft(null)
            }}
            style={styles.nameInput}
            aria-label="Group name"
          />
        ) : (
          <span
            title="Click to rename"
            // Outlined under the pointer, like a step's name, so it reads as editable. The whole
            // shorthand, not a borderColor longhand over it, which React can leave stuck.
            style={{
              ...styles.groupName,
              border: `1px solid ${nameHovered ? UI.border : 'transparent'}`
            }}
            onMouseEnter={() => setNameHovered(true)}
            onMouseLeave={() => setNameHovered(false)}
            onClick={(e) => {
              e.stopPropagation()
              setDraft(frame.label)
              // The span unmounts into the input without a mouseleave, so clear it here.
              setNameHovered(false)
            }}
          >
            {frame.label}
          </span>
        )}
        {continued && <span style={styles.groupNote}>(continued)</span>}
        {folded && <span style={styles.groupNote}>{count} steps</span>}
        <span style={{ flex: 1 }} />
        <span
          draggable
          onDragStart={onDragStart}
          onDragEnd={onDragEnd}
          onClick={(e) => e.stopPropagation()}
          title="Drag to move the group"
          aria-label="Drag to move the group"
          className="oe-grip"
          style={styles.handle}
        >
          <GripIcon />
        </span>
      </div>
      {!folded && children}
      {!folded && tail}
    </div>
  )
}

/** One step in the workflow column: its category accent, name, state and Run. Everything the old
 *  section header carried, minus the body — settings live on the right now. */
export function StepTile({
  node,
  selected,
  relation,
  onSelect,
  dragging,
  dropTarget,
  unreachable,
  onDragStart,
  onDragEnd,
  drop
}: {
  node: StepNode
  selected: boolean
  relation?: 'input' | 'output'
  onSelect: (e: ReactMouseEvent) => void
  dragging: boolean
  dropTarget: boolean
  /** A drag is on, and this step's slot is one it can't take. */
  unreachable: boolean
  onDragStart: (ev: DragEvent) => void
  onDragEnd: () => void
  /** the drop handlers for the slot just above this step */
  drop: { onDragOver: (ev: DragEvent) => void; onDrop: (ev: DragEvent) => void }
}): ReactNode {
  const id = node.id
  const kind = node.data.kind
  const status = node.data.status
  const runNode = useGraph((s) => s.runNode)
  const cancelNode = useGraph((s) => s.cancelNode)
  const renameNode = useGraph((s) => s.renameNode)
  const nodes = useGraph((s) => s.nodes)
  const edges = useGraph((s) => s.edges)
  // its own Run (a Subset off Load data has none — runsIn)
  const runs = runsIn({ nodes, edges }, node.id)
  const accent = accentOf(categoryOf(kind))
  const pending = useMemo(() => pendingInputs(id, nodes, edges), [id, nodes, edges])
  const blocked = pending.length > 0

  const [hovered, setHovered] = useState(false)
  const [nameHovered, setNameHovered] = useState(false)
  // Inline rename, same contract as the canvas tile: click the name to edit, Enter or blur
  // commits, Escape cancels, and the field filters to file-name-safe characters as you type.
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const commit = (): void => {
    renameNode(id, safeTileName(draft))
    setEditing(false)
  }

  return (
    <div
      onClick={onSelect}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      {...drop}
      style={{
        ...styles.tile,
        borderLeft: `3px solid ${accent}`,
        opacity: dragging ? 0.45 : unreachable ? UNREACHABLE_OPACITY : 1,
        // The drop indicator is a bar in the gap above, now that the top edge is the outline.
        boxShadow: dropTarget ? `0 -3px 0 0 ${UI.accent}` : 'none',
        // Resting, under the pointer, then the one the right side is showing — hover stays below
        // selected so the pointer never looks like it has chosen. Resting is the page colour, not
        // see-through, so a step in a group isn't greyed by the group's shade behind it.
        background: selected ? UI.panelAlt : hovered ? UI.panel : UI.bg
      }}
    >
      {/* Only the handle is draggable, so selecting the name doesn't start a drag. Its own column,
          centred on the whole tile. */}
      <span
        draggable
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        title="Drag to reorder"
        aria-label="Drag to reorder"
        className="oe-grip"
        style={styles.handle}
      >
        <GripIcon />
      </span>
      <div style={styles.tileBody}>
        <span style={styles.tileKind}>{CATEGORIES[categoryOf(kind)].label}</span>
        <div style={styles.tileTop}>
          {editing ? (
            <input
              autoFocus
              value={draft}
              placeholder={plotLabel(kind, node.data.config)}
              onChange={(e) => setDraft(safeTileName(e.target.value))}
              onBlur={commit}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commit()
                else if (e.key === 'Escape') setEditing(false)
              }}
              style={styles.nameInput}
              aria-label="Step name"
            />
          ) : (
            <span
              // Outlined under the pointer, so the name reads as editable before it's clicked.
              // The whole shorthand, not a borderColor longhand over it, which React can leave stuck.
              style={{
                ...styles.tileName,
                border: `1px solid ${nameHovered ? UI.border : 'transparent'}`
              }}
              onMouseEnter={() => setNameHovered(true)}
              onMouseLeave={() => setNameHovered(false)}
              title="Click to rename"
              onClick={(e) => {
                e.stopPropagation()
                setDraft(node.data.name ?? '')
                setEditing(true)
                // The span unmounts into the input without a mouseleave, so clear it here.
                setNameHovered(false)
              }}
            >
              {stepTitle(node)}
            </span>
          )}
          {relation && !selected && <span style={styles.chip}>{relation}</span>}
        </div>
        {node.data.error && <div style={styles.error}>{node.data.error}</div>}
        {!node.data.error && node.data.note && <div style={styles.note}>{node.data.note}</div>}
      </div>
      {/* Run pill and status on the right, centred like the grip. The canvas tile's run pill,
          shown the same way: on hover, or while selected. Blocked with the reason until the inputs
          it reads have results — pressing it early only reproduces the error it was always going
          to give. */}
      <div style={styles.tileSide}>
        {kind === 'load' && (hovered || selected) && (
          <LoadRunControl id={id} config={node.data.config as LoadConfig} accent={accent} />
        )}
        {runs && (hovered || selected) && !nothingToRerun(node.data) && (
          <RunControl
            status={status}
            accent={accent}
            onRun={() => void runNode(id)}
            onStop={() => cancelNode(id)}
            gate={blocked ? `Run ${pending.map((p) => stepTitle(p)).join(' and ')} first` : null}
          />
        )}
        <StepStatusDot node={node} />
      </div>
    </div>
  )
}

/** The canvas tile's status dot, so a step reads the same in both layouts. */
function StepStatusDot({ node }: { node: StepNode }): ReactNode {
  return <StatusDot {...useStepStatus(node.id, node.data)} />
}

/** The drag grip: two columns of three dots — the usual "drag me" mark. */
function GripIcon(): ReactNode {
  return (
    <svg width="7" height="11" viewBox="0 0 7 11" aria-hidden>
      {[1.5, 5.5, 9.5].flatMap((y) =>
        [1.5, 5.5].map((x) => (
          <circle key={`${x},${y}`} cx={x} cy={y} r="1.1" fill="currentColor" />
        ))
      )}
    </svg>
  )
}
