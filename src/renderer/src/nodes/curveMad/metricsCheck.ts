/** The curve-fit QC's metrics check: the curves' metrics one against another (or one's
 *  distribution alone), each curve's dot coloured by its call. */
import {
  type CompareResultRow,
  curveIsFlat,
  curveMetrics,
  type FlatPotency,
  type ThresholdConfig
} from '../../engine'
import { CURVE_QC_METRIC_LABEL, type CurveQcAxis, type CurveQcMetric } from '../../graph/config/qc'
import type { EffectLabels } from '../../graph/config/compare'
import type { EffectColors, PointStyle } from '../../graph/config/plotStyle'
import { condLine, valueLine } from '../../ui/plot/condTooltip'
import { legendOn, type ResolvedGroup, resolveGroups } from '../../ui/plot/pointStyle'
import { axisBase, PLOT_TEXT, plotBase } from '../../ui/app/theme'
import { type Built, padded, type Palette } from './residualPoints'

/** One metric's distribution over the curves (the metrics check with the other axis none): a
 *  histogram along `along` — the metric's own axis — stacked by call, the groups sharing one set of
 *  bins; the other axis is the frequency (curves per bin). */
function metricDistribution(
  by: Record<'up' | 'down' | 'none', { x: number; y: number }[]>,
  groups: Map<string, ResolvedGroup>,
  along: 'x' | 'y',
  metric: CurveQcAxis,
  o: { style?: PointStyle; p: Palette }
): Built {
  const { p } = o
  const label = metric === 'none' ? '' : CURVE_QC_METRIC_LABEL[metric]
  const vals = (k: 'up' | 'down' | 'none'): number[] => by[k].map((q) => q[along])
  const all = [...vals('none'), ...vals('down'), ...vals('up')]
  let lo = Infinity
  let hi = -Infinity
  for (const v of all) {
    if (v < lo) lo = v
    if (v > hi) hi = v
  }
  // √n bins (10–50), over the values' span; one bin's width when they're all equal.
  const nBins = Math.min(50, Math.max(10, Math.ceil(Math.sqrt(all.length))))
  const size = hi > lo ? (hi - lo) / nBins : 1
  const bins = {
    start: hi > lo ? lo : lo - size / 2,
    end: hi > lo ? hi + size * 1e-9 : lo + size / 2,
    size
  }
  const count = along === 'x' ? 'y' : 'x'
  const data = (['none', 'down', 'up'] as const)
    .filter((k) => by[k].length)
    .map((k) => {
      const g = groups.get(k)!
      return {
        type: 'histogram',
        name: `${g.name} (${by[k].length})`,
        showlegend: true,
        [along]: vals(k),
        [`${along}bins`]: bins,
        autobin: false,
        orientation: along === 'x' ? 'v' : 'h',
        marker: { color: g.color, line: { width: 0.5, color: p.panel } },
        hovertemplate: `${valueLine(label, `%{${along}}`)}<br>${valueLine('frequency', `%{${count}}`)}<extra>${g.name}</extra>`
      }
    })
  const none = !all.length
  const metricAxis = {
    ...axisBase(p),
    title: label,
    zeroline: false,
    ...(none ? { showticklabels: false, showgrid: false } : null)
  }
  const countAxis = { ...axisBase(p), title: 'frequency', zeroline: false, rangemode: 'tozero' }
  return {
    data,
    layout: {
      ...plotBase(p),
      barmode: 'stack',
      bargap: 0.05,
      ...(none
        ? {
            annotations: [
              {
                text: `No curve here has ${label}.`,
                xref: 'paper',
                yref: 'paper',
                x: 0.5,
                y: 0.5,
                showarrow: false,
                font: { size: PLOT_TEXT.label, color: p.textMuted }
              }
            ]
          }
        : null),
      showlegend: legendOn(o.style),
      legend: { orientation: 'h', yanchor: 'bottom', y: 1.02, xanchor: 'center', x: 0.5 },
      xaxis: along === 'x' ? metricAxis : countAxis,
      yaxis: along === 'y' ? metricAxis : countAxis
    }
  }
}

/** The metrics only a curve with dose replicates has (curveLackOfFit). */
export const LOF_METRICS: ReadonlySet<CurveQcMetric> = new Set(['F_lof', 'pP_lof'])

/** The curves' metrics, one against another — each curve a dot, coloured by its call (as on the
 *  volcano), its gene in the hover and linked to the other plots' pins. Finds the curves a
 *  summary hides: a "hit" with a poor fit (low R², high RMSE), a midpoint at the edge of the
 *  tested doses, a plateau far from the control. Curves missing either metric are left out. With
 *  one axis none, the other metric's distribution instead (metricDistribution). */
