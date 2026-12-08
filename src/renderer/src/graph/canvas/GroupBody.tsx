/** A plot group tile's body: its add-plots menu, fold toggle and the stack of plot cards (each
 *  selectable, draggable to reorder, with its own status and Run chip). */
import { Fragment, useState } from 'react'
import { muted } from '../../nodes/kit/tile'
import { Chevron } from '../../ui/controls/Chevron'
import { UI } from '../../ui/app/theme'
import { AddPlotMenu } from '../dialogs/AddPlotMenu'
import { plotComputes, plotLabel } from '../registry'
import { unmetRequirement } from '../run/requirements'
import { plotStatusInfo, RunControl, StatusDot } from './StatusDot'
import { useGraph } from '../store'
import { isQueuedRun } from '../state/run'
import { isStep, plotResultKey, type PlotGroupConfig } from '../types'
import { useUpstreamFacts } from '../run/useUpstreamFacts'
import { dropLine, foldBtn, grip, subCard, subLabel, subList, subRun } from './graphNodeStyles'

/** A group tile's body: a stack of subcards, one per child plot. Clicking a subcard
 *  opens that child's config (via `selectChildCard`) and highlights it. */
export function GroupBody({
  id,
  config,
  accent,
  activeChild,
  foldable
}: {
  id: string
  config: PlotGroupConfig
  accent: string
  /** on the canvas: a toggle folds the subcard stack away (config.collapsed), leaving the tile's
   *  header and a plot count — a big group takes less room. The form always shows the stack. */
  foldable?: boolean
  /** the highlighted subcard; defaults to the store's `selectedSub` (the form view passes the one
   *  it resolved, which falls back to the first plot when nothing is picked yet) */
  activeChild?: string
}) {
  const storeSub = useGraph((s) => s.selectedSub)
  const selectedSub = activeChild ?? storeSub
  const selectChildCard = useGraph((s) => s.selectChildCard)
  const moveGroupChild = useGraph((s) => s.moveGroupChild)
  const addGroupChildren = useGraph((s) => s.addGroupChildren)
  const removeGroupChildren = useGraph((s) => s.removeGroupChildren)
  const setGroupsCollapsed = useGraph((s) => s.setGroupsCollapsed)
  // The group's upstream: gates which plots the add-plot menu offers (kind + response axes).
  const upstreamKind = useGraph((s) => {
    const upId = s.edges.find((e) => e.target === id)?.source
    const up = upId ? s.nodes.find((n) => n.id === upId) : undefined
    return up && isStep(up) ? up.data.kind : undefined
  })
  // What the upstream data carries (stale-aware): gates the menu and flags unsupported subcards.
  const upId = useGraph((s) => s.edges.find((e) => e.target === id)?.source)
  const facts = useUpstreamFacts(upId)
  // id of the subcard being dragged, and the gap it's over (target card + which side).
  const [dragId, setDragId] = useState<string | null>(null)
  // The plot card under the pointer — its own Run chip shows on hover (and while selected / running).
  const [hoverChild, setHoverChild] = useState<string | null>(null)
  const runPlotChild = useGraph((s) => s.runPlotChild)
  const cancelNode = useGraph((s) => s.cancelNode)
  const [gap, setGap] = useState<{ id: string; place: 'before' | 'after' } | null>(null)
  const reset = (): void => {
    setDragId(null)
    setGap(null)
  }
  const folded = !!foldable && !!config.collapsed
  return (
    <div style={subList}>
      {/* Add / remove plots right on the tile, above the subcard stack. nodrag/nowheel so the
          menu's interactions never move the node or zoom the canvas. */}
      <div
        className="nodrag nowheel"
        onClick={(e) => e.stopPropagation()}
        style={{ display: 'flex' }}
      >
        <AddPlotMenu
          children={config.children}
          upstreamKind={upstreamKind}
          upstream={facts}
          onAdd={(specs) => addGroupChildren(id, specs)}
          onRemove={(ids) => removeGroupChildren(id, ids)}
        />
      </div>
      {/* Canvas: the fold toggle and the plot count, on a line under the menu. */}
      {foldable && config.children.length > 0 && (
        <div
          className="nodrag"
          onClick={(e) => e.stopPropagation()}
          style={{ ...muted, display: 'flex', alignItems: 'center', gap: 2 }}
        >
          <button
            onClick={() => setGroupsCollapsed([id], !config.collapsed)}
            title={config.collapsed ? 'Show the plots' : 'Fold the plots away'}
            aria-label={config.collapsed ? 'Show the plots' : 'Fold the plots away'}
            aria-expanded={!config.collapsed}
            style={foldBtn}
          >
            <Chevron color="currentColor" size={10} deg={config.collapsed ? 0 : 90} />
          </button>
          {config.children.length} plot{config.children.length === 1 ? '' : 's'}
        </div>
      )}
      {!folded && (
        <>
          {config.children.length === 0 && <div style={muted}>Empty group.</div>}
          {config.children.map((c) => {
            const active = selectedSub === c.id
            const unmet = unmetRequirement(c.kind, c.config, facts)
            // The insertion line renders in the gap above/below the target card so it
            // clearly sits *between* two subcards, marking exactly where the drop lands.
            const lineBefore = gap?.id === c.id && gap.place === 'before'
            const lineAfter = gap?.id === c.id && gap.place === 'after'
            // Why this plot can't run yet: its requirement. (The step it reads not run yet doesn't
            // block: the plot's run runs it first, or waits for it while it runs.)
            const runGate = unmet ?? null
            // A done plot that computes nothing of its own has nothing to re-run (plotComputes).
            const showRun =
              (hoverChild === c.id || active || c.status === 'running' || c.status === 'error') &&
              !(c.status === 'done' && !plotComputes(c.kind))
            return (
              <Fragment key={c.id}>
                {lineBefore && <div style={dropLine} />}
                {/* The card is itself a button, so its Run chip sits over its right end beside it,
                    not inside it. */}
                <div
                  style={{ position: 'relative' }}
                  onMouseEnter={() => setHoverChild(c.id)}
                  onMouseLeave={() => setHoverChild((h) => (h === c.id ? null : h))}
                >
                  <button
                    className="nodrag"
                    // HTML5 drag to reorder. `nodrag` keeps React Flow from moving the node.
                    draggable
                    onDragStart={(e) => {
                      setDragId(c.id)
                      e.dataTransfer.effectAllowed = 'move'
                    }}
                    onDragOver={(e) => {
                      e.preventDefault()
                      if (!dragId || dragId === c.id) return
                      // Drop into the gap on whichever half of the card the cursor is over.
                      const r = e.currentTarget.getBoundingClientRect()
                      const place = e.clientY < r.top + r.height / 2 ? 'before' : 'after'
                      if (gap?.id !== c.id || gap.place !== place) setGap({ id: c.id, place })
                    }}
                    onDrop={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      if (dragId && gap) moveGroupChild(id, dragId, gap.id, gap.place)
                      reset()
                    }}
                    onDragEnd={reset}
                    onClick={(e) => {
                      e.stopPropagation() // don't let the node's onClick clear the subcard selection
                      selectChildCard(id, c.id)
                    }}
                    // An unsupported plot (its requirement no longer holds after an upstream change) stays
                    // in the group but reads disabled, with the reason on hover.
                    title={unmet ?? undefined}
                    style={{
                      ...subCard,
                      borderColor: active ? accent : UI.border,
                      background: active ? UI.panelAlt : UI.panel,
                      opacity: dragId === c.id ? 0.4 : unmet ? 0.45 : 1
                    }}
                  >
                    <span style={grip}>⠿</span>
                    {/* Each plot's own run state (the group's dot rolls these up). */}
                    <StatusDot
                      {...plotStatusInfo(
                        c.status ?? 'idle',
                        c.error,
                        unmet ?? (facts.result ? null : 'Run the step it reads from first'),
                        isQueuedRun(plotResultKey(id, c.id))
                      )}
                    />
                    <span style={subLabel}>{plotLabel(c.kind, c.config)}</span>
                  </button>
                  {showRun && (
                    <span style={subRun}>
                      <RunControl
                        status={c.status ?? 'idle'}
                        accent={accent}
                        onRun={() => void runPlotChild(id, c.id)}
                        onStop={() => cancelNode(id)}
                        gate={runGate}
                        gateLabel="Not ready"
                      />
                    </span>
                  )}
                </div>
                {lineAfter && <div style={dropLine} />}
              </Fragment>
            )
          })}
        </>
      )}
    </div>
  )
}
