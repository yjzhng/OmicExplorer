/**
 * Batch plot export. Every plot in the app renders through PlotlyChart, and
 * `Plotly.toImage(gd)` rasterises just that graph div — so we can export a clean,
 * chrome-free image of any plot by mounting its dashboard body off-screen, waiting for
 * Plotly to draw, and snapshotting it. DPI is honoured via Plotly's `scale` (px = dpi/96).
 * Tables and empty ("connect a tile") plots produce no graph div and are skipped.
 *
 * PNG bytes go to the main process (`window.api.exportPlots`), which writes them — and,
 * for PDF, wraps each into a page sized to the plot's physical dimensions.
 */
import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import type { Edge } from '@xyflow/react'
import { PanelBody } from '../dashboard/PanelBody'
import { useGraph } from '../graph/store'
import { condUnitsFor } from '../graph/config/units'
import { isStep, type NodeResult } from '../graph/types'
import { plotLabel, stepTitle } from '../graph/registry'
import type { ConditionKey } from '../engine'
import { useSelection } from '../ui/plot/useSelection'
import { planPlotJobs } from './facets'
import { deriveTabs, tabTitles } from '../graph/results/groups'
import { pathSeg } from '../graph/project/diskNames'
import { exportPath } from './paths'
import { comparisonText, contextText, fileTitle, uniqueNames } from './fileNames'
import { collectSpecs, type ExportSpec } from './specs'
import { collectTableExports } from './tables'
import type { ExportItem, PngResult } from './plotCapture'
import { BASE_H, BASE_W, DPI_BASE, lightCapture } from './captureClone'
import { captureSvg, svgDataUrl, svgUrlToPng } from './captureSvg'

export { collectSpecs } from './specs'
export { collectTableExports } from './tables'
export { planPlotJobs } from './facets'

export interface ExportOptions {
  scope: 'all' | 'selection'
  structure: 'subfolder' | 'flat'
  includePlots: boolean
  includeTables: boolean
  plotFormat: 'png' | 'pdf'
  dpi: number
  tableFormat: 'csv' | 'xlsx'
  baseDir: string
}

export interface ExportSummary {
  dir: string
  written: number
  skipped: number
  errors: string[]
  total: number
}

type LiveGd = HTMLElement & { _fullLayout?: unknown; data?: unknown[] }

/** Resolve once Plotly has drawn a graph div inside `container` (null on timeout). */
function waitForPlot(container: HTMLElement, timeoutMs = 6000): Promise<LiveGd | null> {
  return new Promise((resolve) => {
    const start = performance.now()
    const tick = (): void => {
      const gd = container.querySelector('.js-plotly-plot') as LiveGd | null
      if (gd && gd._fullLayout && gd.data && gd.data.length) {
        // Let the initial draw settle one frame before snapshotting.
        requestAnimationFrame(() => resolve(gd))
        return
      }
      if (performance.now() - start > timeoutMs) {
        resolve(null)
        return
      }
      setTimeout(tick, 60)
    }
    tick()
  })
}

/**
 * Render one plot off-screen and return its PNG (base64, no data: prefix) and size — taller than
 * the export layout when a legend needed the room — or null
 * if it produced no plot (a table, or an empty "connect a tile" state).
 */
async function renderSpecToPng(
  spec: ExportSpec,
  edges: Edge[],
  results: Record<string, NodeResult>,
  dpi: number,
  selectedOnly = false,
  facetSel?: Record<string, string>
): Promise<PngResult | null> {
  const container = document.createElement('div')
  container.style.cssText = `position:fixed;left:-100000px;top:0;width:${BASE_W}px;height:${BASE_H}px;pointer-events:none;`
  document.body.appendChild(container)
  const root = createRoot(container)
  root.render(
    createElement(PanelBody, {
      node: spec.node,
      edges,
      results,
      child: spec.child,
      selectedOnly,
      facetSel
    })
  )
  try {
    const gd = await waitForPlot(container)
    if (!gd) return null
    // Exports are light-on-white like the per-tile capture, whatever theme the app is in.
    const cap = await lightCapture(gd, dpi, { w: BASE_W, h: BASE_H })
    try {
      const svgUrl = svgDataUrl(await captureSvg(cap, cap.w, cap.h))
      const scale = dpi / DPI_BASE
      const base64 = await svgUrlToPng(svgUrl, Math.round(cap.w * scale), Math.round(cap.h * scale))
      return { base64, widthIn: cap.w / DPI_BASE, heightIn: cap.h / DPI_BASE }
    } finally {
      cap.done()
    }
  } catch {
    return null
  } finally {
    root.unmount()
    container.remove()
  }
}

/**
 * Run a full export: rasterise the chosen plots (reporting progress) and/or serialise the
 * chosen tables, then hand both to the main process to write. Plot rendering is serial so
 * the UI can show progress and a huge dashboard doesn't spawn dozens of concurrent draws.
 */