export function metricsCheck(
  rows: CompareResultRow[],
  comparisons: string[],
  mx: CurveQcAxis,
  my: CurveQcAxis,
  o: {
    threshold?: ThresholdConfig
    doseScale: number
    /** how a flat curve's potency reads (unset: none) */
    flat?: FlatPotency
    displayMap: Record<string, string>
    style?: PointStyle
    effectLabels: EffectLabels
    effectColors?: EffectColors
    p: Palette
  }
): Built {
  const { p } = o
  const groups = resolveGroups(
    o.style,
    'potency',
    { up: o.effectLabels.up, down: o.effectLabels.down, none: o.effectLabels.none },
    o.effectColors
  )
  type Pt = { x: number; y: number; id: string; cmp: string }
  const by: Record<'up' | 'down' | 'none', Pt[]> = { up: [], down: [], none: [] }
  for (const r of rows) {
    if (!r.curve) continue
    const m: Record<string, number | null | undefined> = {
      ...curveMetrics(
        r.log2FC,
        r.curve,
        o.threshold,
        o.doseScale,
        curveIsFlat(r, o.threshold) ? (o.flat ?? 'na') : undefined
      ),
      log2FC: r.log2FC,
      pP: r.pP
    }
    // A none axis takes no metric: 0 stands in (unused).
    const x = mx === 'none' ? 0 : m[mx]
    const y = my === 'none' ? 0 : m[my]
    if (x == null || y == null || !Number.isFinite(x) || !Number.isFinite(y)) continue
    const eff = r.signf && (r.effect === 'up' || r.effect === 'down') ? r.effect : 'none'
    by[eff].push({ x, y, id: r.uniqID, cmp: r.comparison })
  }
  if (mx === 'none' || my === 'none')
    return metricDistribution(by, groups, mx === 'none' ? 'y' : 'x', mx === 'none' ? my : mx, o)
  const many = comparisons.length > 1
  const lx = CURVE_QC_METRIC_LABEL[mx]
  const ly = CURVE_QC_METRIC_LABEL[my]
  const data = (['none', 'down', 'up'] as const)
    .filter((k) => by[k].length)
    .map((k) => {
      const g = groups.get(k)!
      const pts = by[k]
      return {
        type: 'scatter',
        mode: 'markers',
        name: `${g.name} (${pts.length})`,
        showlegend: true,
        __oeEmph: g.highlight,
        x: pts.map((q) => q.x),
        y: pts.map((q) => q.y),
        text: pts.map((q) => o.displayMap[q.id] || q.id),
        customdata: pts.map((q) => q.id),
        hovertext: pts.map((q) =>
          many ? `<br>${condLine('comparison', q.cmp, p.textMuted)}` : ''
        ),
        hovertemplate: `<b>%{text}</b>%{hovertext}<br>${valueLine(lx, '%{x:.3g}')}<br>${valueLine(ly, '%{y:.3g}')}<extra></extra>`,
        marker: {
          color: g.color,
          size: g.size,
          opacity: g.opacity,
          line: { width: g.outline, color: g.outlineColor ?? p.text }
        }
      }
    })
  const all = [...by.none, ...by.down, ...by.up]
  const xr = padded(all.map((q) => q.x))
  const yr = padded(all.map((q) => q.y))
  // No curve has both metrics (e.g. lack of fit, without replicates): still the axes — their
  // titles pick the metrics — and why it's empty.
  const none = !all.length
  return {
    data,
    layout: {
      ...plotBase(p),
      ...(none
        ? {
            annotations: [
              {
                text: `No curve here has both ${lx} and ${ly}.`,
                xref: 'paper',
                yref: 'paper',
                x: 0.5,
                y: 0.5,
                showarrow: false,
                font: { size: PLOT_TEXT.label, color: p.textMuted }
              }
            ]
          }
        : null),
      showlegend: legendOn(o.style),
      legend: { orientation: 'h', yanchor: 'bottom', y: 1.02, xanchor: 'center', x: 0.5 },
      xaxis: {
        ...axisBase(p),
        title: lx,
        zeroline: false,
        ...(none ? { showticklabels: false, showgrid: false } : null),
        ...(xr ? { range: xr, autorange: false } : {})
      },
      yaxis: {
        ...axisBase(p),
        title: ly,
        zeroline: false,
        ...(none ? { showticklabels: false, showgrid: false } : null),
        ...(yr ? { range: yr, autorange: false } : {})
      }
    }
  }
}
