import {
  applyNodeChanges,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  type Node,
  type NodeChange,
  ReactFlow,
  SelectionMode,
  useReactFlow
} from '@xyflow/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useFrameEdit } from '../graph/canvas/frameEdit'
import type { FrameData } from '../graph/canvas/FrameNode'
import {
  editMembers,
  frameLayers,
  frameTiles,
  outermostFrame,
  topFullFrames
} from '../graph/canvas/frames'
import { edgeTypes } from '../graph/canvas/GraphEdge'
import { nodeTypes } from '../graph/canvas/GraphNode'
import { accentOf, categoryOf } from '../graph/registry'
import { SELECTED_Z } from '../graph/state/canvasHelpers'
import { useGraph } from '../graph/store'
import {
  type GraphNode,
  isStep,
  type NodeData,
  type PlotGroupConfig,
  type StepNode
} from '../graph/types'
import { DOT_GRID, NOTICE_MS, PALETTES, UI } from '../ui/app/theme'
import { useUiTheme } from '../ui/app/useUiTheme'
import { buildFrameNodes } from './canvasFrameNodes'
import { useTileClipboard } from './canvasClipboard'
import {
  useConnectToEmpty,
  useFolderHintLeft,
  useMiniMapFade,
  usePlacement,
  useTutorialCanvasNav
} from './canvasHooks'
import { CONNECTION_LINE, lastViewports, viewportKey } from './canvasModel'
import { ResultsLink } from './NavBar'
import { styles } from './styles'
import { NewStep, PanControls, PlacementGhost } from './CanvasControls'
import { EditGroupBar, SelectionActions } from './CanvasActionBars'
import { CanvasPaneMenu } from './CanvasPaneMenu'

