/** The STRING network's figure, pure: the territory hulls, the edges (one trace per line width,
 *  scaled to the STRING score), the nodes (log₂FC colour, degree size, query / interactor
 *  outlines), the query genes' labels, and the geometry the hover highlight reads (HoverInfo less
 *  the legend's part). StringView memoises it on the model, theme, palette and outlines — never
 *  on the tile's width, so a resize hands the chart the same traces. */
import type { StringModel } from '../../ui/plot/stringModel'
import { tooltip } from '../../ui/plot/condTooltip'
import type { PlotLabel } from '../../ui/plot/PlotlyChart'
import { CATEGORICAL, PALETTES } from '../../ui/app/theme'
import type { ThemeMode } from '../../ui/app/useUiTheme'
import { AUTO } from '../../ui/color/ColorPicker'
import { EDGE_OPACITY, hexA, moduleKey } from './chrome'
import { convexHull, NODE_GAP, offsetHull } from './networkLayout'

/** The network's model (stringModel.ts) with its force layout. */
export type StringNetModel = StringModel & { pos: { x: number[]; y: number[] } }
/** The figure the view draws (networkFigure's). */
export type NetworkFigure = ReturnType<typeof networkFigure>

/** The network's traces, labels and hover geometry for `model`, in the `mode` theme's colours. */
export function networkFigure(
  model: StringNetModel,
  mode: ThemeMode,
  fcScale: [number, string][],
  qLine: number,
  qInk: string | undefined,
  iLine: number,
  iInk: string | undefined
) {
  const p = PALETTES[mode]
  const {
    vis,
    degree,
    eIdx,
    eScore,
    territoryGroups,
    moduleByNode,
    uniqByStringId,
    uniqByStringIdAll,
    pos
  } = model

  // Territories: a rounded outward offset (Minkowski sum with a disk) of each group's hull, so a
  // 2-node group reads as a capsule and a near-collinear group as a padded blob — both still
  // covering their nodes, instead of a degenerate sliver.
  const territoryTraces = territoryGroups
    .map((grp, ci) => {
      const hull = convexHull(grp.members.map((i) => [pos.x[i], pos.y[i]] as [number, number]))
      if (hull.length === 0) return null
      const ring = offsetHull(hull, NODE_GAP * 0.6)
      const color = CATEGORICAL[ci % CATEGORICAL.length]
      return {
        type: 'scatter',
        mode: 'lines',
        __oeNoLabel: true,
        x: ring.map((q) => q[0]),
        y: ring.map((q) => q[1]),
        fill: 'toself',
        fillcolor: hexA(color, 0.12),
        line: { color: hexA(color, 0.45), width: 1, shape: 'linear' },
        // Hovered as a whole, with no tooltip: its module's id (moduleKey) is the hover, which
        // lights the whole cluster (indexByFocus) and its chip; a click selects its genes, as
        // the chip does (PlotlyChart's pinIdsOf).
        hoveron: 'fills',
        hoverinfo: 'none',
        __oeId: moduleKey(ci)
      }
    })
    .filter(Boolean)

  // Edge thickness scales continuously with the STRING combined score (quantised into levels).
  const EDGE_MIN = 0.5
  const EDGE_MAX = 4
  const STEP = 0.25
  const widthOf = (s: number): number => {
    const w = EDGE_MIN + Math.max(0, Math.min(1, s)) * (EDGE_MAX - EDGE_MIN)
    return Math.round(w / STEP) * STEP
  }
  const byWidth = new Map<
    number,
    { x: (number | null)[]; y: (number | null)[]; pairs: [number, number][] }
  >()
  eIdx.forEach(([a, b], k) => {
    const w = widthOf(eScore[k] ?? 0)
    let g = byWidth.get(w)
    if (!g) byWidth.set(w, (g = { x: [], y: [], pairs: [] }))
    g.x.push(pos.x[a], pos.x[b], null)
    g.y.push(pos.y[a], pos.y[b], null)
    g.pairs.push([a, b])
  })
  const widthGroups = [...byWidth.entries()]
  const edgeTraces = widthGroups.map(([w, g]) => ({
    type: 'scatter',
    mode: 'lines',
    __oeNoLabel: true,
    x: g.x,
    y: g.y,
    hoverinfo: 'skip',
    opacity: EDGE_OPACITY,
    line: { color: p.textMuted, width: w }
  }))
  // Node-index pairs per edge trace (parallel to edgeTraces), so the imperative layer can re-trim
  // each edge back to the node rim as the axis scale changes (see onGraphMount → trimEdges).
  const edgeBuckets = widthGroups.map(([, g]) => g.pairs)

  const maxDeg = Math.max(1, ...degree)
  const sizeOf = (d: number): number => 10 + Math.pow(d / maxDeg, 3) * 20
  const maxAbs = Math.max(1e-9, ...vis.map((g) => Math.abs(g.log2FC)))
  // Shared id per node → its uniqID, so external selection/hover (which is uniqID-keyed) can find
  // it. Query genes resolve via the query map; an interactor node that is itself a comparison gene
  // resolves via the full annotation map (so it highlights when selected, not just query nodes).
  // Pure interactors (no uniqID) fall back to the node key (local-only linking).
  const focusId = vis.map(
    (n) =>
      (n.isQuery ? uniqByStringId.get(n.key) : undefined) ?? uniqByStringIdAll.get(n.key) ?? n.key
  )
  // Draw order: context (added) nodes first, then query genes — so query markers sit ON TOP.
  // `nodeOrder[traceIndex] = visIndex`, used to map a hovered point back to its logical node.
  const nodeOrder = [
    ...vis.map((_, i) => i).filter((i) => !vis[i].isQuery),
    ...vis.map((_, i) => i).filter((i) => vis[i].isQuery)
  ]
  const nodeTrace = {
    type: 'scatter',
    mode: 'markers',
    __oeNoLabel: true,
    // customdata = shared uniqID so the generic layer's click toggles selection and hover links to
    // the other views; __oeNoOverlay keeps that layer from dimming/emphasising the nodes, since
    // StringView draws its own hover/selection highlight imperatively (see onGraphMount).
    __oeNoOverlay: true,
    customdata: nodeOrder.map((i) => focusId[i]),
    x: nodeOrder.map((i) => pos.x[i]),
    y: nodeOrder.map((i) => pos.y[i]),
    text: nodeOrder.map((i) =>
      tooltip(
        {
          title: vis[i].name,
          values: [
            ['log₂FC', vis[i].isQuery ? vis[i].log2FC.toFixed(2) : '—'],
            ['links', degree[i]]
          ]
        },
        p.textMuted
      )
    ),
    hovertemplate: '%{text}<extra></extra>',
    marker: {
      size: nodeOrder.map((i) => sizeOf(degree[i])),
      // Fully opaque nodes at rest. Set explicitly because PlotlyChart's shared highlight layer
      // snapshots an unset marker.opacity as 0.85 (its dim/restore baseline), which would otherwise
      // leave the resting nodes faintly translucent.
      opacity: 1,
      color: nodeOrder.map((i) => vis[i].log2FC),
      colorscale: fcScale,
      cmid: 0,
      cmin: -maxAbs,
      cmax: maxAbs,
      // Differential (query) genes get a black outline; context genes a background one — unless
      // the config sets either.
      line: {
        width: nodeOrder.map((i) => (vis[i].isQuery ? qLine : iLine)),
        color: nodeOrder.map((i) =>
          vis[i].isQuery
            ? qInk && qInk !== AUTO
              ? qInk
              : '#000000'
            : iInk && iInk !== AUTO
              ? iInk
              : p.bg
        )
      },
      // two thirds of the plot's height, centred: clear of the corner notes above it
      colorbar: { title: { text: 'log₂FC', side: 'right' }, thickness: 12, len: 0.65 }
    }
  }

  // Density-managed labels for QUERY genes only — first-shell interactors are context and stay
  // unlabelled (their names appear on hover). PlotlyChart's collision layer places the highest-
  // priority ones that fit the CURRENT view (crowded labels hide; zooming in surfaces more).
  const labels: PlotLabel[] = vis
    .map((g, i) => ({ g, i }))
    .filter(({ g }) => g.isQuery)
    .map(({ g, i }) => ({
      x: pos.x[i],
      y: pos.y[i],
      text: g.name,
      priority: degree[i],
      // the node's shared id (as its hover and the highlight key it) so its label stays, bold,
      // while it's lit and the others hide (labelsInPlace)
      id: focusId[i],
      // marker radius (size is a diameter) + half the stroke, so the label clears large nodes.
      radius: sizeOf(degree[i]) / 2 + qLine / 2,
      // tight gap so the label hugs the node.
      margin: 1
    }))

  // Each module's genes (their shared ids), for a chip's click.
  const moduleIds = territoryGroups.map((grp) => [...new Set(grp.members.map((i) => focusId[i]))])

  // Data for the imperative neighbour-highlight on hover (see onGraphMount). The node trace is last;
  // edge traces sit between the territory traces and it.
  const adj: number[][] = vis.map(() => [])
  eIdx.forEach(([a, b]) => {
    adj[a].push(b)
    adj[b].push(a)
  })
  // Every node per shared id: a protein group's members are separate nodes but one gene, so they
  // highlight together.
  const indexByFocus = new Map<string, number[]>()
  focusId.forEach((f, i) => {
    const arr = indexByFocus.get(f)
    if (arr) arr.push(i)
    else indexByFocus.set(f, [i])
  })
  // …and a module's own id (its hull hovered) → every node of it
  territoryGroups.forEach((grp, ci) => indexByFocus.set(moduleKey(ci), grp.members))
  const hoverBase = {
    nodeIdx: territoryTraces.length + edgeTraces.length,
    edgeIdxs: edgeTraces.map((_, i) => territoryTraces.length + i),
    edgeBuckets,
    adj,
    x: pos.x,
    y: pos.y,
    color: vis.map((g) => g.log2FC),
    size: vis.map((_, i) => sizeOf(degree[i])),
    colorscale: fcScale,
    cmin: -maxAbs,
    cmax: maxAbs,
    hi: p.textMuted,
    // each node's name, and the ink it's named in while lit
    name: vis.map((g) => g.name),
    ink: p.text,
    focusId,
    indexByFocus,
    nodeOrder,
    moduleByNode
  }
  return {
    data: [...territoryTraces, ...edgeTraces, nodeTrace],
    nConnected: vis.length,
    labels,
    labelColor: p.textMuted,
    hoverBase,
    moduleIds
  }
}
