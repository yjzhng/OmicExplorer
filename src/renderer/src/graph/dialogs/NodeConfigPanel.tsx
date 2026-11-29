import type { ReactNode } from 'react'
import { ScreenScale } from '../../nodes/kit/settings/hooks'
import { styles } from '../../nodes/kit/settings/styles'
import { Section } from '../../nodes/kit/settings/controls'
import { SETTINGS } from '../../nodes/settings'
import { ErrorBoundary } from '../../shared/ErrorBoundary'
import { IconCopy, IconTrash } from '../../ui/controls/icons'
import { Select } from '../../ui/controls/Select'
import { accentOf, CATEGORIES, categoryOf, NODE_SPECS, plotLabel } from '../registry'
import { useGraph } from '../store'
import { isStep, type NodeKind, type PlotChild, type PlotGroupConfig } from '../types'
import { usePlotGroupTitle } from '../results/usePlotGroupTitle'
import { HeadName } from './HeadName'
import { PlotPicker } from './PlotPicker'
import { PlotConfig } from './PlotConfig'

/** A canvas tile's category strip (its top border's width) — the floating panel's matches it. */
export const TILE_STRIP = 5

/** Floating config popover for a single node (anchored to its right via NodeToolbar).
 *  A `plotGroup` shows its active subcard's config (chosen on the tile / via `selectedSub`). */
