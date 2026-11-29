/** The curve-fit QC's by-dose and by-sample checks, after CurveCurator's MAD analysis: at each
 *  dose (the control first), every protein's residual from its own curve's fit, as violins with
 *  their quartile boxes and the most extreme residuals as dots — or every residual as a dot. */
import { curveResidualMad, distShape, type StoredScale, thinPoints, VIOLIN_CAP } from '../../engine'
import type { ResidualCheck } from '../../graph/config/qc'
import type { PointStyle } from '../../graph/config/plotStyle'
import { tooltip, valueLine } from '../../ui/plot/condTooltip'
import { legendOn, resolveGroups } from '../../ui/plot/pointStyle'
import { axisBase, CATEGORICAL, guideLine, PLOT_TEXT, plotBase } from '../../ui/app/theme'
import {
  type Built,
  capShare,
  cmpLine,
  doseLabel,
  type DotPoint,
  type Palette,
  pointTrace
} from './residualPoints'

/** The share of each dose's residuals marked as outlier dots: the most extreme by |residual|
 *  (at least one per dose). */
const OUTLIER_SHARE = 0.0005

/** A colour at an alpha, for a violin's fill (a #rrggbb colour; anything else as it is). */
const withAlpha = (c: string, a: number): string =>
  /^#[0-9a-f]{6}$/i.test(c)
    ? `${c}${Math.round(a * 255)
        .toString(16)
        .padStart(2, '0')}`
    : c

/** By dose (each dose's replicates pooled) or by sample (one group per dose × replicate): each
 *  group's residuals as a violin with its quartile box and outlier dots, or every residual as a dot
 *  under its quartile box — side by side per comparison. `perCmp`: each comparison's groups
 *  (curveResidualMad). */
