/**
 * QC plots — curve-fit QC. Five checks (ResidualCheck): by dose (doseCheck, below); by sample — the
 * same, each dose's replicates apart; against the fitted value (fittedCheck); normality
 * (normalityCheck); and the curves' metrics, one against another (metricsCheck).
 *
 * By dose, after CurveCurator's MAD analysis: at each dose (the control
 * first), the distribution of every protein's residual from its own curve's fit (ratio − fitted
 * ratio), the dose's replicates together — a violin with its quartile box, and the dose's most
 * extreme residuals (the top OUTLIER_SHARE by |residual|) as dots (hover: the gene and its
 * replicate). Side by side per comparison on
 * show. A violin off zero is high or low on most curves (a normalisation, loading or sample
 * problem); a wide one misses them either way.
 */
import { usePlotCached } from '../../ui/plot/plotCache'
import { useMemo } from 'react'
import {
  type CompareResultRow,
  condLabel,
  curvePointsFromStd,
  curveResidualMad,
  curveResidualPoints,
  type FlatPotency,
  type StdLookup,
  type StoredScale,
  type ThresholdConfig
} from '../../engine'
import {
  CURVE_QC_DEFAULT_X,
  CURVE_QC_DEFAULT_Y,
  type CurveQcAxis,
  curveQcAxisOptions,
  type CurveQcMetric,
  type ResidualCheck
} from '../../graph/config/qc'
import { DEFAULT_EFFECT_LABELS, type EffectLabels } from '../../graph/config/compare'
import type { EffectColors, PointStyle } from '../../graph/config/plotStyle'
import { useAxisTitlePickers } from '../../ui/plot/useAxisTitlePickers'
import { PlotlyChart } from '../../ui/plot/PlotlyChart'
import { resolveHighlight } from '../../ui/plot/pointStyle'
import { PALETTES, PLOT_TEXT } from '../../ui/app/theme'
import { useUiTheme } from '../../ui/app/useUiTheme'
import { LOF_METRICS, metricsCheck } from './metricsCheck'
import { fittedCheck, normalityCheck } from './fittedCheck'
import { doseCheck } from './doseCheck'
import { genesByPoint } from './residualPoints'

