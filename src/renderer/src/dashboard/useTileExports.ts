/** A dashboard tile's header actions, with their busy state and 1 s button feedback: Copy (the
 *  live plot to the clipboard, in the app-wide copy format/DPI), Download (the plot or table on
 *  show, through the OS save window, named as the results page names it) and, for Enrichment /
 *  STRING, Export data (every facet's data as tables). */
import type { RefObject } from 'react'
import { useEffect, useRef, useState } from 'react'
import type { Edge } from '@xyflow/react'
import { type ConditionKey, contextOf, type ContextRow, facetDims } from '../engine'
import { copyGd, gdToExportItem } from '../export/plotCapture'
import { comparisonText, contextText, fileTitle } from '../export/fileNames'
import { exportPlotData, plotDataTarget } from '../export/plotData'
import { collectTableExports, sampleQcExport, stdMatrixExport } from '../export/tables'
import { deriveTabs, tabTitles } from '../graph/results/groups'
import { pathSeg } from '../graph/project/diskNames'
import { useGraph } from '../graph/store'
import { condUnitsFor } from '../graph/config/units'
import {
  type NodeKind,
  type NodeResult,
  numericOfResult,
  type PlotChild,
  plotResultKey,
  type StepNode
} from '../graph/types'
import { type TdrConfig, tdrPair } from '../graph/config/response'
import type { TableConfig } from '../graph/config/genePlots'
import { NOTICE_MS } from '../ui/app/theme'
import { useAppSettings } from '../ui/app/useAppSettings'
import { reportError } from '../shared/diagnostics'
import { EMPTY_SEL, resolveFacets } from './facet'
import { shownTableExport, tableOnShow } from './tableOnShow'

/** A button's feedback: success, failure (the reason goes in its tooltip), or none showing. */
export type Feedback = { ok: true } | { ok: false; why: string } | null

/** A plot group's downloads folder: `output/<step>/<plot group>` — the step it reads from, then the
 *  group's name as its results tab shows it (tabTitles). Null when there's no step folder. */
function plotGroupDir(nodeId: string, edges: Edge[]): string | null {
  const g = useGraph.getState()
  const tabs = deriveTabs(g.nodes, edges)
  const tab = tabs.find((t) => t.id === nodeId)
  if (!tab) return null
  const stepDir = g.outputDirFor(tab.rootId)
  const name = tabTitles(tabs, g.nodes).get(nodeId)
  return stepDir && name ? `${stepDir}/${pathSeg(name)}` : stepDir
}

/** The tile's copy / download / data-export actions (see PanelTile's header buttons). `applied` is
 *  the selection and results the plot currently shows; `bodyRef` holds its live graph div. */