export async function runExport(
  opts: ExportOptions,
  onProgress: (done: number, total: number) => void
): Promise<ExportSummary> {
  const { nodes, edges, results, canvasSelection } = useGraph.getState()
  const only = opts.scope === 'selection' ? new Set(canvasSelection) : undefined
  const hasSelection = useSelection.getState().pinnedIds.size > 0
  const specs = opts.includePlots ? collectSpecs(nodes, edges, results, only, hasSelection) : []
  const tables = opts.includeTables ? collectTableExports(nodes, edges, results, only) : []
  // Fan out: one job per (facet tuple) × (all-genes, and a selected-only variant when genes
  // are selected). A faceted plot thus exports every facet, not just the first.
  const jobs = planPlotJobs(specs, edges, results)
  const total = jobs.length + tables.length

  // One folder per processing step, named after it — the same output/ subfolders the tiles'
  // downloads use (graph/project/project/diskNames.ts); names are unique within the workflow.
  const rootIds = [...new Set([...specs.map((s) => s.rootId), ...tables.map((t) => t.key)])]
  const names = useGraph.getState().outputLayoutFor(rootIds)?.names ?? {}
  const folder = new Map(rootIds.map((id) => [id, names[id] ?? id]))
  // A plot goes one level deeper: its plot group's folder in its step's, named as its results tab
  // is (tabTitles) — `<step>/<plot group>`, or `<step>__<plot group>` when the export is flat.
  const tabs = deriveTabs(nodes, edges)
  const tabName = tabTitles(tabs, nodes)
  const plotFolder = (spec: ExportSpec): string => {
    const step = folder.get(spec.rootId) ?? 'export'
    const group = tabName.get(spec.node.id)
    if (!group) return step
    return opts.structure === 'subfolder'
      ? `${step}/${pathSeg(group)}`
      : `${step}__${pathSeg(group)}`
  }

  const errors: string[] = []
  let written = 0
  let skipped = 0
  let done = 0
  // Plots: render each job off-screen, then write in one batch. Selected-only variants are filed
  // under a `selected` subfolder; each facet tuple gets its own file (suffix names the facet).
  // Named as a tile's Download names it (export/fileNames.ts): the tab, the plot, then the facet —
  // its comparison (else the analysis's one) and condition values, with units.
  const fileBaseOf = (job: (typeof jobs)[number]): string => {
    const { spec } = job
    const kind = spec.child ? spec.child.kind : spec.node.data.kind
    const config = spec.child ? spec.child.config : spec.node.data.config
    const upId = edges.find((e) => e.target === spec.node.id)?.source
    const up = upId ? results[upId] : undefined
    const comparisons =
      up?.kind === 'compare'
        ? up.cmp.comparisons
        : up?.kind === 'contrast'
          ? up.ctr.comparisons
          : []
    const onView = job.values.find((v) => v.dim === 'comparison')?.value
    const comparison =
      onView != null ? String(onView) : comparisons.length === 1 ? comparisons[0] : null
    const context = job.values
      .filter((v) => v.dim !== 'comparison')
      .map((v) => ({ dim: v.dim as ConditionKey, value: v.value }))
    return fileTitle([
      tabName.get(spec.node.id),
      plotLabel(kind, config),
      comparison ? comparisonText(comparison) : null,
      contextText(context, condUnitsFor({ nodes, edges }, spec.node.id))
    ])
  }
  const plotItems: ExportItem[] = []
  for (const job of jobs) {
    const fold = plotFolder(job.spec)
    const fileBase = fileBaseOf(job)
    onProgress(done, total)
    const png = await renderSpecToPng(
      job.spec,
      edges,
      results,
      opts.dpi,
      job.selectedOnly,
      job.facetSel
    )
    done++
    if (png) {
      plotItems.push({
        relPath: exportPath(fold, fileBase, opts.structure, opts.plotFormat, job.selectedOnly),
        format: opts.plotFormat,
        ...png
      })
    } else {
      skipped++
    }
  }
  // Two plots read the same (two Volcanoes in one tab): " (2)" on the second.
  uniqueNames(plotItems.map((it) => it.relPath)).forEach((p, i) => (plotItems[i].relPath = p))
  if (plotItems.length) {
    // A failing IPC (e.g. a stale preload after HMR, so the handler is absent) must surface
    // as an error, never leave the caller awaiting forever.
    try {
      const res = await window.api.exportPlots({ baseDir: opts.baseDir, items: plotItems })
      written += res.written
      errors.push(...res.errors)
    } catch (e) {
      errors.push(`plots: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  // Tables: serialise (fast) and write in one batch.
  if (tables.length) {
    onProgress(done, total)
    // A step's table, named after the step: `Compare AU28 - Comparison table` (the step's own name
    // left out where it's just its kind's).
    const titleOf = (t: (typeof tables)[number]): string => {
      const n = nodes.find((x) => x.id === t.key)
      const step = n && isStep(n) ? stepTitle(n) : null
      const table = `${t.label} table`
      return fileTitle([step && step !== t.label ? step : null, table], 'Table')
    }
    const paths = uniqueNames(
      tables.map((t) =>
        exportPath(
          folder.get(t.key) ?? 'export',
          titleOf(t),
          opts.structure,
          opts.tableFormat,
          false
        )
      )
    )
    const tableItems = tables.map((t, i) => ({
      relPath: paths[i],
      sheetName: `${t.label} ${t.key}`,
      columns: t.columns,
      rows: t.rows
    }))
    try {
      if (typeof window.api.exportTables !== 'function') {
        throw new Error('table export unavailable — restart the app to load the update')
      }
      const res = await window.api.exportTables({
        baseDir: opts.baseDir,
        format: opts.tableFormat,
        items: tableItems
      })
      written += res.written
      errors.push(...res.errors)
    } catch (e) {
      errors.push(`tables: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  onProgress(total, total)
  return { dir: opts.baseDir, written, skipped, errors, total }
}
