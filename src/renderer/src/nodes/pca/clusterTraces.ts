/** The cluster plot's simple-mode traces: each condition group's markers (every replicate, or
 *  one centroid) coloured by one condition, and the territory drawn under each group's points
 *  (hull or gaussian), kept behind the markers. */
import type { ClusterPoint } from '../../engine'
import type { ClusterStyle } from '../../graph/config/cluster'
import { AUTO } from '../../ui/color/ColorPicker'
import { condsOf } from '../../ui/plot/clusterPlan'
import { condTooltip, valueLine } from '../../ui/plot/condTooltip'
import { sampleKey, sampleMeta } from '../../ui/plot/sampleLink'
import { territoryRing, type TerritoryShape } from '../../ui/plot/territory'
import { type Palette, PALETTES, withAlpha } from '../../ui/app/theme'
import { DEFAULT_OUTLINE } from '../../ui/plot/pointStyle'

/** What marks the data: every replicate, or one centroid per condition. */
export type Mode = 'replicate' | 'centroid'
/** The region drawn under each condition's markers, or none. */
export type Territory = TerritoryShape | 'none'

/** Territory fills are pushed per group, so without this one group's fill can be drawn over
 *  another group's centroid. Plotly draws in trace order, so hoisting every fill to the front puts
 *  all territories behind all markers. */
export function territoriesBehind(
  traces: Array<Record<string, unknown>>
): Array<Record<string, unknown>> {
  return [...traces.filter((t) => t.fill != null), ...traces.filter((t) => t.fill == null)]
}

/** A colour group's territory: one region around its points — every replicate of its conditions,
 *  or their means — in `color`, tied to its legend entry `name`. Empty when they enclose no area
 *  (fewer than three points apart). */
export function territoryTrace(
  pts: ClusterPoint[],
  territory: TerritoryShape,
  color: string,
  name: string
): Array<Record<string, unknown>> {
  const ring = territoryRing(pts, territory)
  // A closed ring needs 3 corners + the repeat to enclose anything. Shorter than that (a
  // 2-replicate hull is a bare segment) there is no area, and with no stroke there would be nothing to
  // see — so skip it rather than push an invisible trace.
  if (!ring || ring.length < 4) return []
  return [
    {
      type: 'scatter',
      mode: 'lines',
      name,
      legendgroup: name,
      showlegend: false,
      // `toself` closes and fills the ring. No stroke: the region reads as a soft wash in the
      // group's colour, so width must be 0 — a scatter trace draws a line by default.
      fill: 'toself',
      fillcolor: withAlpha(color, 0.14),
      line: { width: 0 },
      x: ring.map((q) => q.x),
      y: ring.map((q) => q.y),
      // The fill must not answer hovers meant for the markers sitting on it.
      hoverinfo: 'skip',
      text: name,
      // stands for every condition in it: lit while any of them is hovered (see sampleLink)
      meta: sampleMeta([...new Set(pts.map((pt) => sampleKey(pt.meta)))])
    }
  ]
}

/** One legend group's markers — the replicates or the condition centroids — all colour `color`
 *  and tied to the legend entry `name`. Shared by simple and complex modes; territories are drawn
 *  apart, per condition (territoryTrace). */
export function condGroupTraces(
  pts: ClusterPoint[],
  color: string,
  name: string,
  display: Mode,
  p: Palette,
  hover: string,
  look: ClusterStyle,
  showlegend = true,
  showMarkers = true
): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = []
  // The conditions the tooltips list, in hierarchy order.
  const conds = condsOf(pts.map((pt) => pt.meta))
  const byCond = new Map<string, ClusterPoint[]>()
  for (const pt of pts) {
    let arr = byCond.get(pt.cond)
    if (!arr) {
      arr = []
      byCond.set(pt.cond, arr)
    }
    arr.push(pt)
  }
  // In arrow mode the connecting arrows replace the markers.
  if (!showMarkers) return out
  if (display === 'centroid') {
    const cx = [...byCond.values()].map((reps) => reps.reduce((s, r) => s + r.x, 0) / reps.length)
    const cy = [...byCond.values()].map((reps) => reps.reduce((s, r) => s + r.y, 0) / reps.length)
    // The condition's identity (without a replicate — the centroid stands for them all), and n.
    const labels = [...byCond.entries()].map(([cond, reps]) => {
      const ident = condTooltip(reps[0].meta, conds, p.textMuted, { rep: false })
      return `${ident || cond}<br>${valueLine('n', reps.length)}`
    })
    out.push({
      type: 'scatter',
      mode: 'markers',
      name,
      legendgroup: name,
      showlegend,
      x: cx,
      y: cy,
      text: labels,
      hovertemplate: hover,
      // a centroid stands for every replicate of its condition (see sampleLink)
      meta: sampleMeta([...byCond.values()].map((reps) => sampleKey(reps[0].meta))),
      marker: {
        color,
        size: look.centroidSize,
        opacity: look.centroidOpacity,
        line: { color: outlineInk(look, p), width: look.outlineWidth ?? DEFAULT_OUTLINE }
      }
    })
    return out
  }
  // 'replicate': every underlying data point, as its own marker.
  out.push({
    type: 'scatter',
    mode: 'markers',
    name,
    legendgroup: name,
    showlegend,
    x: pts.map((pt) => pt.x),
    y: pts.map((pt) => pt.y),
    text: pts.map((pt) => condTooltip(pt.meta, conds, p.textMuted) || pt.sample),
    hovertemplate: hover,
    meta: sampleMeta(pts.map((pt) => sampleKey(pt.meta, pt.meta.rep))),
    marker: {
      color,
      size: look.markerSize,
      opacity: look.markerOpacity,
      line: { color: outlineInk(look, p), width: look.outlineWidth ?? DEFAULT_OUTLINE }
    }
  })
  return out
}

/** The markers' outline colour: the one set, else the panel's (so a dot reads against its fill). */
const outlineInk = (look: ClusterStyle, p: (typeof PALETTES)[keyof typeof PALETTES]): string =>
  look.outlineColor !== AUTO ? look.outlineColor : p.panel
