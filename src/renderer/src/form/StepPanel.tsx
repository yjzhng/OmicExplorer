/**
 * The form's right side for the selected step: a plot's panel (loaded on demand), or the step's
 * settings with its Inputs row first and a details column beside them that a configuration
 * window docks into.
 */
import { lazy, type ReactNode, Suspense, useState } from 'react'
import { categoryOf, maxInputsFor, NODE_SPECS } from '../graph/registry'
import type { NodeKind, StepNode } from '../graph/types'
import { DialogDock, hasDetailsWindow } from '../graph/dialogs/dialogDock'
import { NodeConfigPanel } from '../graph/dialogs/NodeConfigPanel'
import { clampWidth, CONFIG_WIDTH, useAppSettings } from '../ui/app/useAppSettings'
import { Inputs } from './Inputs'
import { Splitter } from './Splitter'
import { styles } from './formStyles'

/** The plot side is loaded on demand. It reaches Plotly, which touches `document` as it loads, so
 *  a static import would drag the chart bundle — and a DOM requirement — into every render of this
 *  view, including the many that never show a plot. */
const PlotPanel = lazy(() => import('./PlotPanel'))

/** The right side. A plot is its output, so it shows the analysis's plots and the chart; anything
 *  else is its settings, with the wiring as the first thing in the card's body, and a details column
 *  beside them — so every step reads as the same three columns. */
export function StepPanel({ node }: { node: StepNode }): ReactNode {
  if (categoryOf(node.data.kind) === 'plotting')
    return (
      <Suspense fallback={<div style={styles.empty}>Loading plot…</div>}>
        <PlotPanel node={node} />
      </Suspense>
    )
  // Keyed by step: the docked window reads its config at mount, so moving to another step of the
  // same kind must remount it rather than carry the last one's unapplied state across.
  return <SettingsWithDetails key={node.id} node={node} />
}

/** What the details column says while its window is closed: where to open it. */
const DETAILS_EMPTY: Partial<Record<NodeKind, string>> = {
  load: 'Configure samples… opens the interactive import here.',
  compare: 'Configure… opens the comparison here.',
  curveFit: 'Configure… opens the curve fit here.',
  contrast: 'Configure… opens the contrast here.'
}

/** What the details column says for a step with no configuration window. */
const NO_DETAILS =
  'This step has no configuration window — its settings are all in the middle column.'

/** A step's settings in the middle and a third column on the right. For a step with a
 *  configuration window (interactive import, Compare, Curve fit, Contrast), Configure… opens it
 *  there — the modal the canvas shows, laid out beside the settings instead of over them. Any
 *  other step keeps the column, empty, so the layout doesn't jump between steps. */
function SettingsWithDetails({ node }: { node: StepNode }): ReactNode {
  const configWidth = useAppSettings((s) => s.configWidth)
  const updateSettings = useAppSettings((s) => s.update)
  // State, not a ref: the settings column has to re-render once the pane exists for its window to
  // portal into.
  const [dock, setDock] = useState<HTMLElement | null>(null)
  return (
    <DialogDock.Provider value={dock}>
      <div
        className="oe-scroll"
        style={{ ...styles.settings, ...styles.settingsBeside, width: configWidth }}
      >
        <NodeConfigPanel id={node.id} embedded inputs={inputsSection(node)} />
      </div>
      <Splitter
        ariaLabel="Resize the settings column"
        onDelta={(dx) =>
          updateSettings({ configWidth: clampWidth(configWidth + dx, CONFIG_WIDTH) })
        }
      />
      {/* Empty until the window portals in; `.oe-dock:empty` shows data-empty meanwhile. */}
      <div
        ref={setDock}
        className="oe-dock"
        data-empty={hasDetailsWindow(node) ? (DETAILS_EMPTY[node.data.kind] ?? '') : NO_DETAILS}
        style={styles.details}
      />
    </DialogDock.Provider>
  )
}

/** The Inputs row as the settings card's first section, headed like the card's other sections.
 *  None for a source step (a Load): it takes no input, so there is nothing to wire. */
function inputsSection(node: StepNode): { title: string; body: ReactNode } | undefined {
  if (NODE_SPECS[node.data.kind].input.accepts.length === 0) return undefined
  return {
    title: maxInputsFor(node.data.kind) > 1 ? 'Inputs' : 'Input',
    body: <Inputs node={node} />
  }
}
