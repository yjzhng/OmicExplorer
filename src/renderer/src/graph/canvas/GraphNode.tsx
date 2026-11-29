import { Handle, type Node, type NodeProps, Position, useStore } from '@xyflow/react'
import { type CSSProperties, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { IconCheck, IconJump } from '../../ui/controls/icons'
import { EASE, NOTICE_MS, UI } from '../../ui/app/theme'
import { useAppView } from '../../ui/app/useAppView'
import { useFrameEdit, useFrameEditHolds } from './frameEdit'
import { FrameNode } from './FrameNode'
import { inFullFrame } from './frames'
import { deriveTabs } from '../results/groups'
import { NodeConfigPanel } from '../dialogs/NodeConfigPanel'
import {
  accentOf,
  CATEGORIES,
  categoryOf,
  hasSourceHandle,
  loadAbove,
  NODE_SPECS,
  nothingToRerun,
  plotLabel,
  runsIn,
  safeTileName
} from '../registry'
import { LoadRunControl, RunControl, StatusDot, usePlotGate, useStepStatus } from './StatusDot'
import { useGraph } from '../store'
import { nameChip, nameInput, tileNameText } from './tileNameStyles'
import { type CompareConfig, isCompareConfigured } from '../config/compare'
import { type LoadConfig, resolveLoadMode } from '../config/load'
import type { NodeData, PlotGroupConfig } from '../types'
import { usePlotGroupTitle } from '../results/usePlotGroupTitle'
import { useHoverEnd, usePlusHint } from './tileHover'
import { useConfigFloat } from './useConfigFloat'
import {
  card,
  catTag,
  configFloat,
  handlePlus,
  handleStyle,
  header,
  headerRight,
  inBadge,
  inWash,
  plusGlyph,
  resultsJump,
  tileCue,
  titleWrap,
  typeSub
} from './graphNodeStyles'
import { ProgressStrip } from './ProgressStrip'
import { TileBody } from './TileBody'
import { DragHint } from './DragHint'
import { PlaceholderNode } from './PlaceholderNode'

/** One component renders every category; the body varies by the node's operation. */
export function GraphNode({ id, data, selected: rfSelected }: NodeProps<Node<NodeData>>) {
  const spec = NODE_SPECS[data.kind]
  const category = categoryOf(data.kind)
  const accent = accentOf(category)
  const selectedId = useGraph((s) => s.selectedId)
  const runTargets = useGraph((s) => s.runTargets)
  const stopTargets = useGraph((s) => s.stopTargets)
  // Gate: a Standardize whose upstream is an Interactive Load that hasn't been converted yet is
  // blocked until the user completes the sample setup (which materializes the input files) — as
  // is a Subset filtering that import before Clean data.
  const stdGate = useGraph((s) => {
    if (data.kind !== 'standardize' && data.kind !== 'subset') return null
    const up = loadAbove(s, id)?.load
    if (up) {
      const c = up.data.config as LoadConfig
      if (resolveLoadMode(c) === 'interactive' && !c.data) return 'Configure samples first'
    }
    return null
  })
  const plotGate = usePlotGate(id, data)
  const gate =
    stdGate ??
    plotGate ??
    (data.kind === 'compare' && !isCompareConfigured(data.config as CompareConfig)
      ? 'Configure comparison first'
      : data.kind === 'curveFit' && !isCompareConfigured(data.config as CompareConfig)
        ? 'Configure curve fit first'
        : null)
  // Config float opens for the single store selection; the accent border also lights up
  // for React Flow's own selection so every marquee-selected tile reads as selected — except a
  // tile in a wholly selected group, which reads as part of that group (the frame lights up).
  // During a drag-select any tile in a group does: the drag selects the group, not the tile.
  const configOpen = selectedId === id
  // The config float stays mounted a moment after the tile is deselected, so it can animate out
  // (see .oe-config-in / -out); `leaving` is that moment, ended by its animation.
  const [configMounted, setConfigMounted] = useState(configOpen)
  if (configOpen && !configMounted) setConfigMounted(true)
  const configLeaving = configMounted && !configOpen
  const dragSelecting = useStore((s) => s.userSelectionActive)
  const inSelectedGroup = useGraph(
    (s) =>
      !!rfSelected &&
      (dragSelecting
        ? s.frames.some((f) => f.members.includes(id))
        : inFullFrame(s.frames, id, (t) => !!s.nodes.find((n) => n.id === t)?.selected))
  )
  const selected = configOpen || (!!rfSelected && !inSelectedGroup)
  const [hovered, setHovered] = useState(false)
  // A plot tile is a Results tab of its own: offered, under the pointer or selected, as a jump
  // straight to that tab (only looked up then, so idle tiles don't derive the tabs).
  const isTab = useGraph(
    (s) =>
      (hovered || selected) &&
      category === 'plotting' &&
      deriveTabs(s.nodes, s.edges).some((t) => t.id === id)
  )

  // Back from Results: this tile is the tab you were on, so it takes a cue once the slide back
  // settles (useAppView.backToWorkflow, paging) — keyed, so each return plays it again.
  const cueKey = useAppView((s) => (s.tileCue?.id === id && !s.paging ? s.tileCue.key : null))

  const statusInfo = useStepStatus(id, data)
  // A done plot tile whose plots compute nothing offers no Re-run (registry.nothingToRerun).
  const noRerun = nothingToRerun(data)
  // its own Run (a Subset off Load data has none — runsIn)
  const runs = useGraph((s) => runsIn(s, id))
  const incomplete = !statusInfo.ok
  const { showPlus, outBend } = usePlusHint(id, hovered, configOpen)

  // Inline rename: double-click the title to edit; Enter/blur commits, Escape cancels.
  const renameNode = useGraph((s) => s.renameNode)
  const [editing, setEditing] = useState(false)
  const [nameHover, setNameHover] = useState(false)
  const [draft, setDraft] = useState('')
  const typeText =
    data.kind === 'plotGroup'
      ? `${spec.label} · ${(data.config as PlotGroupConfig).children.length}`
      : plotLabel(data.kind, data.config) // a Response plot → its condition(s) (Dose response, Dose & Time response)
  // A plot group unnamed: named as its results tab is — after the step it reads from.
  const groupTitle = usePlotGroupTitle(id, data.kind === 'plotGroup')
  const shownName = data.name ?? groupTitle
  const startRename = (): void => {
    setDraft(data.name ?? '')
    setEditing(true)
  }
  const commitRename = (): void => {
    renameNode(id, safeTileName(draft))
    setEditing(false)
  }

  // While a group is edited, the tile reads as selected when it's in the group, and a click on it
  // takes it in or out (see frameEdit) instead of selecting it or opening its panel.
  const editingGroup = useFrameEdit((s) => !!s.edit)
  const inEditedGroup = useFrameEditHolds(id)
  // the selection's look: in the group being edited (green, with a tick), or (no group edited)
  // selected (the accent)
  const ringed = editingGroup ? !!inEditedGroup : selected
  const ring = editingGroup ? UI.ok : accent
  const cardRef = useRef<HTMLDivElement>(null)
  useHoverEnd(hovered, setHovered, cardRef)
  const { panelSide, panelRef, container, panelAt } = useConfigFloat(
    id,
    configOpen,
    configMounted,
    cardRef
  )

  return (
    <div
      ref={cardRef}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      // Capture: ahead of the tile's own controls (its name, a group's subcards), and of the
      // canvas's click, which never sees it.
      onClickCapture={
        editingGroup
          ? (e) => {
              // (not a click in the detail panel, a React child drawn outside the card)
              if (!e.currentTarget.contains(e.target as HTMLElement)) return
              e.stopPropagation()
              e.preventDefault()
              useFrameEdit.getState().toggle(id)
            }
          : undefined
      }
      style={{
        ...card,
        position: 'relative',
        cursor: editingGroup ? 'pointer' : undefined,
        // Set each side explicitly (never the `borderColor` shorthand): React's style
        // diffing writes the shorthand into the DOM and clobbers borderTopColor without
        // rewriting it, which made the accent top strip vanish on deselect.
        borderTopColor: incomplete ? `${accent}4d` : accent,
        borderRightColor: ringed ? ring : UI.border,
        borderBottomColor: ringed ? ring : UI.border,
        borderLeftColor: ringed ? ring : UI.border,
        // Incomplete (not run, out of date, waiting on its input, errored): a dashed outline and a
        // faded accent strip — the body keeps its normal fill — so it reads apart from a finished
        // tile at a glance rather than only by its status dot. Each side's style is its own
        // longhand, set in BOTH states: dropping it on completion would leave no border at all.
        borderRightStyle: incomplete ? 'dashed' : 'solid',
        borderBottomStyle: incomplete ? 'dashed' : 'solid',
        borderLeftStyle: incomplete ? 'dashed' : 'solid',
        boxShadow: ringed ? `0 0 0 1px ${ring}, 0 3px 14px rgba(0,0,0,0.4)` : card.boxShadow
      }}
    >
      {/* in the group being edited: its frame's accent wash laid over the whole tile — its plot
          cards and pickers too — so its tiles stand apart from the rest at a glance */}
      {editingGroup && inEditedGroup && <span aria-hidden style={inWash} />}
      {editingGroup && inEditedGroup && (
        <span aria-hidden style={inBadge}>
          <IconCheck size={14} />
        </span>
      )}
      {/* the cue: a halo in the tile's accent, faded in and out once (app.css oe-cue) */}
      {cueKey !== null && (
        <span
          key={cueKey}
          aria-hidden
          onAnimationEnd={() => useAppView.getState().endCue('tileCue', cueKey)}
          style={
            {
              ...tileCue,
              boxShadow: `0 0 10px 2px ${accent}99, 0 0 30px 8px ${accent}4d`,
              animation: `oe-cue ${NOTICE_MS.cue}ms ${EASE.move} both`
            } as CSSProperties
          }
        />
      )}
      {/* the accent strip fills with the run as it goes (faded before, full colour when done) */}
      <ProgressStrip
        id={id}
        accent={accent}
        running={data.status === 'running'}
        complete={!incomplete}
      />
      {spec.input.accepts.length > 0 && (
        <Handle type="target" position={Position.Left} style={handleStyle} />
      )}
      <div style={header}>
        <span style={titleWrap}>
          <span style={{ ...catTag, color: accent }}>{CATEGORIES[category].label}</span>
          {editing ? (
            <input
              // `nodrag` + stopPropagation so typing/clicking the field doesn't drag the node.
              className="nodrag"
              autoFocus
              value={draft}
              placeholder={groupTitle ?? typeText}
              // File-name-safe only: the name leads downloaded plots/tables (see PanelTile).
              onChange={(e) => setDraft(safeTileName(e.target.value))}
              onBlur={commitRename}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitRename()
                else if (e.key === 'Escape') setEditing(false)
              }}
              onPointerDown={(e) => e.stopPropagation()}
              style={nameInput}
            />
          ) : (
            <span
              // Dashed chip appears only while hovering the name itself; single click edits.
              // Border stays 1px (transparent when idle) so revealing it doesn't shift layout.
              // The whole border shorthand, not a borderColor longhand over nameChip's, which React
              // can leave stuck.
              style={{
                ...tileNameText,
                ...nameChip,
                border: `1px dashed ${nameHover ? accent : 'transparent'}`
              }}
              onMouseEnter={() => setNameHover(true)}
              onMouseLeave={() => setNameHover(false)}
              onClick={(e) => {
                e.stopPropagation()
                startRename()
              }}
              title="Click to rename"
            >
              {shownName ?? typeText}
            </span>
          )}
          {/* Type label as a subtitle whenever there's a name. Not added while naming an unnamed
              tile: the field's placeholder already shows the type. */}
          {shownName && !editing && (
            <span style={typeSub}>
              {data.kind === 'plotGroup' ? typeText : plotLabel(data.kind, data.config)}
            </span>
          )}
        </span>
        <div style={headerRight}>
          {isTab && (
            <button
              className="nodrag"
              title="Open this plot's tab in Results"
              aria-label="Open in Results"
              onClick={(e) => {
                e.stopPropagation()
                useAppView.getState().openResultsTab(id)
              }}
              style={{ ...resultsJump, color: accent, borderColor: accent }}
            >
              <IconJump size={11} />
            </button>
          )}
          {data.kind === 'load' && (hovered || selected) && (
            <LoadRunControl id={id} config={data.config as LoadConfig} accent={accent} />
          )}
          {runs && (hovered || selected) && !noRerun && (
            <RunControl
              status={data.status}
              accent={accent}
              onRun={() => void runTargets([id])}
              onStop={() => stopTargets([id])}
              gate={gate}
              gateLabel={plotGate && gate === plotGate ? 'Not ready' : undefined}
            />
          )}
          <StatusDot {...statusInfo} />
        </div>
      </div>
      <TileBody
        id={id}
        data={data}
        accent={accent}
        foldable
        hint={hovered && !configOpen ? 'Click to configure' : undefined}
      />
      {hasSourceHandle(data.kind) && (
        // Hovering the tile turns its output handle into a "+": drag from it onto the canvas to add
        // the next step (see App's onConnectEnd).
        <Handle
          type="source"
          position={Position.Right}
          title={showPlus ? 'Drag to add the next step' : undefined}
          style={
            showPlus
              ? { ...handleStyle, ...handlePlus, border: `2px solid ${accent}`, background: accent }
              : handleStyle
          }
        >
          {showPlus && (
            // Drawn, not typed: a text "+" sits on the font's baseline, off the circle's centre.
            <svg width={10} height={10} viewBox="0 0 10 10" style={plusGlyph}>
              <path d="M5 1v8M1 5h8" stroke="#fff" strokeWidth={2} strokeLinecap="round" />
            </svg>
          )}
        </Handle>
      )}
      {hasSourceHandle(data.kind) && showPlus && (
        // A small arrow travelling out from the "+" along a path, on a loop: drag this way to add a
        // step. The path steers clear of the tile's existing outputs — an S bending down when one
        // already runs flat or up, up when they all run down (see outBend), straight when none.
        <DragHint bend={outBend} />
      )}
      {configMounted &&
        container &&
        createPortal(
          // Above the canvas (see panelAt), hidden until first placed. Two layers: the outer one is
          // placed; the inner one slides in from (and out toward) the tile's side, fading — its own
          // transform, so the two don't fight.
          // Clicks inside stop here: React bubbles them through the portal to the node's
          // onNodeClick, which calls selectNode → clears selectedSub — that reset the active
          // subcard to the first on every interaction with a group's config.
          <div
            style={{
              ...configFloat,
              ...(panelAt ?? { top: 0, left: 0, visibility: 'hidden' })
            }}
          >
            <div
              ref={panelRef}
              data-tour="step-settings"
              className={`nodrag nowheel ${configLeaving ? 'oe-config-out' : 'oe-config-in'}`}
              style={{
                ['--oe-config-from' as string]: panelSide === 'left' ? '10px' : '-10px',
                // Scaled about its middle on the tile's side, so it stays centred throughout.
                transformOrigin: panelSide === 'left' ? 'center right' : 'center left',
                ...(configLeaving ? { pointerEvents: 'none' } : null)
              }}
              onClick={(e) => e.stopPropagation()}
              onAnimationEnd={(e) => {
                if (e.target === e.currentTarget && configLeaving) setConfigMounted(false)
              }}
            >
              <NodeConfigPanel id={id} />
            </div>
          </div>,
          container
        )}
    </div>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export const nodeTypes = {
  step: GraphNode,
  placeholder: PlaceholderNode,
  frame: FrameNode
}