export function useTileExports({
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
}: {
  node: StepNode
  child: PlotChild | undefined
  edges: Edge[]
  kind: NodeKind
  label: string
  cfg: unknown
  isPlot: boolean
  tableRootId: string | undefined
  applied: { facetSel: Record<string, string> | undefined; results: Record<string, NodeResult> }
  bodyRef: RefObject<HTMLDivElement | null>
}) {
  const [busy, setBusy] = useState(false)
  // A copy takes seconds (a 3-D scene's vector overlay, the PDF): its button spins meanwhile.
  const [copying, setCopying] = useState(false)
  // Button feedback for 1 s: accent fill + a tick on success, red fill (reason in the tooltip) on
  // failure — for Copy and for Download (whose only UI is the OS save window).
  const [copied, setCopied] = useState<Feedback>(null)
  const [saved, setSaved] = useState<Feedback>(null)
  const [exported, setExported] = useState<Feedback>(null)
  const copiedTimer = useRef<number | undefined>(undefined)
  const savedTimer = useRef<number | undefined>(undefined)
  const exportedTimer = useRef<number | undefined>(undefined)
  useEffect(
    () => () => {
      window.clearTimeout(copiedTimer.current)
      window.clearTimeout(savedTimer.current)
      window.clearTimeout(exportedTimer.current)
    },
    []
  )
  const downloadFormat = useAppSettings((s) => s.downloadFormat)
  const downloadDpi = useAppSettings((s) => s.downloadDpi)
  const tableFormat = useAppSettings((s) => s.tableFormat)
  const copyFormat = useAppSettings((s) => s.copyFormat)
  const copyDpi = useAppSettings((s) => s.copyDpi)

  const liveGd = (): Element | null => bodyRef.current?.querySelector('.js-plotly-plot') ?? null

  async function runCopy(): Promise<void> {
    if (busy) return
    const gd = liveGd()
    setBusy(true)
    setCopying(true)
    let outcome: NonNullable<typeof copied> = { ok: false, why: 'the plot has not drawn yet' }
    try {
      if (gd) {
        // Paint the spinner before the copy's synchronous work takes the main thread.
        await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)))
        await copyGd(gd, copyFormat, copyDpi)
        outcome = { ok: true }
      }
    } catch (e) {
      outcome = { ok: false, why: e instanceof Error ? e.message : String(e) }
      reportError(e, { where: 'copy-plot', nodeId: node.id })
    } finally {
      setBusy(false)
      setCopying(false)
      setCopied(outcome)
      window.clearTimeout(copiedTimer.current)
      copiedTimer.current = window.setTimeout(() => setCopied(null), NOTICE_MS.done)
    }
  }

  /** What this plot is showing, for its file name: the comparison on view (a multi-comparison
   *  tile's `comparison` switch, else the analysis's single comparison) and the condition values
   *  on show, in hierarchy order. The shared facet selection is resolved exactly as FacetedPlot
   *  resolves it, with the dims a plot consumes as an axis left out (DR/bubble axis; TDR's dose ×
   *  time). */
  function viewed(): {
    comparison: string | null
    context: Array<{ dim: ConditionKey; value: string | number }>
  } {
    const upId = edges.find((e) => e.target === node.id)?.source
    const up = upId ? applied.results[upId] : undefined
    // its context tuples (contextIndex.ts): the facet resolves over them without building rows
    const rows: ContextRow[] | null =
      up?.kind === 'compare'
        ? contextOf(up.cmp).rows
        : up?.kind === 'contrast'
          ? contextOf(up.ctr).rows
          : null
    const comparisons =
      up?.kind === 'compare'
        ? up.cmp.comparisons
        : up?.kind === 'contrast'
          ? up.ctr.comparisons
          : []
    if (!rows) return { comparison: null, context: [] }
    const exclude: ConditionKey[] | undefined =
      kind === 'dr' || kind === 'bubble'
        ? [(cfg as { axis: ConditionKey }).axis]
        : kind === 'tdr'
          ? tdrPair(cfg as TdrConfig)
          : undefined
    const dims = facetDims(rows, exclude)
    const bars = dims.length
      ? resolveFacets(rows, dims, applied.facetSel ?? EMPTY_SEL, numericOfResult(up)).bars
      : []
    const context = bars
      .filter((b) => b.dim !== 'comparison')
      // Bare values in hierarchy order (cell, cmpd, dose, time, then any custom condition) — the
      // order says which is which. `facetDims` already returns them in that order, so no re-sort:
      // a fixed key list would put an unlisted custom condition first instead of last.
      .map((b) => ({ dim: b.dim as ConditionKey, value: b.value }))
    const onView = bars.find((b) => b.dim === 'comparison')?.value
    const comparison =
      onView != null ? String(onView) : comparisons.length === 1 ? comparisons[0] : null
    return { comparison, context }
  }

  /** The table on show, for its file name: a Clean data table by its view (matrix, long rows or
   *  sample QC), else the step's table. */
  function tableTitle(): string {
    // the table by the view on show (tableOnShow), else by the tile's setting
    const onShow = tableOnShow(plotResultKey(node.id, child?.id))
    if (onShow?.name) return onShow.name
    const up = tableRootId ? applied.results[tableRootId] : undefined
    if (up?.kind === 'standardize') {
      const view = (cfg as TableConfig).view ?? 'matrix'
      return view === 'qc'
        ? 'Sample QC'
        : view === 'long'
          ? 'Clean data (long)'
          : 'Clean data matrix'
    }
    return up?.kind === 'contrast' ? 'Contrast table' : 'Comparison table'
  }

  /** Download straight to the OS save window in the app-wide default format/DPI (Settings →
   *  Plots) — no window of its own. A failure tints the button and puts the reason in its tip. */
  async function runDownload(): Promise<void> {
    if (busy) return
    const fail = (why: string): void => {
      reportError(why, { where: 'download-plot', nodeId: node.id })
      setSaved({ ok: false, why })
      window.clearTimeout(savedTimer.current)
      savedTimer.current = window.setTimeout(() => setSaved(null), NOTICE_MS.warn)
    }
    // File names read as the results page does (export/fileNames.ts): the tab, the plot, then
    // what's on show — `AU28 r3 - Volcano - AU-28 vs DMSO - 0.16 µM, 72 h`; a table, the tab and
    // the table on show — `AU28 r3 - Clean data matrix`.
    const g0 = useGraph.getState()
    const tab = tabTitles(deriveTabs(g0.nodes, edges), g0.nodes).get(node.id)
    const base = isPlot
      ? ((): string => {
          const v = viewed()
          return fileTitle([
            tab,
            label,
            v.comparison ? comparisonText(v.comparison) : null,
            contextText(v.context, condUnitsFor({ nodes: g0.nodes, edges }, node.id))
          ])
        })()
      : fileTitle([tab, tableTitle()], 'Table')
    const fmt = isPlot ? downloadFormat : tableFormat
    const dpi = downloadDpi
    // Native save-as: the OS window names the file and picks its folder. It opens in the workflow's
    // output/ subfolder for this tile's processing step (graph/project/project/diskNames.ts) — a plot's in its plot
    // group's own folder there (plotGroupDir); a table's in the step's.
    const g = useGraph.getState()
    // …unless the data folder was deleted meanwhile: then the window opens wherever the OS picks,
    // rather than quietly recreating the folder, and the chip is flagged.
    const dataThere = !!g.dataDir && (await window.api.pathExists(g.dataDir)).dir
    if (g.dataDir && !dataThere) void g.refreshDataFiles()
    const dir = !dataThere
      ? null
      : tableRootId
        ? g.outputDirFor(tableRootId)
        : plotGroupDir(node.id, edges)
    const typeName = {
      svg: 'SVG image',
      png: 'PNG image',
      pdf: 'PDF document',
      csv: 'CSV table',
      xlsx: 'Excel workbook'
    }[fmt]
    let path: string | null
    try {
      path = await window.api.pickSavePath({
        defaultPath: dir ? `${dir}/${base}.${fmt}` : `${base}.${fmt}`,
        ext: fmt,
        typeName
      })
    } catch (e) {
      fail(e instanceof Error ? e.message : String(e))
      return
    }
    if (!path) return // cancelled
    const cut = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
    const baseDir = path.slice(0, cut)
    const fileName = path.slice(cut + 1)
    setBusy(true)
    try {
      let written = 0
      let errors: string[] = []
      if (isPlot) {
        const gd = liveGd()
        if (!gd) {
          fail('this panel has no plot drawn yet')
          return
        }
        const item = await gdToExportItem(gd, fileName, fmt as 'png' | 'pdf' | 'svg', dpi)
        const res = await window.api.exportPlots({ baseDir, items: [item] })
        written = res.written
        errors = res.errors
      } else {
        const [t0] = collectTableExports(
          useGraph.getState().nodes,
          edges,
          applied.results,
          new Set([tableRootId!])
        )
        // A Clean data table saves the view on show: its matrix (gene × sample), its long rows, or
        // its QC (one row per sample).
        const up = applied.results[tableRootId!]
        const view = (cfg as TableConfig).view ?? 'matrix'
        // A table saves what it shows: its view (matrix, long or QC), the columns as headed on
        // screen (a numeric condition's with its unit), a matrix's "Show" field (tableOnShow).
        const onShow = tableOnShow(plotResultKey(node.id, child?.id))
        const t = onShow
          ? { label: t0?.label ?? 'Table', key: t0?.key ?? '', ...shownTableExport(onShow) }
          : t0 && kind === 'table' && up?.kind === 'standardize' && view !== 'long'
            ? view === 'qc'
              ? { ...t0, label: 'Sample QC', ...sampleQcExport(up) }
              : { ...t0, ...stdMatrixExport(up) }
            : t0
        if (t) {
          const res = await window.api.exportTables({
            baseDir,
            format: fmt as 'csv' | 'xlsx',
            items: [
              {
                relPath: fileName,
                sheetName: `${t.label} ${t.key}`,
                columns: t.columns,
                rows: t.rows
              }
            ]
          })
          written = res.written
          errors = res.errors
        }
      }
      if (written > 0) {
        setSaved({ ok: true })
        window.clearTimeout(savedTimer.current)
        savedTimer.current = window.setTimeout(() => setSaved(null), NOTICE_MS.done)
      } else fail(errors[0] ?? 'nothing was written')
    } catch (e) {
      fail(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  /** Enrichment / STRING: save the plot's data — every facet, not just the one drawn — as tables,
   *  through the OS save window (export/plotData.ts), named as Download names a plot (its tab,
   *  then the plot). STRING writes `<name> - nodes` and `<name> - edges`. Opens in the step's
   *  output/ folder, like Download. */
  const canExportData = kind === 'enrich' || kind === 'string'
  async function runDataExport(): Promise<void> {
    if (busy) return
    const flash = (fb: Feedback, ms: number): void => {
      setExported(fb)
      window.clearTimeout(exportedTimer.current)
      exportedTimer.current = window.setTimeout(() => setExported(null), ms)
    }
    const fail = (why: string): void => {
      reportError(why, { where: 'export-data', nodeId: node.id })
      flash({ ok: false, why }, 3000)
    }
    const found = plotDataTarget(node.id, child?.id)
    if ('error' in found) return fail(found.error)
    const { target } = found
    const g = useGraph.getState()
    // As Download: the step's output/ folder, unless the data folder was deleted meanwhile.
    const dataThere = !!g.dataDir && (await window.api.pathExists(g.dataDir)).dir
    if (g.dataDir && !dataThere) void g.refreshDataFiles()
    const dir = dataThere
      ? (plotGroupDir(node.id, edges) ?? g.outputDirFor(target.upstreamId))
      : null
    const fmt = tableFormat
    const tab = tabTitles(deriveTabs(g.nodes, edges), g.nodes).get(node.id)
    const stem = tab ? fileTitle([tab, label]) : target.stem
    let path: string | null
    try {
      path = await window.api.pickSavePath({
        defaultPath: dir ? `${dir}/${stem}.${fmt}` : `${stem}.${fmt}`,
        ext: fmt,
        typeName: fmt === 'xlsx' ? 'Excel workbook' : 'CSV table'
      })
    } catch (e) {
      return fail(e instanceof Error ? e.message : String(e))
    }
    if (!path) return // cancelled
    setBusy(true)
    try {
      const res = await exportPlotData(target, path, fmt)
      if (res.written > 0 && res.errors.length === 0) flash({ ok: true }, 1000)
      else fail(res.errors[0] ?? 'nothing was written')
    } catch (e) {
      fail(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return {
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
  }
}
