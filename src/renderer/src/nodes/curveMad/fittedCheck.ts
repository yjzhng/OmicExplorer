/** The curve-fit QC's residual checks against the F-test's assumptions: residual against the
 *  fitted ratio (constant variance — fittedCheck) and a Q–Q plot of the per-curve standardised
 *  residuals (normal errors — normalityCheck). */
import { normalPpf, type ResidualPoint, type StoredScale, thinPoints } from '../../engine'
import type { PointStyle } from '../../graph/config/plotStyle'
import { tooltip, valueLine } from '../../ui/plot/condTooltip'
import { legendOn, resolveGroups } from '../../ui/plot/pointStyle'
import {
  axisBase,
  CATEGORICAL,
  guideLine,
  guideLook,
  guideShapes,
  plotBase
} from '../../ui/app/theme'
import {
  type Built,
  capShare,
  cmpLine,
  doseLabel,
  type DotPoint,
  fitSym,
  markColor,
  padded,
  type Palette,
  pointTrace
} from './residualPoints'

/** Residual against fitted ratio — the constant-variance check: a cloud whose spread widens with
 *  the fitted value says the error grows with the signal (expected on this linear ratio scale when
 *  noise is proportional), against the F-test's equal-variance assumption. The fitted ratio on a
 *  log₂ axis, as every ratio in the app; a running ±median |residual| over fitted-value bins (the
 *  guide-line style) traces the spread. */
export function fittedCheck(
  pts: ResidualPoint[][],
  comparisons: string[],
  axis: string,
  displayMap: Record<string, string>,
  p: Palette,
  style: PointStyle | undefined,
  yScale: 'fit' | 'range',
  maxPoints: number,
  sc: StoredScale
): Built {
  const many = comparisons.length > 1
  const groups = resolveGroups(style, 'curveMad')
  const data: Record<string, unknown>[] = []
  const xs: number[] = []
  // Every residual on show (thinned to `maxPoints`).
  const total = pts.reduce((n, ps) => n + ps.filter((q) => q.fitted > 0).length, 0)
  pts.forEach((ps, i) => {
    const usable = ps.filter((q) => q.fitted > 0)
    for (const key of ['control', 'dose'] as const) {
      const g = groups.get(key)!
      const sel = usable.filter((q) => (q.x == null) === (key === 'control'))
      if (!sel.length) continue
      const dots: DotPoint[] = sel.map((q) => ({
        x: Math.log2(q.fitted),
        y: q.residual,
        id: q.id,
        where: tooltip(
          {
            conds: [
              [axis, q.x == null ? 'control' : doseLabel(q.x, sc)],
              ...(q.rep == null ? [] : [['rep', q.rep] as [string, number]])
            ]
          },
          p.textMuted
        )
      }))
      for (const d of dots) xs.push(d.x)
      const drawn = thinPoints(dots, capShare(dots.length, total, maxPoints), (q) => Math.abs(q.y))
      data.push(
        pointTrace(
          drawn,
          g,
          markColor(style, g, i, many),
          many ? `${comparisons[i]} · ${g.name}` : g.name,
          {
            scope: 'fitted',
            hover: `<b>%{text}</b><br>%{hovertext}${cmpLine(comparisons, i, p)}<br>${valueLine('log₂ fitted', '%{x:.2f}')}<br>${valueLine('residual', '%{y:.3f}')}<extra></extra>`,
            displayMap,
            p
          }
        )
      )
    }
    // The spread's trend: ±median |residual| in 20 equal-count bins of the fitted value.
    const all = [...usable].sort((a, b) => a.fitted - b.fitted)
    const BINS = 20
    const bx: number[] = []
    const by: number[] = []
    for (let b = 0; b < BINS; b++) {
      const part = all.slice(
        Math.floor((all.length * b) / BINS),
        Math.floor((all.length * (b + 1)) / BINS)
      )
      if (part.length < 5) continue
      const a = part.map((q) => Math.abs(q.residual)).sort((x, y) => x - y)
      bx.push(part.reduce((s, q) => s + Math.log2(q.fitted), 0) / part.length)
      by.push(a[a.length >> 1])
    }
    // Drawn over the dots, so it must read against a dense cloud: solid, in the text colour (or the
    // comparison's), smoothed through the bins (spline) so it reads as a trend, not a zigzag.
    const ink = many ? CATEGORICAL[i % CATEGORICAL.length] : p.text
    for (const sign of [1, -1])
      data.push({
        type: 'scatter',
        mode: 'lines',
        name: 'median |residual|',
        showlegend: sign === 1 && i === 0,
        legendgroup: 'trend',
        x: bx,
        y: by.map((v) => sign * v),
        line: { color: ink, width: 2, shape: 'spline' },
        hovertemplate: tooltip(
          {
            values: [
              ['log₂ fitted', '%{x:.2f}'],
              ['median |residual|', '%{y:.3f}']
            ]
          },
          p.textMuted,
          { template: true }
        )
      })
  })
  const res = pts
    .flat()
    .filter((q) => q.fitted > 0)
    .map((q) => q.residual)
  const yRange = yScale === 'fit' ? fitSym(res) : padded(res)
  const xRange = padded(xs)
  return {
    data,
    layout: {
      ...plotBase(p),
      showlegend: legendOn(style),
      legend: { orientation: 'h', yanchor: 'bottom', y: 1.02, xanchor: 'center', x: 0.5 },
      xaxis: {
        ...axisBase(p),
        title: 'log₂ fitted ratio',
        zeroline: false,
        ...(xRange ? { range: xRange, autorange: false } : {})
      },
      yaxis: {
        ...axisBase(p),
        title: 'residual (ratio − fit)',
        zeroline: true,
        ...(yRange ? { range: yRange, autorange: false } : {})
      }
    }
  }
}

