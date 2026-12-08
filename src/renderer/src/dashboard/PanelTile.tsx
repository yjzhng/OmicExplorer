/** A single dashboard panel: a titled header over a tile body.
 *  The header carries the `.panel-drag` class so the grid stage (added later) can
 *  bind dragging to the header only, leaving the body free for chart interaction. */
import {
  type CSSProperties,
  memo,
  type MouseEvent,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import type { Edge } from '@xyflow/react'
import { accentOf, categoryOf, PLOT_CONFIG_KINDS, plotLabel } from '../graph/registry'
import { IconGear } from '../ui/controls/icons'
import { type AxisDefaults, PlotAxesContext, swapAxes } from '../ui/plot/plotAxes'
import { useGraph } from '../graph/store'
import { UI } from '../ui/app/theme'
import { useAppSettings } from '../ui/app/useAppSettings'
import { createDrawTracker } from '../ui/plot/tileDraw'
import {
  type NodeResult,
  type PlotChild,
  type PlotOrient,
  plotResultKey,
  type StepNode
} from '../graph/types'
import type { LegendConfig, PlotAxes } from '../graph/config/plotStyle'
import { Spinner } from '../ui/controls/Spinner'
import { StatusIcon } from '../ui/controls/StatusNote'
import { SUBSET_TOGGLE_KINDS } from './subset'
import { PanelBody } from './PanelBody'
import { TILE_BUTTON_STYLE } from './tileButton'
import { PanelErrorBoundary } from './PanelErrorBoundary'
import { PanelSettingsDialog, type TilePlotConfig } from './PanelSettingsDialog'
import type { Anchor } from './TileDialog'
import { useNearView } from './useInView'
import { useReveal } from './useReveal'
import { IconCheck, IconCopy, IconData, IconDownload, IconSpin } from './tileIcons'
import { DeferredMount } from './DeferredMount'
import { useTileExports } from './useTileExports'
import { PlotScroll } from '../ui/plot/PlotScroll'

/** The plot, re-rendered only when its own inputs change — not on the tile's own state (the copy /
 *  download spinner, the copied tick, a header hover). A re-render rebuilds a view's traces and
 *  layout, and Plotly's redraw resets any zoom the user made — before a copy could capture it. */
const PlotBody = memo(PanelBody)

/** Gear glyph for the panel-settings button. */
/** Header buttons never take focus from a mouse click: Chromium kept the focus ring on them after
 *  the click (accent-coloured — near-black in the light theme — it read as a stuck outline).
 *  Keyboard users still reach them by Tab and get the focus-visible ring. */
const noFocus = (e: MouseEvent<HTMLButtonElement>): void => e.preventDefault()

/** Memoized: dragging a tile updates `groupLayouts`, which re-renders the dashboard.
 *  Without this every other tile would rebuild its plot data on each drop. */
export const PanelTile = memo(function PanelTile({
  node,
  edges,
  results,
  editing = false,
  child,
  facetSel
}: {
  node: StepNode
  edges: Edge[]
  results: Record<string, NodeResult>
  editing?: boolean
  /** when set, this tile is one subcard of the group `node` (Results expands groups). */
  child?: PlotChild
  /** shared facet selection for this tile's group (from the results-header control); the
   *  faceted plots read it instead of showing their own tabs. */
  facetSel?: Record<string, string>
}): ReactNode {
  // A tile's header shows its plot kind (a Response plot names its condition(s): Dose response).
  const kind = child ? child.kind : node.data.kind
  const label = plotLabel(kind, child ? child.config : node.data.config)
  const bodyRef = useRef<HTMLDivElement>(null)
  // Per-tile view state: plot all genes (default) or only the selected genes. Only offered for
  // kinds that otherwise draw all genes (see SUBSET_TOGGLE_KINDS).
  const [selectedOnly, setSelectedOnly] = useState(false)
  const canToggle = SUBSET_TOGGLE_KINDS.has(kind)
  // Bubble/dumbbell/heatmap/bar can flip between landscape (categories across x) and
  // portrait (categories down y). Persisted in the node config so it survives a reload;
  // undefined falls back to each plot's natural orientation.
  // (The potency plot too: its potency up the side, portrait, or across.)
  const canOrient =
    kind === 'bubble' ||
    kind === 'dumbbell' ||
    kind === 'heatmap' ||
    kind === 'geneBar' ||
    kind === 'potency'
  const cfg = child ? child.config : node.data.config
  const defaultOrient: PlotOrient =
    kind === 'dumbbell' || kind === 'heatmap' || kind === 'potency' ? 'portrait' : 'landscape'
  const orient = (cfg as { orient?: PlotOrient }).orient ?? defaultOrient
  const patchConfig = (patch: Record<string, unknown>): void => {
    const s = useGraph.getState()
    if (child) s.updateChildConfig(node.id, child.id, patch)
    else s.updateConfig(node.id, patch)
  }

  // Header buttons, top-right: copy · download · config.
  //  - Plots (a live Plotly graph div) copy to the clipboard straight away in the app-wide default
  //    format/DPI (Settings → Export), and download via a window (SVG/PNG/PDF, DPI, destination).
  //  - Analysis tables download as CSV/XLSX; load/empty panels have nothing to save.
  //  - The gear opens the config window: view toggles plus the canvas tile's own plot config.
  // A Data-table tile shows (and downloads) its UPSTREAM step's table; the analysis tiles their own.
  const tableRootId =
    kind === 'table'
      ? edges.find((e) => e.target === node.id)?.source
      : kind === 'standardize' || kind === 'compare' || kind === 'curveFit' || kind === 'contrast'
        ? node.id
        : undefined
  const isTable = !!tableRootId
  const isPlot = categoryOf(kind) === 'plotting' && kind !== 'table'
  const canDownload = isPlot || isTable
  const plotConfig: TilePlotConfig | undefined =
    categoryOf(kind) === 'plotting' && PLOT_CONFIG_KINDS.has(kind)
      ? {
          kind,
          config: cfg,
          update: patchConfig,
          edgeNodeId: node.id,
          selfId: child?.id ?? node.id
        }
      : undefined
  const hasSettings = canToggle || canOrient || !!plotConfig
  // The popovers open beside the tile: each open state holds the tile's box as the anchor.
  const tileRef = useRef<HTMLDivElement>(null)
  // What the plot shows lags what it's given. A condition switch or a re-run hands EVERY tile its
  // new selection / results at once, and rebuilding them all in one go froze the app for as long
  // as the whole tab took. So a tile takes the new ones on its own turn (the reveal queue, one
  // tile at a time, each drawn before the next, as on first mount), showing a spinner over the
  // old plot until then — tiles on screen first; one scrolled away (or in a hidden tab) in the
  // background once they're done, or straight away if it comes back into view first. Gene
  // highlighting and hover-focus don't come through here (they read the shared selection
  // directly), so they stay live on every tile.
  // The queue holds the next tile back until this one has drawn: every chart inside reports its
  // draws to this tracker (see tileDraw.ts).
  const [draw] = useState(createDrawTracker)
  useEffect(() => () => draw.disarm(), [draw])
  const near = useNearView(tileRef)
  const [applied, setApplied] = useState({ facetSel, results })
  const behind = applied.facetSel !== facetSel || applied.results !== results
  const revealApplied = useReveal(draw)
  // A plot with no chart to draw (not run yet, running, waiting its turn, failed) shows a line of
  // text: nothing to pace or veil, so it takes the new state at once — a spinner over "Not run
  // yet" read as a draw that never came.
  const runState = child ? (child.status ?? 'idle') : node.data.status
  const resultKey = plotResultKey(node.id, child?.id)
  const charted = !isPlot || (runState === 'done' && !!results[resultKey])
  const pendingDraw = behind && charted
  const firstDraw = pendingDraw && isPlot && !applied.results[resultKey]
  if (behind && !charted) setApplied({ facetSel, results })
  useEffect(() => {
    if (!behind || !charted) return
    return revealApplied(() => setApplied({ facetSel, results }), near)
  }, [behind, charted, near, facetSel, results, revealApplied])
  // The new selection / results committed (charts below have started their draws): see tileDraw.
  useEffect(() => draw.committed(), [applied, draw])
  const [settingsAt, setSettingsAt] = useState<Anchor | null>(null)
  // What the plot draws on each axis with no override (title + the range actually drawn). The
  // charts report it only while the settings window is open — it's just for its placeholders, so
  // a plot nobody is configuring never pays for the reporting.
  const [axisDefaults, setAxisDefaults] = useState<AxisDefaults>({})
  const axes = (cfg as { axes?: PlotAxes }).axes
  const legend = (cfg as LegendConfig).legend
  const axesCtx = useMemo(
    () => ({ axes, legend, ...(settingsAt ? { onDefaults: setAxisDefaults } : null) }),
    [axes, legend, settingsAt]
  )
  // The window opens BESIDE the tile (see TileDialog), so it anchors to the tile's box — falling
  // back to the button's own when the tile ref hasn't attached.
  const rectOf = (e: MouseEvent<HTMLButtonElement>): Anchor => {
    const r = e.currentTarget.getBoundingClientRect()
    const t = tileRef.current?.getBoundingClientRect()
    return t
      ? { top: t.top, bottom: t.bottom, left: t.left, right: t.right }
      : { top: r.top, bottom: r.bottom, left: r.left, right: r.right }
  }
  const {
    busy,
    copying,
    copied,
    saved,
    exported,
    downloadFormat,
    downloadDpi,
    tableFormat,
    copyFormat,
    copyDpi,
    canExportData,
    runCopy,
    runDownload,
    runDataExport
  } = useTileExports({
    node,
    child,
    edges,
    kind,
    label,
    cfg,
    isPlot,
    tableRootId,
    applied,
    bodyRef
  })
  // The categorical palette is read from a shared array (theme.CATEGORICAL) deep in the plot
  // builders; remounting the body on a change redraws every memoised plot in the new colours.
  const categorical = useAppSettings((s) => s.categorical)
  // …and the custom palettes: an edit to one redraws the plots drawing it.
  const customKey = useAppSettings((s) =>
    JSON.stringify([s.customSpectrum ?? null, s.customCategorical ?? null])
  )
  // …and the plot font (theme.plotFontCss, read the same way).
  const plotFont = useAppSettings((s) => s.plotFont)

  return (
    <div style={styles.tile} ref={tileRef} data-tour={isPlot ? 'plot' : undefined}>
      <div className="panel-drag" style={{ ...styles.head, cursor: editing ? 'grab' : 'default' }}>
        <span style={{ ...styles.dot, background: accentOf(categoryOf(kind)) }} />
        <span style={styles.title}>{label}</span>
        <div style={styles.controls} data-tour={isPlot ? 'plot-tools' : undefined}>
          {isPlot && (
            <button
              onClick={() => void runCopy()}
              disabled={busy}
              title={
                copying
                  ? 'Copying…'
                  : copied
                    ? copied.ok
                      ? 'Copied'
                      : `Copy failed — ${copied.why}`
                    : `Copy plot (${copyFormat.toUpperCase()}${copyFormat === 'png' ? `, ${copyDpi} dpi` : ''})`
              }
              aria-label="Copy plot"
              className="oe-tilebtn"
              data-tint={copied ? (copied.ok ? 'ok' : 'fail') : undefined}
              onMouseDown={noFocus}
              style={{
                ...styles.dlBtn,
                ...(copied ? (copied.ok ? styles.btnOk : styles.btnFail) : null)
              }}
            >
              {copying ? <IconSpin /> : copied?.ok ? <IconCheck /> : <IconCopy />}
            </button>
          )}
          {canDownload && (
            <button
              onClick={() => void runDownload()}
              disabled={busy}
              title={
                saved
                  ? saved.ok
                    ? 'Saved'
                    : `Download failed — ${saved.why}`
                  : isPlot
                    ? `Download plot (${downloadFormat.toUpperCase()}${downloadFormat === 'svg' ? '' : `, ${downloadDpi} dpi`})…`
                    : `Download table (${tableFormat.toUpperCase()})…`
              }
              aria-label="Download"
              className="oe-tilebtn"
              data-tint={saved ? (saved.ok ? 'ok' : 'fail') : undefined}
              onMouseDown={noFocus}
              style={{
                ...styles.dlBtn,
                ...(saved ? (saved.ok ? styles.btnOk : styles.btnFail) : null)
              }}
            >
              {/* The icon says what's saved: the arrow for a plot image, the file for data — the
                  same file as the Enrichment / STRING tiles' Export data button. */}
              {saved?.ok ? <IconCheck /> : isPlot ? <IconDownload /> : <IconData />}
            </button>
          )}
          {canExportData && (
            <button
              onClick={() => void runDataExport()}
              disabled={busy}
              title={
                exported
                  ? exported.ok
                    ? 'Saved'
                    : `Export failed — ${exported.why}`
                  : `Export data (${tableFormat.toUpperCase()}, every facet${kind === 'string' ? ' — nodes + edges' : ''})…`
              }
              aria-label="Export data"
              className="oe-tilebtn"
              data-tint={exported ? (exported.ok ? 'ok' : 'fail') : undefined}
              onMouseDown={noFocus}
              style={{
                ...styles.dlBtn,
                ...(exported ? (exported.ok ? styles.btnOk : styles.btnFail) : null)
              }}
            >
              {exported?.ok ? <IconCheck /> : <IconData />}
            </button>
          )}
          {hasSettings && (
            <button
              onClick={(e) => setSettingsAt(rectOf(e))}
              title="Panel settings…"
              aria-label="Panel settings"
              className="oe-tilebtn"
              onMouseDown={noFocus}
              style={styles.dlBtn}
            >
              <IconGear />
            </button>
          )}
        </div>
      </div>
      {settingsAt && (
        <PanelSettingsDialog
          title={label}
          anchor={settingsAt}
          canToggle={canToggle}
          selectedOnly={selectedOnly}
          onSelectedOnly={setSelectedOnly}
          canOrient={canOrient}
          orient={orient}
          // Flipping swaps which screen axis carries the genes, so the axis overrides travel with
          // their data — otherwise a gene-axis range would land on the level axis and break the
          // layout.
          onOrient={(o) =>
            patchConfig({ orient: o, axes: swapAxes((cfg as { axes?: PlotAxes }).axes) })
          }
          plotConfig={plotConfig}
          axisDefaults={axisDefaults}
          onClose={() => setSettingsAt(null)}
        />
      )}
      <PlotScroll style={styles.body} ref={bodyRef}>
        {
          // Built on screen first, then — in the background — the tiles further down the page.
          <DeferredMount urgent={near} draw={draw}>
            {/* The tile's axis overrides reach every PlotlyChart inside (faceted plots too). */}
            {firstDraw ? (
              <div role="status" style={styles.drawStatus}>
                <StatusIcon kind="progress" />
                Drawing plot…
              </div>
            ) : (
              <PlotAxesContext.Provider value={axesCtx}>
                {/* One tile that throws must not blank the whole Results page: it reports itself
                    in place, and the other tiles still draw. */}
                <PanelErrorBoundary
                  label={node.data.name ? `${node.data.name} · ${label}` : label}
                  nodeId={plotResultKey(node.id, child?.id)}
                  kind={child ? child.kind : node.data.kind}
                  resetKey={applied}
                >
                  <PlotBody
                    key={`${categorical}|${customKey}|${plotFont}`}
                    node={node}
                    edges={edges}
                    results={applied.results}
                    child={child}
                    selectedOnly={selectedOnly}
                    facetSel={applied.facetSel}
                  />
                </PanelErrorBoundary>
              </PlotAxesContext.Provider>
            )}
          </DeferredMount>
        }
        {/* Waiting its turn to show the new condition / results (see `applied`): the old plot
            dimmed, with a spinner, so it doesn't read as the new one. */}
        {pendingDraw && !firstDraw && <div style={styles.staleVeil} />}
        {pendingDraw && !firstDraw && near && <Spinner size={20} />}
      </PlotScroll>
    </div>
  )
})

const styles: Record<string, CSSProperties> = {
  tile: {
    display: 'flex',
    flexDirection: 'column',
    height: '100%',
    minHeight: 0,
    background: UI.panel,
    border: `1px solid ${UI.border}`,
    borderRadius: 8,
    overflow: 'hidden'
  },
  head: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '7px 10px',
    borderBottom: `1px solid ${UI.border}`,
    flex: '0 0 auto',
    background: UI.panelAlt
  },
  dot: { width: 8, height: 8, borderRadius: '50%', display: 'inline-block', flex: '0 0 auto' },
  title: { fontSize: 12, fontWeight: 700, color: UI.text },
  // Right-aligned control group: copy · download · settings (gear).
  controls: {
    marginLeft: 'auto',
    display: 'inline-flex',
    alignItems: 'center',
    gap: 3,
    flex: '0 0 auto'
  },
  // `.oe-tilebtn` (dashboard.css) adds hover/active feedback, no UA focus outline and a keyboard
  // focus-visible ring; the copy button's `data-tint` suspends hover while its feedback fill shows.
  dlBtn: TILE_BUTTON_STYLE,
  // Copy feedback: the button fills with the accent on success, the plotting-category red on
  // failure, for 1 s.
  // Written as the `border` shorthand, like dlBtn: a `borderColor` longhand on top would be
  // cleared to '' when the feedback ends (React leaves the unchanged shorthand alone), leaving the
  // border at currentColor — a stuck dark outline.
  btnOk: { background: UI.accent, color: UI.accentText, border: `1px solid ${UI.accent}` },
  btnFail: { background: '#e0678f', color: '#fff', border: '1px solid #e0678f' },
  // the plot's area: it scrolls (and fades) where the plot needs more room (PlotScroll)
  body: { flex: 1, minHeight: 0 },
  drawStatus: {
    position: 'absolute',
    inset: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    color: UI.textMuted
  },
  // Over a plot that's waiting to update: the panel colour, half see-through.
  staleVeil: {
    position: 'absolute',
    inset: 0,
    background: `color-mix(in srgb, ${UI.panel} 55%, transparent)`,
    pointerEvents: 'none'
  }
}