export function Canvas() {
  const mode = useUiTheme((s) => s.mode)
  const storeNodes = useGraph((s) => s.nodes)
  const storeOnNodesChange = useGraph((s) => s.onNodesChange)
  // Transient drag positions live in LOCAL state and are pushed to the global store only on
  // drag-STOP. Writing every drag frame to the store would notify every subscriber (RunButton,
  // each node's selectors, …) and re-evaluate them; with large result arrays sharing the heap,
  // that per-frame allocation churn surfaces as GC jank and the drag stutters. Keeping it local
  // confines per-frame work to React Flow + this component.
  const draggingRef = useRef(false)
  const [nodes, setNodes] = useState(storeNodes)
  // Keep a ref to the latest local nodes so drag-STOP can read the final layout without a stale
  // closure (updated in an effect, never during render).
  const nodesRef = useRef(nodes)
  useEffect(() => {
    nodesRef.current = nodes
  }, [nodes])
  const { screenToFlowPosition, getViewport, setViewport } = useReactFlow()
  // The tutorial moves the view while its dimming covers the canvas (ui/tutorial/canvasNav).
  useTutorialCanvasNav(getViewport, setViewport)
  // Frames React Flow's drag-select is touching, while one is under way (null otherwise). Frames
  // aren't selected themselves (see onNodesChange) — at the drag's end each stands for its tiles.
  const marqueeFrames = useRef<Set<string> | null>(null)
  // The same, as state, so the groups being touched light up live during the drag.
  const [touchedFrames, setTouchedFrames] = useState<string[] | null>(null)
  // Canvas frames (Group): each drawn as a node behind its tiles, sized to their box. Derived from
  // the LOCAL tile positions, so a frame follows its tiles live during a drag.
  const storeFrames = useGraph((s) => s.frames)
  // A group being edited (its frame's pencil) is drawn with its marked tiles already added / taken
  // out, so its box shows what ✓ will make of it — unless that would leave it empty (and its ✓ gone).
  const frameEdit = useFrameEdit((s) => s.edit)
  const frames = useMemo(() => {
    if (!frameEdit) return storeFrames
    const next = editMembers(storeFrames, frameEdit.id, frameEdit.add, frameEdit.remove)
    return next.some((f) => f.id === frameEdit.id) ? next : storeFrames
  }, [storeFrames, frameEdit])
  // the groups' stacking: a later group (a duplicate) over an earlier one, frame then tiles
  const layers = useMemo(() => frameLayers(frames), [frames])
  const unframeNodes = useGraph((s) => s.unframeNodes)
  const selectTiles = useGraph((s) => s.selectTiles)
  // Canvas frames (Group) as nodes, each wrapping its members' boxes (canvasFrameNodes).
  const frameNodes = useMemo(
    (): Node<FrameData>[] =>
      buildFrameNodes(nodes, frames, touchedFrames, frameEdit, layers.frameZ),
    [frames, nodes, touchedFrames, frameEdit, layers]
  )
  // Editing stops when its group goes (undo, another workflow), and on Esc, dropping the marks.
  useEffect(() => {
    if (frameEdit && !storeFrames.some((f) => f.id === frameEdit.id))
      useFrameEdit.getState().cancel()
  }, [frameEdit, storeFrames])
  useEffect(() => {
    if (!frameEdit) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') useFrameEdit.getState().cancel()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [frameEdit])
  // A grouped tile in its group's layer (the open tile's float stays above everything)
  const shown = useMemo(
    () => [
      ...(frameNodes as unknown as GraphNode[]),
      ...nodes.map((n) => {
        const base = layers.tileZ.get(n.id)
        if (base == null || n.zIndex === SELECTED_Z) return n
        return { ...n, zIndex: base + (n.zIndex ?? 0) }
      })
    ],
    [frameNodes, nodes, layers]
  )
  // Mirror the store into local state whenever we're NOT mid-drag, so external changes (adds,
  // deletes, undo/redo, project load, selection) still show. During a drag the store isn't
  // touched, so this effect stays quiet.
  useEffect(() => {
    if (!draggingRef.current) setNodes(storeNodes)
  }, [storeNodes])
  const applyTileChanges = useCallback(
    (changes: NodeChange<GraphNode>[]) => {
      if (draggingRef.current) setNodes((cur) => applyNodeChanges(changes, cur))
      else storeOnNodesChange(changes)
    },
    [storeOnNodesChange]
  )
  // A frame is derived, not stored: its moves become its members' moves (by the same offset). Its
  // own selection changes are dropped — its tiles hold the selection — except that frames touched
  // by a drag-select are noted, for its end.
  const onNodesChange = useCallback(
    (changes: NodeChange<GraphNode>[]) => {
      const frameIds = new Set(frameNodes.map((f) => f.id))
      const tileChanges: NodeChange<GraphNode>[] = []
      const movedTiles = new Set(
        changes
          .filter((c) => c.type === 'position' && !frameIds.has(c.id))
          .map((c) => (c as { id: string }).id)
      )
      for (const c of changes) {
        if (!('id' in c) || !frameIds.has(c.id)) {
          tileChanges.push(c)
          continue
        }
        if (c.type === 'position' && c.position) {
          const fn = frameNodes.find((f) => f.id === c.id)!
          const dx = c.position.x - fn.position.x
          const dy = c.position.y - fn.position.y
          // Every tile inside, through nested frames.
          for (const m of frameTiles(frames, c.id)) {
            // A member dragged in the same gesture (selected with its frame) moves itself,
            // and one already moved by another frame in this batch (nested frames both
            // selected) isn't moved twice.
            if (movedTiles.has(m)) continue
            movedTiles.add(m)
            const n = nodesRef.current.find((x) => x.id === m)
            if (n)
              tileChanges.push({
                type: 'position',
                id: m,
                position: { x: n.position.x + dx, y: n.position.y + dy },
                dragging: c.dragging
              })
          }
        } else if (c.type === 'select' && marqueeFrames.current) {
          if (c.selected) marqueeFrames.current.add(c.id)
          else marqueeFrames.current.delete(c.id)
          setTouchedFrames([...marqueeFrames.current])
        }
      }
      if (tileChanges.length) applyTileChanges(tileChanges)
    },
    [frameNodes, frames, applyTileChanges]
  )
  // Drag-select picks what it touches (React Flow's Partial mode). At its end, a tile in a group —
  // or a group touched — stands for the outermost group holding it, which is selected whole.
  const onMarqueeStart = useCallback((): void => {
    marqueeFrames.current = new Set()
    setTouchedFrames([])
  }, [])
  const onMarqueeEnd = useCallback((): void => {
    const touched = [...(marqueeFrames.current ?? [])]
    marqueeFrames.current = null
    setTouchedFrames(null)
    const tiles = useGraph
      .getState()
      .nodes.filter((n) => isStep(n) && n.selected)
      .map((n) => n.id)
    const picked = new Set(tiles)
    for (const id of [...tiles, ...touched]) {
      const top = outermostFrame(frames, id) ?? (frames.some((f) => f.id === id) ? id : null)
      if (top) for (const t of frameTiles(frames, top)) picked.add(t)
    }
    selectTiles([...picked])
  }, [frames, selectTiles])
  const edges = useGraph((s) => s.edges)
  // A link in the layer of the higher of its two tiles: over its group's frame, under its tiles
  const shownEdges = useMemo(() => {
    if (!layers.tileZ.size) return edges
    const z = (id: string): number => layers.tileZ.get(id) ?? 0
    return edges.map((e) => {
      const at = Math.max(z(e.source), z(e.target))
      return at === 0 && e.zIndex == null ? e : { ...e, zIndex: at }
    })
  }, [edges, layers])
  const onEdgesChange = useGraph((s) => s.onEdgesChange)
  const onConnect = useGraph((s) => s.onConnect)
  const onReconnect = useGraph((s) => s.onReconnect)
  const onEdgesDelete = useGraph((s) => s.onEdgesDelete)
  const isValidConnection = useGraph((s) => s.isValidConnection)
  const selectNode = useGraph((s) => s.selectNode)
  const addNode = useGraph((s) => s.addNode)
  const addPlaceholder = useGraph((s) => s.addPlaceholder)
  const cancelPlaceholder = useGraph((s) => s.cancelPlaceholder)
  const commit = useGraph((s) => s.commit)
  const frameNodesAction = useGraph((s) => s.frameNodes)
  const cascadeNodes = useGraph((s) => s.cascadeNodes)
  const tidyNodes = useGraph((s) => s.tidyNodes)
  const setGroupsCollapsed = useGraph((s) => s.setGroupsCollapsed)
  const duplicateNodes = useGraph((s) => s.duplicateNodes)
  const runTargets = useGraph((s) => s.runTargets)
  const stopTargets = useGraph((s) => s.stopTargets)
  const deleteNode = useGraph((s) => s.deleteNode)
  // No data folder yet ⇒ guide the user to set one (via the folder chip) before adding steps.
  const dataDir = useGraph((s) => s.dataDir)
  const needsFolder = !dataDir
  // Align the folder hint (and its ↑ arrow) to the folder chip in the top bar, measured against
  // the canvas container (useFolderHintLeft).
  const canvasRef = useRef<HTMLDivElement>(null)
  const hintLeft = useFolderHintLeft(needsFolder, canvasRef)
  // Nudge the viewport for users without scroll input (the direction pad, below).
  const panBy = useCallback(
    (dx: number, dy: number) => {
      const v = getViewport()
      setViewport({ ...v, x: v.x + dx, y: v.y + dy }, { duration: 150 })
    },
    [getViewport, setViewport]
  )

  // The selection (tiles only — frames follow them) drives the floating action bar.
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const onSelectionChange = useCallback(
    ({ nodes: sel }: { nodes: Array<{ id: string; type?: string }> }) => {
      const ids = sel.filter((n) => n.type === 'step').map((n) => n.id)
      setSelectedIds(ids)
      useGraph.getState().setCanvasSelection(ids)
      // Opening a node's config float is the job of a CLICK (onNodeClick) — a marquee drag
      // (which is what drives selection change) must not open it, even when it happens to
      // catch a single node.
    },
    []
  )
  const selStep = selectedIds
    .map((id) => nodes.find((n) => n.id === id))
    .filter((n): n is StepNode => !!n && isStep(n))
  // Items selected: each whole group counts once, plus the tiles not in one.
  const selGroupIds = topFullFrames(frames, (id) => selectedIds.includes(id))
  const inSelGroup = new Set(selGroupIds.flatMap((id) => frameTiles(frames, id)))
  const selCount = selGroupIds.length + selectedIds.filter((id) => !inSelGroup.has(id)).length
  const selRunning = selStep.some(
    (n) =>
      n.data.status === 'running' ||
      (n.data.kind === 'plotGroup' &&
        (n.data.config as PlotGroupConfig).children.some((c) => c.status === 'running'))
  )
  const canGroup = selStep.length > 0
  const canUngroup = frames.some((f) => f.members.some((m) => selectedIds.includes(m)))
  // Fold / unfold the selected plot groups' plot lists (see GroupBody); each offered when it'd change one.
  const selGroups = selStep.filter((n) => n.data.kind === 'plotGroup')
  const isFolded = (n: StepNode): boolean => !!(n.data.config as PlotGroupConfig).collapsed
  const canCollapse = selGroups.some((n) => !isFolded(n))
  const canExpand = selGroups.some(isFolded)
  const clearSelection = useCallback(() => setSelectedIds([]), [])

  // The selection-bar action just done: its button ticks for a moment (⌘C ticks Copy too).
  const [done, setDone] = useState<{ label: string; key: number } | null>(null)
  const tick = useCallback((label: string) => {
    setDone((d) => ({ label, key: (d?.key ?? 0) + 1 }))
  }, [])
  useEffect(() => {
    if (!done) return
    const t = window.setTimeout(() => setDone(null), NOTICE_MS.done)
    return () => window.clearTimeout(t)
  }, [done])
  // Copy / paste tiles (⌘C / ⌘V, Edit › Copy / Paste) through the system clipboard, and the
  // canvas's right-click menu with its Paste (canvasClipboard).
  const { copySelection, pasteClip, paneMenu, setPaneMenu, openPaneMenu } = useTileClipboard(
    selectedIds,
    tick,
    canvasRef,
    screenToFlowPosition
  )

  // Any pending placeholder is dismissed when the user does anything but pick a type.
  const dismissPlaceholders = useCallback(() => {
    for (const n of useGraph.getState().nodes) if (n.type === 'placeholder') cancelPlaceholder(n.id)
  }, [cancelPlaceholder])

  // "New step" placement mode: a ghost tile follows the cursor; a pane click drops a placeholder.
  const { placing, ghost, togglePlacing, onCanvasMouseMove, placeAt } = usePlacement(
    dismissPlaceholders,
    screenToFlowPosition,
    addPlaceholder
  )

  // MiniMap is shown only while the user pans/zooms, then fades out.
  const { showMini, onMoveStart, onMoveEnd } = useMiniMapFade()

  // Drag from a node's output handle and release over empty canvas → create + connect a new tile
  // right there (useConnectToEmpty).
  const { onConnectStart, onConnectEnd } = useConnectToEmpty(
    screenToFlowPosition,
    addNode,
    addPlaceholder,
    dismissPlaceholders
  )

  return (
    <div
      ref={canvasRef}
      style={{ ...styles.canvas, cursor: placing ? 'copy' : undefined }}
      onMouseMove={onCanvasMouseMove}
    >
      <ReactFlow
        nodes={shown}
        edges={shownEdges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        // The line drawn while dragging out a connection: dashed (not made yet), in the grey and
        // width of an incomplete connection (GraphEdge).
        connectionLineStyle={CONNECTION_LINE}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onConnectStart={onConnectStart}
        onConnectEnd={onConnectEnd}
        onReconnect={onReconnect}
        onEdgesDelete={onEdgesDelete}
        isValidConnection={isValidConnection}
        onNodeClick={(e, node) => {
          if (placing) return placeAt(e)
          if (node.type === 'placeholder') return // clicks inside are the type picker
          // A group being edited: the tiles take their own clicks (marking them), and nothing else
          // selects or opens.
          if (frameEdit) return
          dismissPlaceholders()
          // A frame selects its tiles on pointer-down (FrameNode); it has no settings to open.
          if ((node.type as string) === 'frame') return selectNode(null)
          // A click (not a drag) takes the selection to just this tile — out of a selected group
          // too — unless adding to it with ⌘/Ctrl.
          if (!e.metaKey && !e.ctrlKey) selectTiles([node.id])
          // Clicking the tile whose panel is open again hides the panel (the tile stays selected);
          // a group's subcards handle their own clicks, so picking one never lands here.
          if (!e.metaKey && !e.ctrlKey && useGraph.getState().selectedId === node.id)
            return selectNode(null)
          selectNode(node.id)
        }}
        onPaneContextMenu={openPaneMenu}
        onPaneClick={(e) => {
          if (placing) return placeAt(e)
          dismissPlaceholders()
          selectNode(null)
        }}
        onNodeDragStart={() => {
          draggingRef.current = true
          commit()
        }}
        onNodeDragStop={() => {
          draggingRef.current = false
          // One write of the final layout to the store (marks the project dirty). Moving a node
          // has no downstream side effects, so setting nodes directly is safe. React Flow's last
          // change (dragging: false) is still queued when this runs, and the store write replaces
          // it — so the flag is cleared here: a tile left `dragging` is taken into every
          // drag-select, wherever it is.
          useGraph.setState({
            nodes: nodesRef.current.map((n) => (n.dragging ? { ...n, dragging: false } : n)),
            dirty: true
          })
        }}
        onSelectionChange={onSelectionChange}
        // Don't lift a selected node above the rest: a selected frame would then cover its own tiles
        // and swallow clicks meant for them. Tiles get their own stacking (store's elevate / lift).
        elevateNodesOnSelect={false}
        onSelectionStart={onMarqueeStart}
        onSelectionEnd={onMarqueeEnd}
        onMoveStart={onMoveStart}
        onMoveEnd={onMoveEnd}
        // Scroll (trackpad two-finger / wheel, both axes) pans the canvas like a scrolling page —
        // so it follows the OS scroll-direction setting (natural vs classic) the same way any web
        // page does; a drag on empty canvas always marquee-selects, and a drag on a node moves it.
        // This makes a pan/select mode toggle unnecessary.
        panOnScroll
        panOnDrag={false}
        // (not while a group is edited: tiles are marked by clicking them)
        selectionOnDrag={!frameEdit}
        selectionMode={SelectionMode.Partial}
        selectionKeyCode={null}
        zoomOnScroll={false}
        zoomOnPinch
        // Room to zoom out over a large workflow (React Flow's default stops at 0.5).
        minZoom={0.1}
        // Back from Results (or to a workflow already seen this session): the view it was left at.
        // Else frame existing nodes when a saved workflow is opened (Canvas mounts per project
        // open), but do NOT auto-fit an empty canvas — the bare `fitView` prop defers and fires on
        // the first dropped tile, recentring it instead of leaving it where it was placed. maxZoom
        // caps a single small node from blowing up to the default 2×.
        onInit={(instance) => {
          const key = viewportKey()
          const last = lastViewports.get(key)
          if (last) void instance.setViewport(last)
          else if (useGraph.getState().nodes.length > 0)
            // the fitted view is the one to come back to until the user moves it
            void instance
              .fitView({ maxZoom: 1, padding: 0.2 })
              .then(() => lastViewports.set(key, instance.getViewport()))
        }}
        proOptions={{ hideAttribution: true }}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={DOT_GRID.gap}
          size={DOT_GRID.size}
          color={PALETTES[mode].axis}
        />
        {/* No data folder yet: an in-canvas hint anchored top-left, its ↑ arrow pointing up toward
            the folder selector in the top bar, before any step can be added. */}
        {needsFolder && (
          <div style={{ ...styles.folderHint, left: hintLeft ?? 18 }}>
            <div style={styles.folderHintArrow}>↑</div>
            <div style={styles.emptyTitle}>Select a data folder</div>
            <div style={styles.emptyText}>
              Choose the folder where this project&apos;s data is saved (the folder selector above)
              to start building.
            </div>
          </div>
        )}
        {/* Empty canvas (folder set): a bottom-centre prompt whose ↓ arrow points to the
            "+ New step" button just below it. */}
        {!needsFolder && nodes.length === 0 && !placing && (
          <div style={styles.stepHint}>
            <div style={styles.emptyTitle}>Empty workflow</div>
            <div style={styles.emptyText}>Add your first step to start building the pipeline.</div>
            <div style={styles.stepHintArrow}>↓</div>
          </div>
        )}
        {/* Bottom-centre; hidden while the selection action bar occupies that spot, and until a data
            folder is set (so steps can't be added before there's data). */}
        {!needsFolder && selectedIds.length === 0 && !frameEdit && (
          <NewStep placing={placing} onToggle={togglePlacing} />
        )}
        {frameEdit && (
          <EditGroupBar
            label={storeFrames.find((f) => f.id === frameEdit.id)?.label ?? 'group'}
            adding={frameEdit.add.length}
            removing={frameEdit.remove.length}
          />
        )}
        {selectedIds.length > 0 && !frameEdit && (
          <SelectionActions
            count={selCount}
            canGroup={canGroup}
            canUngroup={canUngroup}
            onGroup={() => {
              frameNodesAction(selectedIds)
              tick('Group')
            }}
            onUngroup={() => {
              unframeNodes(selectedIds)
              tick('Ungroup')
            }}
            onTidy={() => {
              tidyNodes(selectedIds)
              tick('Tidy')
            }}
            onCascade={() => {
              cascadeNodes(selectedIds)
              tick('Cascade')
            }}
            canExpand={canExpand}
            canCollapse={canCollapse}
            onExpand={() => {
              setGroupsCollapsed(selectedIds, false)
              tick('Expand')
            }}
            onCollapse={() => {
              setGroupsCollapsed(selectedIds, true)
              tick('Collapse')
            }}
            // Copies land on top and become the selection (via node.selected), so the
            // action bar follows them — no clearSelection here.
            onDuplicate={() => {
              duplicateNodes(selectedIds)
              tick('Duplicate')
            }}
            onCopy={() => {
              const text = copySelection()
              if (text) void window.api.copyText(text)
            }}
            onDelete={() => {
              // A selected group's tiles go with it (and so the group); Ungroup keeps them.
              selectedIds.forEach((id) => deleteNode(id))
              clearSelection()
            }}
            running={selRunning}
            onRun={() => void runTargets(selectedIds)}
            onStop={() => stopTargets(selectedIds)}
            done={done?.label ?? null}
          />
        )}
        <PanControls onPan={panBy} />
        <Controls position="bottom-left" showInteractive={false} />
        <ResultsLink />
        {showMini && (
          <MiniMap
            // Top-left, clear of the Results button in the top-right corner.
            position="top-left"
            pannable
            zoomable
            // Only step tiles have a category: a placeholder or a frame (no `kind`) gets a neutral
            // colour — reading a frame's kind threw and blanked the app.
            nodeColor={(n) =>
              n.type === 'step' ? accentOf(categoryOf((n.data as NodeData).kind)) : UI.border
            }
            style={{ background: UI.panel, width: 88, height: 60 }}
            maskColor="rgba(0,0,0,0.5)"
          />
        )}
      </ReactFlow>
      {placing && ghost && <PlacementGhost x={ghost.x} y={ghost.y} />}
      {paneMenu && (
        <CanvasPaneMenu menu={paneMenu} onClose={() => setPaneMenu(null)} onPaste={pasteClip} />
      )}
    </div>
  )
}
