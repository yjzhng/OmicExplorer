/**
 * Form mode's single view: the analysis as a workflow column plus whatever the selected step needs
 * (Settings → Appearance → Layout).
 *
 * There is no Workflow/Results split here. A step and its output are the same thing seen from two
 * sides, and splitting them meant holding the pipeline in your head while looking at a plot. The
 * left column is the workflow — one tile per step, in the user's own order, carrying the step's
 * name, state and Run. The right side is whatever that step is for: its settings, or, for a plot,
 * its siblings and the chart itself.
 *
 * It is a PROJECTION of the same graph, not a second model: tiles read the node list, the settings
 * body is the very `NodeConfigPanel` the canvas shows, plots render through the dashboard's
 * `PanelTile`, and edits go through the same store actions. A tile kind added later appears here
 * with nothing to change.
 *
 * The pipeline is a DAG, not a script, so a step states its inputs explicitly at the top of its
 * settings rather than implying "the one above": a Merge pools several, a Contrast pairs two.
 * Order is the USER's — newest at the bottom, rearranged by dragging a tile — constrained only by
 * the rule that a step never precedes its own input (see graph/canvas/sequence).
 */
import {
  type DragEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  useMemo,
  useRef,
  useState
} from 'react'
import { ReactFlowProvider } from '@xyflow/react'
import { frameTiles, topFullFrames } from '../graph/canvas/frames'
import { dropOrder, type DropSlot, type FormItem, formTree } from '../graph/canvas/frameOrder'
import { useGraph } from '../graph/store'
import { isStep, type StepNode } from '../graph/types'
import { UI } from '../ui/app/theme'
import { clampWidth, NAV_WIDTH, useAppSettings } from '../ui/app/useAppSettings'
import { resolveSelection, wiredTo } from './outline'
import { Splitter } from './Splitter'
import { GroupBlock, StepTile } from './FormTiles'
import { styles, UNREACHABLE_OPACITY } from './formStyles'
import { AddStepRow } from './AddStepRow'
import { StepPanel } from './StepPanel'

/** The drag payload's MIME type. Checked on every drop target so an unrelated drag (a file, a text
 *  selection) can't be mistaken for a tile being moved. */
const DRAG_TYPE = 'application/x-omicexplorer-step'

export function FormWorkflow(): ReactNode {
  // There is no canvas here, but the config panels are shared with it and their `Select` reads the
  // React Flow transform (to close its overlay on pan/zoom). `useStore` THROWS without a provider,
  // so every panel would crash. The provider is context only — it renders nothing — and away from
  // a canvas the transform simply stays at its identity default.
  return (
    <ReactFlowProvider>
      <FormWorkflowBody />
    </ReactFlowProvider>
  )
}