/** Normality — a Q–Q plot of the standardised residuals (each over its own curve's residual SD,
 *  so curves of every noise level pool) against the normal's quantiles: on the diagonal (the
 *  guide-line style) when the errors are normal, as the F-test assumes; tails bending away are
 *  heavier (outliers) or lighter than normal. Drawn at 400 quantiles, not every residual — so they
 *  carry no genes, and take the dosed group's look. */
export function normalityCheck(
  pts: ResidualPoint[][],
  comparisons: string[],
  p: Palette,
  style: PointStyle | undefined
): Built {
  const many = comparisons.length > 1
  const g = resolveGroups(style, 'curveMad').get('dose')!
  // the y = x reference: the plot's threshold lines (Axes and lines)
  const guide = guideLook(style)
  const K = 400
  const data: Record<string, unknown>[] = []
  const all: number[] = []
  pts.forEach((ps, i) => {
    const z = ps
      .map((q) => q.std)
      .filter(Number.isFinite)
      .sort((a, b) => a - b)
    if (z.length < 3) return
    const n = Math.min(K, z.length)
    const tx: number[] = []
    const ty: number[] = []
    for (let k = 0; k < n; k++) {
      const pr = (k + 0.5) / n
      const at = pr * (z.length - 1)
      const j = Math.floor(at)
      ty.push(z[j] + (z[Math.min(j + 1, z.length - 1)] - z[j]) * (at - j))
      tx.push(normalPpf(pr))
    }
    all.push(...tx, ...ty)
    data.push({
      type: 'scatter',
      mode: 'markers',
      name: many ? comparisons[i] : 'residuals',
      showlegend: g.legend,
      x: tx,
      y: ty,
      hovertemplate: tooltip(
        {
          conds: comparisons.length > 1 ? [['comparison', comparisons[i]]] : [],
          values: [
            ['normal quantile', '%{x:.2f}'],
            ['standardised residual', '%{y:.2f}']
          ]
        },
        p.textMuted,
        { template: true }
      ),
      marker: {
        color: markColor(style, g, i, many),
        size: g.size,
        opacity: g.opacity,
        line: { width: g.outline, color: g.outlineColor ?? p.text }
      }
    })
  })
  // One range for both axes, so the diagonal runs corner to corner at 45°.
  const r = padded(all)
  return {
    data,
    layout: {
      ...plotBase(p),
      showlegend: many && legendOn(style),
      legend: { orientation: 'h', yanchor: 'bottom', y: 1.02, xanchor: 'center', x: 0.5 },
      xaxis: {
        ...axisBase(p),
        title: 'normal quantile',
        zeroline: false,
        ...(r ? { range: r, autorange: false } : {})
      },
      yaxis: {
        ...axisBase(p),
        title: 'standardised residual',
        zeroline: false,
        ...(r ? { range: r, autorange: false } : {})
      },
      shapes: r
        ? guideShapes(
            [
              {
                type: 'line',
                xref: 'x',
                yref: 'y',
                x0: r[0],
                y0: r[0],
                x1: r[1],
                y1: r[1],
                line: guideLine(p, guide.width, guide.dash)
              }
            ],
            guide.show
          )
        : []
    }
  }
}