export function doseCheck(
  perCmp: ReturnType<typeof curveResidualMad>[],
  comparisons: string[],
  o: {
    check: ResidualCheck
    axis: string
    sc: StoredScale
    unit: string | undefined
    title: string | undefined
    displayMap: Record<string, string>
    style: PointStyle | undefined
    show: 'violin' | 'dot'
    yScale: 'fit' | 'range'
    maxPoints: number
    p: Palette
  }
): Built {
  const { check, axis, sc, unit, title, displayMap, style, show, yScale, maxPoints, p } = o
  const cat = (x: number | null): string => (x == null ? 'control' : doseLabel(x, sc))
  // A group's category: its dose, and its replicate when split by sample.
  const lab = (d: { x: number | null; rep: number | null }): string =>
    d.rep == null ? cat(d.x) : `${cat(d.x)} r${d.rep}`
  const many = comparisons.length > 1
  const groups = resolveGroups(style, 'curveMad')
  const traces: Record<string, unknown>[] = []
  const shapes: Record<string, unknown>[] = []
  // Every residual on show (dot mode thins them to `maxPoints`).
  const totalRes = perCmp.flat().reduce((n, d) => n + d.residuals.length, 0)
  // Dot mode: every residual as a dot on a numeric x (the plots' shared point trace — gene
  // hover, pins and highlight as on the volcano or MA), each dose's dots spread across its slot
  // (one slot per comparison), its quartile box drawn over them.
  const dots = show === 'dot'
  // Every group any comparison has, in order (the control first; by sample, replicates within).
  const ord = (a: number | null, b: number | null): number =>
    a === b ? 0 : a == null ? -1 : b == null ? 1 : a - b
  const cats = [
    ...new Set(
      perCmp
        .flat()
        .sort((a, b) => ord(a.x, b.x) || ord(a.rep, b.rep))
        .map(lab)
    )
  ]
  const catIdx = new Map(cats.map((c, k) => [c, k]))
  const SLOT = 0.9 / comparisons.length
  const slotMid = (c: string, i: number): number => (catIdx.get(c) ?? 0) - 0.45 + SLOT * (i + 0.5)
  // A fixed spread per residual (a seeded generator), so the dots stay put across redraws.
  let seed = 1
  const jitter = (): number => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647 - 0.5
  }
  perCmp.forEach((m, i) => {
    for (const key of ['control', 'dose'] as const) {
      const g = groups.get(key)!
      // Several comparisons: each its own colour, unless the group's colour was set.
      const color =
        many && !style?.groups?.[key]?.color ? CATEGORICAL[i % CATEGORICAL.length] : g.color
      if (dots) {
        const pts: DotPoint[] = []
        for (const d of m) {
          if ((d.x == null) !== (key === 'control')) continue
          const c = cat(d.x)
          const mid = slotMid(lab(d), i)
          d.residuals.forEach((r, j) => {
            const rep = d.reps[j]
            pts.push({
              x: mid + jitter() * SLOT * 0.8,
              y: r,
              id: d.ids[j],
              where: tooltip(
                {
                  conds: [[axis, c], ...(rep == null ? [] : [['rep', rep] as [string, number]])]
                },
                p.textMuted
              )
            })
          })
          // the quartile box over the dots, and its median (layout shapes, over the SVG dots)
          const half = SLOT * 0.3
          const edge = { ...guideLine(p, 1.5), dash: 'solid' }
          const box = { xref: 'x', yref: 'y', layer: 'above', line: edge }
          shapes.push(
            { ...box, type: 'rect', x0: mid - half, x1: mid + half, y0: d.q1, y1: d.q3 },
            { ...box, type: 'line', x0: mid - half, x1: mid + half, y0: d.median, y1: d.median }
          )
        }
        if (!pts.length) continue
        const drawn = thinPoints(pts, capShare(pts.length, totalRes, maxPoints), (q) =>
          Math.abs(q.y)
        )
        traces.push(
          pointTrace(drawn, g, color, many ? `${comparisons[i]} · ${g.name}` : g.name, {
            scope: `dot-${check}`,
            legendgroup: `${i}|${key}`,
            hover: `<b>%{text}</b><br>%{hovertext}${cmpLine(comparisons, i, p)}<br>${valueLine('residual', '%{y:.3f}')}<extra></extra>`,
            displayMap,
            p
          })
        )
        continue
      }
      const x: string[] = []
      const y: number[] = []
      // each dose's residuals, as its own violin's — past VIOLIN_CAP of them (below)
      const perDose: Array<{ x: string; y: number[] }> = []
      // The outlier dots: each dose's most extreme residuals.
      const ox: string[] = []
      const oy: number[] = []
      const ids: Array<string | undefined> = []
      const text: string[] = []
      const where: string[] = []
      for (const d of m) {
        if ((d.x == null) !== (key === 'control')) continue
        const c = cat(d.x)
        for (const r of d.residuals) {
          x.push(lab(d))
          y.push(r)
        }
        perDose.push({ x: lab(d), y: d.residuals })
        const n = Math.max(1, Math.round(d.residuals.length * OUTLIER_SHARE))
        const top = d.residuals
          .map((r, j) => j)
          .sort((a, b) => Math.abs(d.residuals[b]) - Math.abs(d.residuals[a]))
          .slice(0, n)
        for (const j of top) {
          ox.push(lab(d))
          oy.push(d.residuals[j])
          const id = d.ids[j]
          ids.push(id)
          text.push((id && displayMap[id]) || id || '')
          const rep = d.reps[j]
          where.push(
            tooltip(
              { conds: [[axis, c], ...(rep == null ? [] : [['rep', rep] as [string, number]])] },
              p.textMuted
            )
          )
        }
      }
      if (!y.length) continue
      const violin = {
        type: 'violin',
        name: many ? `${comparisons[i]} · ${g.name}` : g.name,
        showlegend: g.legend,
        legendgroup: `${i}|${key}`,
        // Side by side per comparison at each dose (violinmode 'group' below).
        offsetgroup: many ? comparisons[i] : undefined,
        // Every residual shapes the violin; the outlier dots are their own trace below.
        points: false,
        spanmode: 'hard',
        // Its own box has whiskers Plotly can't hide — the quartile box is drawn below instead.
        box: { visible: false },
        width: 0.9,
        meanline: { visible: false },
        line: { color, width: 1 },
        fillcolor: withAlpha(color, 0.35),
        hoveron: 'violins'
      }
      // Every residual shapes the violin. Past VIOLIN_CAP at a dose, a violin per dose, each drawn
      // from its residuals' quantiles with the bandwidth for all of them (engine/plot/distShape) — the
      // same shapes, without Plotly smoothing every residual at each draw; one legend entry still.
      if (perDose.every((d) => d.y.length <= VIOLIN_CAP)) traces.push({ ...violin, x, y })
      else
        perDose.forEach((d, k) => {
          const sh = d.y.length > VIOLIN_CAP ? distShape(d.y) : null
          const ys = sh ? sh.sample : d.y
          traces.push({
            ...violin,
            showlegend: k === 0 && violin.showlegend,
            x: ys.map(() => d.x),
            y: ys,
            ...(sh ? { bandwidth: sh.bandwidth } : null)
          })
        })
      // The median and quartiles: a narrow box, no whiskers (precomputed — no raw values again).
      const qs = m.filter((d) => (d.x == null) === (key === 'control'))
      traces.push({
        type: 'box',
        name: `${many ? `${comparisons[i]} · ` : ''}${g.name} quartiles`,
        showlegend: false,
        legendgroup: `${i}|${key}`,
        offsetgroup: many ? comparisons[i] : undefined,
        x: qs.map(lab),
        q1: qs.map((d) => d.q1),
        median: qs.map((d) => d.median),
        q3: qs.map((d) => d.q3),
        lowerfence: qs.map((d) => d.q1),
        upperfence: qs.map((d) => d.q3),
        showwhiskers: false,
        boxpoints: false,
        width: 0.12,
        fillcolor: p.panel,
        line: { color, width: 1 },
        hoverinfo: 'y'
      })
      traces.push({
        type: 'scatter',
        mode: 'markers',
        name: `${many ? `${comparisons[i]} · ` : ''}${g.name} outliers`,
        showlegend: false,
        legendgroup: `${i}|${key}`,
        // Over its violin (scattermode 'group' lines it up with the violins' offsets).
        offsetgroup: many ? comparisons[i] : undefined,
        x: ox,
        y: oy,
        text,
        hovertext: where,
        customdata: ids,
        hovertemplate: `<b>%{text}</b><br>%{hovertext}${cmpLine(comparisons, i, p)}<br>${valueLine('residual', '%{y:.3f}')}<extra></extra>`,
        marker: {
          color,
          size: g.size,
          opacity: g.opacity,
          line: { width: g.outline, color: g.outlineColor ?? p.text }
        }
      })
    }
  })
  // Fitted: symmetric about zero, out to where 99.9% of all residuals (every dose and comparison)
  // fall by size — |residual|'s 99.9th percentile, padded a little; the rarest extremes past it are
  // clipped from view, so they don't flatten the violins.
  let fitRange: [number, number] | undefined
  if (yScale === 'fit') {
    const abs = perCmp.flatMap((m) => m.flatMap((d) => d.residuals.map(Math.abs)))
    abs.sort((x, y) => x - y)
    if (abs.length) {
      const at = (abs.length - 1) * 0.999
      const lo = Math.floor(at)
      const q = abs[lo] + (abs[Math.min(lo + 1, abs.length - 1)] - abs[lo]) * (at - lo)
      const a = (q || abs[abs.length - 1] || 0.05) * 1.05
      fitRange = [-a, a]
    }
  }
  const lay: Record<string, unknown> = {
    ...plotBase(p),
    violinmode: many ? 'group' : 'overlay',
    boxmode: many ? 'group' : 'overlay',
    // Wide violins: little gap between doses (or between comparisons at a dose).
    violingap: 0.08,
    violingroupgap: 0.04,
    scattermode: many ? 'group' : undefined,
    showlegend: legendOn(style),
    legend: { orientation: 'h', yanchor: 'bottom', y: 1.02, xanchor: 'center', x: 0.5 },
    title: title ? { text: title, font: { size: PLOT_TEXT.heading } } : undefined,
    xaxis: dots
      ? {
          ...axisBase(p),
          title: unit ? `${axis} (${unit})` : axis,
          // numeric slots labelled as the doses (the dots spread within them)
          type: 'linear',
          tickmode: 'array',
          tickvals: cats.map((_, k) => k),
          ticktext: cats,
          range: [-0.5, cats.length - 0.5],
          zeroline: false,
          showgrid: false
        }
      : {
          ...axisBase(p),
          title: unit ? `${axis} (${unit})` : axis,
          type: 'category',
          categoryorder: 'array',
          categoryarray: cats
        },
    yaxis: {
      ...axisBase(p),
      title: 'residual (ratio − fit)',
      zeroline: true,
      ...(fitRange ? { range: fitRange, autorange: false } : {})
    },
    ...(shapes.length ? { shapes } : {})
  }
  return { data: traces, layout: lay }
}