function FormWorkflowBody(): ReactNode {
  const nodes = useGraph((s) => s.nodes)
  const edges = useGraph((s) => s.edges)
  const frames = useGraph((s) => s.frames)
  // The user's own order: the node list is creation order, so a new step lands at the bottom, and
  // a drag rewrites it. Groups sit together in it (see frameOrder) and show as blocks.
  const order = useMemo(() => nodes.filter(isStep).map((n) => n.id), [nodes])
  const tree = useMemo(() => formTree(order, frames), [order, frames])
  const byId = useMemo(
    () => new Map(nodes.filter(isStep).map((n) => [n.id, n as StepNode])),
    [nodes]
  )
  const moveItem = useGraph((s) => s.moveItem)
  // Selection drives the column and the right side, and it is the SAME selection the canvas uses,
  // so switching layout keeps you on the step you were working on.
  const selectedId = useGraph((s) => s.selectedId)
  const selectNode = useGraph((s) => s.selectNode)
  const selectTiles = useGraph((s) => s.selectTiles)
  const navWidth = useAppSettings((s) => s.navWidth)
  const updateSettings = useAppSettings((s) => s.update)
  // What's being dragged — a step or a whole group — and the slot it's over.
  const [dragging, setDragging] = useState<string | null>(null)
  const [dropAt, setDropAt] = useState<string | null>(null)

  const active = resolveSelection(selectedId, order)
  const activeNode = active ? byId.get(active) : undefined
  // What the active step is wired to, and which way round — chipped on the tiles.
  const related = useMemo(() => wiredTo(active, edges), [active, edges])

  // Several steps can be selected (⌘/Ctrl-click, Shift-click) to group them; a group is selected
  // when all its steps are — the canvas's rule.
  const picked = useMemo(() => order.filter((id) => byId.get(id)?.selected), [order, byId])
  const pickedGroups = topFullFrames(frames, (id) => picked.includes(id))
  const inPickedGroup = new Set(pickedGroups.flatMap((id) => frameTiles(frames, id)))
  const pickCount = pickedGroups.length + picked.filter((id) => !inPickedGroup.has(id)).length
  const anchor = useRef<string | null>(null)
  const onPick = (id: string, e: ReactMouseEvent): void => {
    if (e.shiftKey && anchor.current && order.includes(anchor.current)) {
      const [a, b] = [order.indexOf(anchor.current), order.indexOf(id)].sort((x, y) => x - y)
      selectTiles(order.slice(a, b + 1))
    } else if (e.metaKey || e.ctrlKey) {
      anchor.current = id
      selectTiles(picked.includes(id) ? picked.filter((p) => p !== id) : [...picked, id])
    } else {
      anchor.current = id
      selectTiles([id])
      selectNode(id)
    }
  }
  const frameNodes = useGraph((s) => s.frameNodes)
  const unframeNodes = useGraph((s) => s.unframeNodes)

  // A drop slot: before a step, at the end of a group, or at the end of the list.
  const slotOf = (key: string): DropSlot =>
    key.startsWith('before:') ? { before: key.slice(7) } : { end: key.slice(4) || null }
  const fits = (key: string): boolean =>
    !!dragging && !!dropOrder(order, edges, frames, dragging, slotOf(key))
  const dragProps = (key: string) => ({
    onDragOver: (ev: DragEvent) => {
      // Only our own drag is a drop candidate; without preventDefault the browser refuses it.
      if (!dragging || !ev.dataTransfer.types.includes(DRAG_TYPE)) return
      ev.preventDefault()
      ev.stopPropagation()
      // Mark only the slots it may take: among its own siblings, and never above its own input.
      setDropAt(fits(key) ? key : null)
    },
    onDrop: (ev: DragEvent) => {
      if (!dragging || !ev.dataTransfer.types.includes(DRAG_TYPE)) return
      ev.preventDefault()
      ev.stopPropagation()
      moveItem(dragging, slotOf(key))
      setDragging(null)
      setDropAt(null)
    }
  })
  const startDrag = (id: string, ev: DragEvent): void => {
    ev.dataTransfer.setData(DRAG_TYPE, id)
    ev.dataTransfer.effectAllowed = 'move'
    setDragging(id)
  }
  const endDrag = (): void => {
    setDragging(null)
    setDropAt(null)
  }
  const isDragged = (id: string): boolean =>
    !!dragging && (dragging === id || frameTiles(frames, dragging).includes(id))

  const render = (items: FormItem[]): ReactNode[] =>
    items.map((it, i) => {
      if (it.kind === 'step') {
        const node = byId.get(it.id)
        if (!node) return null
        const key = `before:${it.id}`
        return (
          <StepTile
            key={it.id}
            node={node}
            selected={active === it.id || (picked.includes(it.id) && !inPickedGroup.has(it.id))}
            relation={related.get(it.id)}
            onSelect={(e) => onPick(it.id, e)}
            // a dragged group dims as a whole (GroupBlock), not step by step
            dragging={dragging === it.id}
            dropTarget={dropAt === key}
            unreachable={!!dragging && !isDragged(it.id) && !fits(key)}
            onDragStart={(ev) => startDrag(it.id, ev)}
            onDragEnd={endDrag}
            drop={dragProps(key)}
          />
        )
      }
      const f = frames.find((x) => x.id === it.frameId)
      if (!f) return null
      return (
        <GroupBlock
          key={`${it.frameId}:${i}`}
          frame={f}
          continued={it.continued}
          count={frameTiles(frames, f.id).length}
          selected={pickedGroups.includes(f.id)}
          dragging={dragging === f.id}
          onSelect={(e) => {
            selectTiles(frameTiles(frames, f.id), e.metaKey || e.ctrlKey)
            anchor.current = null
          }}
          onDragStart={(ev) => startDrag(f.id, ev)}
          onDragEnd={endDrag}
          tail={
            <div
              {...dragProps(`end:${f.id}`)}
              style={{
                ...styles.groupTail,
                borderTopColor: dropAt === `end:${f.id}` ? UI.accent : 'transparent'
              }}
            />
          }
        >
          {render(it.items)}
        </GroupBlock>
      )
    })

  return (
    <div style={styles.root}>
      <div style={{ ...styles.column, width: navWidth }}>
        <div style={styles.heading}>Analysis workflow</div>
        <div className="oe-scroll" style={styles.tiles}>
          {order.length === 0 && <div style={styles.empty}>Nothing here yet — add a step.</div>}
          {render(tree)}
          {/* Dropping below the last tile moves a step to the end — otherwise the bottom slot
              would be the one position a drag can't reach. The add tile IS that target rather than
              a strip above it, which would cost its own height plus a gap either side. */}
          <div
            {...dragProps('end:')}
            style={{
              ...styles.tailDrop,
              opacity: dragging && !fits('end:') ? UNREACHABLE_OPACITY : 1,
              borderTopColor: dropAt === 'end:' ? UI.accent : 'transparent'
            }}
          >
            <AddStepRow />
          </div>
        </div>
        {/* Several steps (or a group) selected: group them, or ungroup — as on the canvas. */}
        {(picked.length > 1 || pickedGroups.length > 0) && (
          <div style={styles.pickBar}>
            <span style={styles.pickCount}>{pickCount} selected</span>
            <button
              style={styles.btn}
              title="Put the selected steps in a group"
              onClick={() => frameNodes(picked)}
            >
              Group
            </button>
            <button
              style={{
                ...styles.btn,
                opacity: frames.some((f) => f.members.some((m) => picked.includes(m))) ? 1 : 0.4
              }}
              disabled={!frames.some((f) => f.members.some((m) => picked.includes(m)))}
              title="Remove the group around the selection (the steps stay)"
              onClick={() => unframeNodes(picked)}
            >
              Ungroup
            </button>
          </div>
        )}
      </div>
      <Splitter
        ariaLabel="Resize the workflow column"
        onDelta={(dx) => updateSettings({ navWidth: clampWidth(navWidth + dx, NAV_WIDTH) })}
      />
      {activeNode ? (
        <StepPanel node={activeNode} />
      ) : (
        <div style={styles.empty}>Select a step.</div>
      )}
    </div>
  )
}