export function CurveMadView({
  rows,
  displayMap,
  std,
  unit,
  style,
  yScale = 'fit',
  show = 'dot',
  check = 'dose',
  maxPoints = Infinity,
  metricX = CURVE_QC_DEFAULT_X,
  metricY = CURVE_QC_DEFAULT_Y,
  threshold,
  doseScale = 1,
  flatPotency,
  effectLabels = DEFAULT_EFFECT_LABELS,
  effectColors,
  onMetricX,
  onMetricY,
  title
}: {
  /** the curve-fit rows of the facet on show */
  rows: CompareResultRow[]
  /** gene names, for the hover */
  displayMap: Record<string, string>
  /** the Clean data rows the Compare ran on — the points of curves fitted before they were kept
   *  are rebuilt from them */
  std?: StdLookup
  /** the curve axis's unit (a dose unit), for the axis title */
  unit?: string
  /** the control / dosed violins' and outliers' look (unset fields use the defaults) */
  style?: PointStyle
  /** the residual axis: every residual ('range'), or fitted to the violins' bulk ('fit') */
  yScale?: 'fit' | 'range'
  /** each dose's residuals as a violin (with its quartile box and outlier dots), or every residual
   *  as a dot (with its quartile box) */
  show?: 'violin' | 'dot'
  /** what the residuals are checked against: by dose (replicates pooled — CurveCurator's MAD
   *  view), by sample (dose × replicate — finds one bad injection), against the fitted value (does
   *  the error grow with the signal — the F-test's constant variance), or their normality (a
   *  Q–Q plot of the per-curve standardised residuals — the F-test's normal errors) */
  check?: ResidualCheck
  /** the most residuals the dot views draw (thinPoints); Infinity = every one */
  maxPoints?: number
  /** the metrics check's axes */
  metricX?: CurveQcAxis
  metricY?: CurveQcAxis
  /** the curve fit's threshold (the relevance score's limits and α) */
  threshold?: ThresholdConfig
  /** the dose unit's size in molar, so pEC50 is molar (see curveMetrics) */
  doseScale?: number
  /** how a flat curve's potency reads (see FlatPotency; unset: none) */
  flatPotency?: FlatPotency
  /** the upstream Compare's effect labels and colours — the metrics check's dots are coloured by
   *  each curve's call */
  effectLabels?: EffectLabels
  effectColors?: EffectColors
  /** pick the metrics check's x / y on its axis titles (unset: the titles are plain) */
  onMetricX?: (m: CurveQcAxis) => void
  onMetricY?: (m: CurveQcAxis) => void
  title?: string
}) {
  const mode = useUiTheme((s) => s.mode)
  // The pinned / hovered genes' look, as on the volcano and MA (PlotlyChart's shared overlay).
  const emphasis = useMemo(() => resolveHighlight(style), [style])
  const byGene = std
  // Memo inputs kept primitive: the parent hands fresh label / colour objects per render.
  const { up: upName, down: downName, none: noneName } = effectLabels
  const upColor = effectColors?.up
  const downColor = effectColors?.down
  const noneColor = effectColors?.none
  // Each curve with its points: kept with the fit, else rebuilt from the Clean data.
  // (kept app-wide by the rows, ui/plot/plotCache: a remount takes them)
  const curves = usePlotCached('curveMadCurves', [rows, byGene], () =>
    rows.map((r) => {
      const c = r.curve
      if (!c || (c.x && c.rep) || !byGene) return r
      const got = curvePointsFromStd(r, byGene.get(r.uniqID) ?? [], c.axis)
      return got ? { ...r, curve: { ...c, ...got } } : r
    })
  )
  const { data, layout, missing } = useMemo(() => {
    const p = PALETTES[mode]
    const comparisons = [...new Set(curves.map((r) => r.comparison))]
    // the curve axis's display name (a custom condition by its slug): titles and tooltips only
    const axis = condLabel(curves.find((r) => r.curve)?.curve?.axis ?? 'dose')
    // the run's scale: every curve of a run shares it
    const sc: StoredScale = curves.find((r) => r.curve)?.curve ?? {}
    const curvesOf = (c: string) =>
      curves
        .filter((r) => r.comparison === c && r.curve)
        .map((r) => ({ ...r.curve!, id: r.uniqID }))
    if (check === 'metrics') {
      const built = metricsCheck(curves, comparisons, metricX, metricY, {
        threshold,
        doseScale,
        flat: flatPotency,
        displayMap,
        style,
        effectLabels: { up: upName, down: downName, none: noneName },
        effectColors:
          upColor && downColor && noneColor
            ? { up: upColor, down: downColor, none: noneColor }
            : undefined,
        p
      })
      return {
        data: built.data,
        layout: {
          ...built.layout,
          title: title ? { text: title, font: { size: PLOT_TEXT.heading } } : undefined
        },
        missing: false
      }
    }
    if (check === 'fitted' || check === 'normality') {
      const pts = comparisons.map((c) => curveResidualPoints(curvesOf(c)))
      const built =
        check === 'fitted'
          ? fittedCheck(pts, comparisons, axis, displayMap, p, style, yScale, maxPoints, sc)
          : normalityCheck(pts, comparisons, p, style)
      return {
        data: built.data,
        layout: {
          ...built.layout,
          title: title ? { text: title, font: { size: PLOT_TEXT.heading } } : undefined
        },
        missing: curves.some((r) => r.curve && !r.curve.x)
      }
    }
    // By dose: each dose's replicates pooled; by sample: one group per dose × replicate.
    const perCmp = comparisons.map((c) => curveResidualMad(curvesOf(c), check !== 'sample'))
    const built = doseCheck(perCmp, comparisons, {
      check,
      axis,
      sc,
      unit,
      title,
      displayMap,
      style,
      show,
      yScale,
      maxPoints,
      p
    })
    return {
      data: built.data,
      layout: built.layout,
      missing: curves.some((r) => r.curve && !r.curve.x)
    }
  }, [
    curves,
    displayMap,
    unit,
    style,
    yScale,
    show,
    check,
    maxPoints,
    title,
    mode,
    metricX,
    metricY,
    threshold,
    doseScale,
    flatPotency,
    upName,
    downName,
    noneName,
    upColor,
    downColor,
    noneColor
  ])

  // A residual dot stands for its gene: a click pins the gene, so the selection reaches every
  // plot. Any other id (a gene, another view's dot) is none of this chart's: null.
  const pinIdsOf = useMemo(() => {
    const genes = genesByPoint(data)
    return (id: string): string[] | null => {
      const g = genes.get(id)
      return g ? [g] : null
    }
  }, [data])

  // The metrics check: each axis title picks its metric (or none — the other's distribution).
  const pickers = useAxisTitlePickers<CurveQcAxis>(
    check === 'metrics'
      ? {
          ...(onMetricX
            ? {
                x: {
                  value: metricX,
                  options: curveQcAxisOptions(metricY, 'y'),
                  onChange: onMetricX
                }
              }
            : {}),
          ...(onMetricY
            ? {
                y: {
                  value: metricY,
                  options: curveQcAxisOptions(metricX, 'x'),
                  onChange: onMetricY
                }
              }
            : {})
        }
      : {}
  )
  // The metrics check keeps its axes even with no points, so their titles can pick other metrics.
  const pickable = check === 'metrics' && !!(onMetricX || onMetricY)
  if (!data.length && !pickable)
    return (
      <div style={{ padding: 16, fontSize: 12, color: 'var(--text-muted, #888)' }}>
        {missing
          ? 'These curves’ points aren’t kept and the Clean data isn’t available — re-run the Compare.'
          : check === 'metrics' &&
              curves.some((r) => r.curve) &&
              (LOF_METRICS.has(metricX as CurveQcMetric) ||
                LOF_METRICS.has(metricY as CurveQcMetric))
            ? 'No lack-of-fit test here: it needs replicates at the doses to estimate pure error from, and at least five dose levels (the control included).'
            : 'No fitted curves here.'}
      </div>
    )
  if (pickable)
    return (
      <div style={{ position: 'relative', width: '100%', height: '100%' }}>
        <PlotlyChart
          data={data}
          layout={layout}
          emphasis={emphasis}
          pinIdsOf={pinIdsOf}
          onGraphMount={pickers.onGraphMount}
          // its own note says why it's empty (the metric no curve has)
          emptyNote={false}
        />
        {pickers.overlay}
      </div>
    )
  return (
    <PlotlyChart
      data={data}
      layout={layout}
      emphasis={emphasis}
      pinIdsOf={pinIdsOf}
      emptyNote={false}
    />
  )
}
