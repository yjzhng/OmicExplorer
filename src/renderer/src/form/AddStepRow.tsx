/**
 * The add-step tile at the foot of the workflow column: opens the canvas's tile picker inline, then
 * wires the new step to the last one that can feed it and places it on the canvas.
 */
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { ALL_OPS, canConnect, categoryOf, NODE_SPECS, wiredKindOf } from '../graph/registry'
import { useGraph } from '../graph/store'
import { useUpstreamFacts } from '../graph/run/useUpstreamFacts'
import { isStep, type NodeKind, type StepNode } from '../graph/types'
import { TilePicker } from '../graph/canvas/TilePicker'
import { UI } from '../ui/app/theme'
import { styles } from './formStyles'
import { flowSpot } from './flowSpot'

/** Add a step: pick what to add, and (for anything but a source) what feeds it. */
export function AddStepRow(): ReactNode {
  const nodes = useGraph((s) => s.nodes)
  const edges = useGraph((s) => s.edges)
  const addPlaceholder = useGraph((s) => s.addPlaceholder)
  const resolvePlaceholder = useGraph((s) => s.resolvePlaceholder)
  const cancelPlaceholder = useGraph((s) => s.cancelPlaceholder)
  const onConnect = useGraph((s) => s.onConnect)
  const onNodesChange = useGraph((s) => s.onNodesChange)
  const steps = nodes.filter(isStep).map((n) => n as StepNode)
  const [hovered, setHovered] = useState(false)
  // The pending placeholder's id while the picker is open; null when it's closed.
  const pending = useRef<string | null>(null)
  const [picking, setPicking] = useState<string | null>(null)
  const ref = useRef<HTMLDivElement>(null)

  // A placeholder is UI-only until resolved, but it does live in the graph — so if this view goes
  // away mid-pick (switching to Results, or to the canvas), it has to be cleaned up or it lingers
  // as a stray pending tile.
  useEffect(
    () => () => {
      if (pending.current) cancelPlaceholder(pending.current)
    },
    [cancelPlaceholder]
  )

  const wired = (n: StepNode): NodeKind => wiredKindOf({ nodes, edges }, n.id) ?? n.data.kind
  // A new plot tile is wired to the last step that can feed one (onPick, below): its plots are the
  // ones THAT step can feed and its data supports — the picker gates them by its facts, as the
  // canvas's drop picker does by the step dragged from.
  const plotFrom = [...steps].reverse().find((n) => canConnect(wired(n), 'plotGroup'))
  const plotFacts = useUpstreamFacts(plotFrom?.id)
  // Offer a kind when something already present could feed it, or when it needs no input at all;
  // a plot, when the step a plot tile would read from can.
  const offer = ALL_OPS.filter((k) => k !== 'plotGroup').filter((k) =>
    categoryOf(k) === 'plotting'
      ? !!plotFrom && canConnect(wired(plotFrom), k)
      : NODE_SPECS[k].input.accepts.length === 0 || steps.some((n) => canConnect(wired(n), k))
  )

  const open = (): void => {
    // Sit the new tile below the lowest one, so the canvas layout stays readable too.
    const y = nodes.reduce((m, n) => Math.max(m, n.position.y), 0) + 140
    const id = addPlaceholder(null, offer, { x: 120, y })
    pending.current = id
    setPicking(id)
    requestAnimationFrame(() =>
      ref.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    )
  }

  const close = (): void => {
    if (pending.current) cancelPlaceholder(pending.current)
    pending.current = null
    setPicking(null)
  }

  if (!picking)
    return (
      <button
        onClick={open}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        style={{ ...styles.addTile, background: hovered ? UI.panelAlt : UI.panelRaised }}
      >
        + Add step
      </button>
    )

  return (
    // The very picker the canvas uses: category first, then the step — and, in the plotting
    // category, several plots at once to form a group. Reused rather than rebuilt, so the two
    // layouts can't drift on what's offered or how it's grouped.
    //
    // It expands INSIDE the tile rather than in a floating menu: anchored to a trigger at the
    // bottom of a scrolling column, a dropdown renders past the fold and scrolling to reach it
    // dismisses it. Inline, the document simply grows.
    <div
      ref={ref}
      onKeyDown={(ev) => {
        if (ev.key === 'Escape') close()
      }}
    >
      <TilePicker
        ops={offer}
        upstream={plotFrom ? plotFacts : undefined}
        header="New step"
        style={styles.picker}
        onCancel={close}
        onPick={(picks) => {
          const id = pending.current
          pending.current = null
          setPicking(null)
          if (!id) return
          // The resolved step keeps the placeholder's id, so it can be wired straight afterwards.
          resolvePlaceholder(id, picks)
          // The form shows the step it just added (the canvas leaves a new tile closed).
          useGraph.getState().selectNode(id)
          const kind = useGraph.getState().nodes.find((n) => n.id === id)?.data.kind
          if (!kind) return
          // Wire it to the last step that can feed it, so the common linear case needs no second
          // choice; anything else is re-pointed in the new section's own Inputs row.
          const g = useGraph.getState()
          const from = [...steps]
            .reverse()
            .find((n) => canConnect(wiredKindOf(g, n.id) ?? n.data.kind, kind as NodeKind))
          if (from)
            onConnect({ source: from.id, target: id, sourceHandle: null, targetHandle: null })
          // Lay it out for the canvas too: one column right of the step feeding it (or the first
          // column for a step with no input), at the first free spot from that step's height down.
          // Stacking every step in one column zig-zagged the canvas's left-to-right edges.
          const all = useGraph.getState().nodes
          const position = flowSpot(all, id, from?.position)
          onNodesChange([{ type: 'position', id, position }])
        }}
      />
    </div>
  )
}