export function NodeConfigPanel({
  id,
  embedded = false,
  inputs
}: {
  id: string
  embedded?: boolean
  /** Input selection, shown as the body's first section. Only the form workflow passes one — on
   *  the canvas the wiring is the edges themselves. */
  inputs?: { title: string; body: ReactNode }
}) {
  const node = useGraph((s) => s.nodes.find((n) => n.id === id))
  const selectedSub = useGraph((s) => s.selectedSub)
  const deleteNode = useGraph((s) => s.deleteNode)
  const removeGroupChild = useGraph((s) => s.removeGroupChild)
  const duplicateNode = useGraph((s) => s.duplicateNode)
  const changeOp = useGraph((s) => s.changeOp)
  const updateConfig = useGraph((s) => s.updateConfig)
  const updateChildConfig = useGraph((s) => s.updateChildConfig)
  const selectChildCard = useGraph((s) => s.selectChildCard)
  // An unnamed group is named as on its tile (after the step it reads from).
  const groupTitle = usePlotGroupTitle(id, !!node && isStep(node) && node.data.kind === 'plotGroup')

  if (!node || !isStep(node)) return null
  const kind = node.data.kind
  const isGroup = kind === 'plotGroup'
  const children = isGroup ? (node.data.config as PlotGroupConfig).children : []
  const activeChild: PlotChild | undefined = isGroup
    ? (children.find((c) => c.id === selectedSub) ?? children[0])
    : undefined

  // For a group the header/accent follow the active subcard; else the node's own op.
  const headKind = activeChild?.kind ?? kind
  const category = categoryOf(headKind)
  // A Response plot is titled by its condition(s) (Dose response, Dose & Time response), like everywhere else.
  const headLabel = plotLabel(headKind, activeChild ? activeChild.config : node.data.config)
  const ops = CATEGORIES[category].ops

  return (
    // Embedded (the form workflow): flow with the page instead of floating as a fixed-width card
    // — no shadow, no width cap, and no inner scroller fighting the page's own. Either way its menus
    // are drawn at screen scale, like the panel itself (ScreenScale).
    // Floating beside its tile, the panel's own top border is the category strip, as thick as the
    // tile's and at the same outer edge, so the two line up; embedded, the head carries it.
    <ScreenScale.Provider value={true}>
      <div
        data-config-panel={id}
        style={
          embedded
            ? { ...styles.panel, ...styles.panelEmbedded }
            : {
                ...styles.panel,
                borderTopWidth: TILE_STRIP,
                borderTopColor: accentOf(category)
              }
        }
      >
        <div
          style={{
            ...styles.head,
            ...(embedded ? { borderTopColor: accentOf(category) } : { borderTopWidth: 0 })
          }}
        >
          <div style={styles.headText}>
            <span style={{ ...styles.headCat, color: accentOf(category) }}>
              {CATEGORIES[category].label}
            </span>
            {activeChild ? (
              // A group's panel holds ONE of its plots' settings: the tile's name (renamed in place,
              // as on the tile), then the switcher naming that plot — and picking another, so the
              // tile needn't be expanded to.
              <>
                <div style={styles.headNameRow}>
                  <HeadName
                    key={id}
                    id={id}
                    name={node.data.name}
                    fallback={groupTitle ?? 'Plot group'}
                    accent={accentOf(category)}
                  />
                  <PlotPicker
                    plots={children}
                    current={activeChild.id}
                    onPick={(v) => selectChildCard(id, v)}
                  />
                </div>
                <span style={styles.headId}>{node.id}</span>
              </>
            ) : (
              <>
                {/* The tile's name, renamed in place (as on the tile itself); its type stands in
                  until it's given one, and moves to the line below once it has. */}
                <HeadName
                  // fresh per tile, so a rename left open doesn't carry over to the next one
                  key={id}
                  id={id}
                  name={node.data.name}
                  fallback={isGroup ? `Group · ${headLabel}` : headLabel}
                  accent={accentOf(category)}
                />
                <span style={styles.headId}>
                  {node.data.name ? `${headLabel} · ${node.id}` : node.id}
                </span>
              </>
            )}
          </div>
          <div style={styles.headActions}>
            {/* Same chrome for both; the trash is red like the workflow/folder menus' delete. */}
            <button
              style={styles.iconBtnSm}
              // On a group it copies the whole tile, unlike delete (one plot), so it says so.
              title={isGroup ? 'Duplicate group' : 'Duplicate'}
              aria-label={isGroup ? 'Duplicate group' : 'Duplicate'}
              onClick={() => duplicateNode(id)}
            >
              <IconCopy />
            </button>
            {/* On a group the panel shows ONE plot, so delete removes just that plot (the tile itself
              goes only when its last plot does — see removeGroupChild). */}
            <button
              style={{ ...styles.iconBtnSm, color: '#e15759' }}
              title={activeChild ? `Remove ${headLabel} from group` : 'Delete'}
              aria-label={activeChild ? 'Remove plot from group' : 'Delete'}
              onClick={() => (activeChild ? removeGroupChild(id, activeChild.id) : deleteNode(id))}
            >
              <IconTrash />
            </button>
          </div>
        </div>
        {/* The app's scrollbar in its own gutter (oe-scroll, scrollbarGutter: stable), not over the
            right edge of the settings. */}
        <div
          className={embedded ? undefined : 'oe-scroll'}
          style={embedded ? styles.scrollEmbedded : styles.scroll}
        >
          {inputs && <Section title={inputs.title}>{inputs.body}</Section>}
          {/* A group's subcards are managed on the tile itself (add-plot menu + the card stack);
            the panel shows only the active subcard's config, picked in the header. */}
          {isGroup
            ? !activeChild && <div style={styles.hint}>Empty group — add a plot on the tile.</div>
            : ops.length > 1 && (
                // The operation picker sits in the section header, right of the title. (A plot never
                // gets here: every visualisation tile is a plot group, managed on the tile.)
                <Section
                  title="Operation"
                  action={
                    <div style={{ width: 120 }}>
                      <Select
                        value={kind}
                        onChange={(v) => changeOp(id, v as NodeKind)}
                        options={ops.map((o) => ({ value: o, label: NODE_SPECS[o].label }))}
                      />
                    </div>
                  }
                >
                  {null}
                </Section>
              )}
          {/* A step's own settings (nodes/<kind>/Settings.tsx, by kind in nodes/settings.ts). */}
          {(() => {
            const entry = SETTINGS[kind]
            return entry && 'step' in entry ? (
              <ErrorBoundary
                label={`${NODE_SPECS[kind].label} settings`}
                kind={kind}
                nodeId={id}
                title="These settings couldn’t be shown."
              >
                <entry.step id={id} config={node.data.config} />
              </ErrorBoundary>
            ) : null
          })()}
          {/* Standalone plot node: its own config bound to updateConfig. */}
          {!isGroup && (
            <PlotConfig
              kind={kind}
              config={node.data.config}
              update={(p) => updateConfig(id, p)}
              edgeNodeId={id}
            />
          )}
          {/* Group subcard: the active child's config, bound to updateChildConfig; the upstream is
            found via the group's edge. */}
          {isGroup && activeChild && (
            <PlotConfig
              kind={activeChild.kind}
              config={activeChild.config}
              update={(p) => updateChildConfig(id, activeChild.id, p)}
              edgeNodeId={id}
            />
          )}
        </div>
      </div>
    </ScreenScale.Provider>
  )
}
