/** Facet fan-out for batch export. A faceted plot (volcano/MA/DR/bubble/dumbbell/scatter)
 *  shows one context tuple at a time via tabs; export writes one file per tuple. This
 *  enumerates those tuples using the same engine helpers FacetedPlot uses, and turns the
 *  export into a flat list of render jobs (spec × facet × all/selected). No React imports. */
import type { Edge } from '@xyflow/react'

import { contextOf, contrastBarAxis, facetCompareRows, facetDims, facetPaired } from '../engine'
import type { ConditionKey, ContextRow } from '../engine'
import { type NodeKind, type NodeResult, numericOfResult } from '../graph/types'
import type { ExportSpec } from './specs'

/** Plot kinds wrapped in FacetedPlot (draw per context tuple); others render once. */
const FACETED_KINDS = new Set<NodeKind>([
  'volcano',
  'ma',
  'dr',
  'potency',
  'metrics',
  'variance',
  'interaction',
  'curveMad',
  'response',
  'bubble',
  'dumbbell',
  'scatter',
  // off a Contrast: a file per feature and context but its axis (off Clean data: one file)
  'geneBar'
])

export interface FacetView {
  /** forced FacetedPlot selection for this tuple ({} = the single, unfaceted view) */
  sel: Record<string, string>
  /** filename component identifying the facet (e.g. "cell-WT_dose-2.5"); '' when single */
  suffix: string
  /** the facet's condition values, in hierarchy order — what its file name reads (fileNames) */
  values: Array<{ dim: string; value: string | number }>
}

const SINGLE: FacetView[] = [{ sel: {}, suffix: '', values: [] }]

/** The facet tuples a plot spec expands into. Non-faceted plots (or ones with no context
 *  dims / a single tuple) return a single unlabelled view. */
export function facetViews(
  kind: NodeKind,
  config: unknown,
  upstream: NodeResult | undefined
): FacetView[] {
  if (!FACETED_KINDS.has(kind) || !upstream) return SINGLE
  // the context tuples (contextOf): what the facet helpers read, as FacetedPlot's tabs do — no
  // row built
  const rows: ContextRow[] | null =
    upstream.kind === 'compare'
      ? contextOf(upstream.cmp).rows
      : upstream.kind === 'contrast'
        ? contextOf(upstream.ctr).rows
        : null
  if (!rows) return SINGLE
  // DR/bubble — and a bar off a Contrast — consume one condition as their axis, so it isn't a
  // facet dimension (the bar's: the one it resolves to, none when its contexts are one).
  const barAxis =
    kind === 'geneBar'
      ? contrastBarAxis(rows, numericOfResult(upstream), (config as { axis?: ConditionKey }).axis)
      : undefined
  const exclude =
    kind === 'dr' || kind === 'bubble'
      ? [(config as { axis: ConditionKey }).axis]
      : barAxis
        ? [barAxis]
        : undefined
  const dims = facetDims(rows, exclude)
  if (dims.length === 0) return SINGLE
  // One-sided contrast tuples (outer-join rows with nothing to pair) are greyed out in the
  // tabs, so they get no file either — the plot would be empty.
  const groups = facetCompareRows(rows, dims, numericOfResult(upstream)).filter((g) =>
    facetPaired(g.rows)
  )
  if (groups.length <= 1) return SINGLE
  // Filename-safe token (the `comparison` value can hold spaces / "|").
  const safe = (v: string): string => v.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '')
  return groups.map((g) => {
    const sel: Record<string, string> = {}
    const parts: string[] = []
    for (const { dim, value } of g.values) {
      sel[dim] = String(value)
      parts.push(`${dim}-${safe(String(value))}`)
    }
    return { sel, suffix: parts.join('_'), values: g.values.map((v) => ({ ...v })) }
  })
}

/** One rasterise job: a spec rendered at a specific facet, all-genes or selected-only. */
export interface PlotJob {
  spec: ExportSpec
  selectedOnly: boolean
  facetSel: Record<string, string>
  suffix: string
  /** the facet's condition values (FacetView.values) */
  values: FacetView['values']
}

/**
 * Flatten specs into render jobs: one per (facet tuple) × (all-genes, and a selected-only
 * variant when genes are selected). This is the single source of truth for both the
 * exported files and the modal's file count.
 */
export function planPlotJobs(
  specs: ExportSpec[],
  edges: Edge[],
  results: Record<string, NodeResult>
): PlotJob[] {
  const jobs: PlotJob[] = []
  for (const spec of specs) {
    const upId = edges.find((e) => e.target === spec.node.id)?.source
    const upstream = upId ? results[upId] : undefined
    const kind = spec.child ? spec.child.kind : spec.node.data.kind
    const config = spec.child ? spec.child.config : spec.node.data.config
    for (const view of facetViews(kind, config, upstream)) {
      const base = { spec, facetSel: view.sel, suffix: view.suffix, values: view.values }
      jobs.push({ ...base, selectedOnly: false })
      if (spec.hasSelection) jobs.push({ ...base, selectedOnly: true })
    }
  }
  return jobs
}
