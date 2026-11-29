/** The cluster plot's complex mode: several conditions at once on their own channels — colour
 *  (grouped when several), shade by a numeric condition's rank, arrows through an ordered one —
 *  with a territory per colour × shade group and a legend section per channel. */
import {
  type ClusterData,
  type ClusterMeta,
  type ClusterPoint,
  type ConditionKey,
  isNumericCond,
  metaValue,
  type NumericConds
} from '../../engine'
import type { ClusterStyle } from '../../graph/config/cluster'
import { condsOf, planAesthetics, type PlanOverrides } from '../../ui/plot/clusterPlan'
import { shade } from '../../ui/color/condColor'
import { type Palette, withAlpha } from '../../ui/app/theme'
import { SECTIONED_LEGEND, sectionKey } from '../../ui/plot/legendSections'
import { groupMeta } from '../../ui/plot/traceFocus'
import {
  condGroupTraces,
  type Mode,
  territoriesBehind,
  type Territory,
  territoryTrace
} from './clusterTraces'

/** The neutral the complex legend's shade and arrow keys are drawn in. */
const SHADE_KEY_GREY = '#808080'
/** A dose/time level's place on the shade, by RANK among its levels — 0 the lowest (palest), 1 the
 *  highest (the full colour), evenly apart, so 0.1 / 1 / 10 / 100 nM each read as a step rather
 *  than all pale beside 1000 (as QC and the gene bar shade); one level is the full colour. */
export function rankT(levels: number[], v: number | null): number {
  if (v == null || levels.length < 2) return 1
  const i = levels.indexOf(v)
  return i < 0 ? 1 : i / (levels.length - 1)
}

interface ComplexBuild {
  traces: Array<Record<string, unknown>>
  annotations: Array<Record<string, unknown>>
  legend: Record<string, unknown>
}

/** Build the complex-legend traces/arrows/legend for a cluster, or null when fewer than the
 *  needed conditions vary (caller falls back to the simple legend). */
export function buildComplex(
  cluster: ClusterData,
  display: Mode,
  p: Palette,
  hover: string,
  territory: Territory,
  look: ClusterStyle,
  scheme: PlanOverrides,
  categorical: readonly string[],
  condTitle: (c: ConditionKey) => string,
  numeric: NumericConds
): ComplexBuild | null {
  // Distinct conditions (replicates of a condition share meta), in first-seen order.
  const condOrder: string[] = []
  const condPts = new Map<string, ClusterPoint[]>()
  for (const pt of cluster.points) {
    let a = condPts.get(pt.cond)
    if (!a) {
      a = []
      condPts.set(pt.cond, a)
      condOrder.push(pt.cond)
    }
    a.push(pt)
  }
  const metaOf = (cond: string): ClusterMeta => condPts.get(cond)![0].meta
  const metas = condOrder.map(metaOf)
  const conds = condsOf(metas)
  const distinct = (c: ConditionKey): Set<string> => {
    const s = new Set<string>()
    for (const m of metas) {
      const v = metaValue(m, c)
      if (v != null && v !== '') s.add(String(v))
    }
    return s
  }
  const varying = new Set<ConditionKey>(conds.filter((c) => distinct(c).size > 1))
  // The user's channel choices; arrows switched off take the arrow channel away entirely.
  const plan = planAesthetics(
    varying,
    conds,
    numeric,
    look.arrows ? scheme : { ...scheme, arrow: 'none' }
  )
  if (!plan.grouped && !plan.colorKey) return null // nothing varies → let simple mode handle it

  const sortedVals = (c: ConditionKey, numeric: boolean): string[] => {
    const arr = [...distinct(c)]
    return numeric ? arr.sort((a, b) => Number(a) - Number(b)) : arr.sort()
  }

  // Grouped colour (several colour conditions): the first (`outer`) orders the combinations, the
  // rest combine into an `inner` tuple within each — every combination its own colour (below).
  const [outerKey, ...innerKeys] = plan.quals
  const outerOf = (m: ClusterMeta): string => (outerKey ? String(metaValue(m, outerKey) ?? '') : '')
  const innerOf = (m: ClusterMeta): string =>
    innerKeys.map((c) => String(metaValue(m, c) ?? '')).join(' · ')
  // (a numeric condition picked for colour reads in number order)
  const outerList = outerKey ? sortedVals(outerKey, isNumericCond(outerKey, numeric)) : []
  const innerByOuter = new Map<string, string[]>()
  if (plan.grouped) {
    const tmp = new Map<string, Set<string>>()
    for (const m of metas) {
      const o = outerOf(m)
      if (!tmp.has(o)) tmp.set(o, new Set())
      tmp.get(o)!.add(innerOf(m))
    }
    // numeric parts in number order ("2" before "10")
    for (const [o, set] of tmp)
      innerByOuter.set(
        o,
        [...set].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      )
  }
  // Each combination its own colour from the plot's categorical palette, in reading order (the
  // first condition's values, then the rest's within each): the palette's order is its
  // distinctness order (iWantHue's most-distinct-first), so the first combinations get the most
  // distinct colours — rather than hues spread round the wheel, which read as a rainbow.
  const comboIdx = new Map<string, number>()
  for (const o of outerList)
    for (const inner of innerByOuter.get(o) ?? []) comboIdx.set(`${o}\u0001${inner}`, comboIdx.size)
  const groupedColor = (outer: string, inner: string): string =>
    categorical[(comboIdx.get(`${outer}\u0001${inner}`) ?? 0) % categorical.length]

  // Single-qualitative colour (categorical).
  const qualVals = plan.colorKey && !plan.colorRamp ? sortedVals(plan.colorKey, false) : []
  const qualIdx = new Map(qualVals.map((v, i) => [v, i]))

  // Quantitative colour ramp (only when there is no qualitative to colour by): shades of the
  // palette's primary colour, light = low → dark = high.
  const rampKey = plan.colorRamp ? (plan.colorKey as ConditionKey) : null
  const rampNums = rampKey ? sortedVals(rampKey, true).map(Number) : []

  // Shade range (light→dark by a quantitative condition within each colour group).
  const shadeKey = plan.shadeKey
  const shadeNums = shadeKey ? sortedVals(shadeKey, true).map(Number) : []
  const tShade = (v: number | null): number => rankT(shadeNums, v)

  const baseColor = (m: ClusterMeta): string => {
    if (plan.grouped) return groupedColor(outerOf(m), innerOf(m))
    if (plan.colorKey && !plan.colorRamp) {
      const i = qualIdx.get(String(metaValue(m, plan.colorKey))) ?? 0
      return categorical[i % categorical.length]
    }
    if (rampKey) {
      return shade(categorical[0], rankT(rampNums, Number(metaValue(m, rampKey))))
    }
    return categorical[0]
  }
  // A condition's shade group (`cond=value`, as the shade's legend entries select), if shaded.
  const shadeGroupOf = (m: ClusterMeta): string[] => {
    const v = shadeKey ? metaValue(m, shadeKey) : null
    return shadeKey && v != null && v !== '' ? [`${shadeKey}=${v}`] : []
  }
  const finalColor = (m: ClusterMeta): string => {
    if (!shadeKey) return baseColor(m)
    const v = metaValue(m, shadeKey) // planAesthetics only ever picks a numeric shade key
    return shade(baseColor(m), tShade(typeof v === 'number' ? v : null))
  }

  const groupName = (m: ClusterMeta): string => {
    if (plan.grouped) return [outerOf(m), innerOf(m)].filter((x) => x !== '').join(' · ')
    if (plan.colorKey) return String(metaValue(m, plan.colorKey)) || '(none)'
    return '(all)'
  }
  const groupSort = (m: ClusterMeta): number => {
    if (plan.grouped) {
      const si = outerList.indexOf(outerOf(m))
      const inners = innerByOuter.get(outerOf(m)) ?? []
      return si * 1000 + inners.indexOf(innerOf(m))
    }
    if (plan.colorKey && !plan.colorRamp)
      return qualIdx.get(String(metaValue(m, plan.colorKey))) ?? 0
    if (rampKey) return Number(metaValue(m, rampKey)) || 0
    return 0
  }

  // Data traces (no legend — the legend comes from dedicated swatch traces below so the
  // per-shade colours don't each spawn an entry).
  // When arrows are on, they carry the connection between conditions — the dots are hidden so the
  // trail reads cleanly, unless they're set to stay under it.
  const arrowMode = !!plan.arrowKey && !look.markersUnderArrows
  const dataTraces: Array<Record<string, unknown>> = []
  const legendReps = new Map<string, { color: string; sort: number }>()
  for (const cond of condOrder) {
    const pts = condPts.get(cond)!
    const m = pts[0].meta
    const gname = groupName(m)
    if (!legendReps.has(gname)) legendReps.set(gname, { color: baseColor(m), sort: groupSort(m) })
    // Each condition's marks are in its colour group (their legendgroup) AND its shade value's
    // group, so the shade's legend entries highlight a dose across every colour (traceFocus).
    const shadeGroups = shadeGroupOf(m)
    dataTraces.push(
      ...[
        ...condGroupTraces(pts, finalColor(m), gname, display, p, hover, look, false, !arrowMode)
      ].map((t) =>
        shadeGroups.length
          ? { ...t, meta: { ...(t.meta as object), ...groupMeta({ groups: shadeGroups }) } }
          : t
      )
    )
  }
  // A territory per condition group — its colour group × its fade value (one shade of one colour)
  // — around all its points, in that shade; tied to its colour's legend entry and its shade's (as
  // its markers). Drawn even in arrow mode: the arrows stand in for the markers, not the region.
  if (territory !== 'none') {
    const byGroup = new Map<string, ClusterPoint[]>()
    for (const cond of condOrder) {
      const pts = condPts.get(cond)!
      const m = pts[0].meta
      const key = [groupName(m), ...shadeGroupOf(m)].join('\u0001')
      byGroup.set(key, [...(byGroup.get(key) ?? []), ...pts])
    }
    for (const pts of byGroup.values()) {
      const m = pts[0].meta
      const shadeGroups = shadeGroupOf(m)
      dataTraces.push(
        ...territoryTrace(pts, territory, finalColor(m), groupName(m)).map((t) =>
          shadeGroups.length
            ? { ...t, meta: { ...(t.meta as object), ...groupMeta({ groups: shadeGroups }) } }
            : t
        )
      )
    }
  }
  // Territories behind the markers; the legend swatches and arrows below go on top of both.
  const traces: Array<Record<string, unknown>> = territoriesBehind(dataTraces)
  // The legend, a section per channel under its condition (legendSections): one swatch per colour
  // group (base, un-shaded colour), ordered by the group hierarchy — each selects its group.
  const colorSection = plan.grouped
    ? plan.quals.map(condTitle).join(' × ')
    : condTitle(plan.colorKey as ConditionKey)
  for (const [name, info] of [...legendReps.entries()].sort((a, b) => a[1].sort - b[1].sort))
    traces.push(
      sectionKey({
        name,
        section: colorSection,
        group: name,
        marker: { color: info.color, size: 11 }
      })
    )

  // Arrows: within each series (points identical except the arrow condition), connect the
  // centroids in ascending arrow-value order, low → high.
  const annotations: Array<Record<string, unknown>> = []
  if (plan.arrowKey) {
    const ak = plan.arrowKey
    const otherVarying = conds.filter((c) => c !== ak && varying.has(c))
    const seriesKey = (m: ClusterMeta): string =>
      otherVarying.map((c) => String(metaValue(m, c))).join('¦')
    const series = new Map<string, string[]>()
    for (const cond of condOrder) {
      const k = seriesKey(metaOf(cond))
      if (!series.has(k)) series.set(k, [])
      series.get(k)!.push(cond)
    }
    const centroid = (cond: string): [number, number] => {
      const pts = condPts.get(cond)!
      return [
        pts.reduce((s, r) => s + r.x, 0) / pts.length,
        pts.reduce((s, r) => s + r.y, 0) / pts.length
      ]
    }
    for (const group of series.values()) {
      const sorted = group
        .slice()
        .sort(
          (a, b) =>
            (Number(metaValue(metaOf(a), ak)) || 0) - (Number(metaValue(metaOf(b), ak)) || 0)
        )
      if (sorted.length < 2) continue
      const line = sorted.map(centroid)
      const col = finalColor(metaOf(sorted[sorted.length - 1]))
      // A continuous polyline through the series' centroids — this is the actual connection,
      // with no gaps. Arrow annotations sit on top only to mark direction (low → high).
      // The trail fades with its series' groups — its colour group and, shaded, its shade value
      // (a series varies only along the arrow).
      const sm = metaOf(sorted[0])
      traces.push({
        type: 'scatter',
        mode: 'lines',
        showlegend: false,
        hoverinfo: 'skip',
        meta: groupMeta({ groups: [groupName(sm), ...shadeGroupOf(sm)] }),
        x: line.map((q) => q[0]),
        y: line.map((q) => q[1]),
        line: { color: withAlpha(col, look.trailOpacity), width: look.trailWidth }
      })
      for (let k = 0; k < sorted.length - 1; k++) {
        const [ax, ay] = centroid(sorted[k])
        const [bx, by] = centroid(sorted[k + 1])
        // Put the arrowhead at the SEGMENT MIDPOINT (the polyline already draws the full line).
        // The shaft runs all the way back to the previous centroid — half the segment, hidden
        // under the polyline — so it's always long enough for Plotly to render the head (a shaft
        // only a few pixels long gets its arrowhead dropped).
        annotations.push({
          x: (ax + bx) / 2,
          y: (ay + by) / 2,
          ax,
          ay,
          xref: 'x',
          yref: 'y',
          axref: 'x',
          ayref: 'y',
          showarrow: true,
          arrowhead: 2, // simple solid (filled) triangle
          arrowsize: look.arrowSize,
          arrowwidth: look.trailWidth,
          arrowcolor: withAlpha(col, look.trailOpacity),
          standoff: 0,
          startstandoff: 0
        })
      }
    }
  }

  // The shade's section: its values light → dark, on a neutral grey (each colour group takes the
  // same steps) — each selects its value across every colour; and the arrows' section: the
  // direction they run, a key only (it selects nothing).
  if (shadeKey)
    for (const v of shadeNums)
      traces.push(
        sectionKey({
          name: String(v),
          section: condTitle(shadeKey),
          group: `${shadeKey}=${v}`,
          marker: { color: shade(SHADE_KEY_GREY, tShade(v)), size: 11 }
        })
      )
  if (plan.arrowKey) {
    const vals = sortedVals(plan.arrowKey, true)
    traces.push(
      sectionKey({
        name: `${vals[0]} → ${vals[vals.length - 1]}`,
        section: condTitle(plan.arrowKey),
        group: '',
        marker: { symbol: 'triangle-right', color: SHADE_KEY_GREY, size: 11 }
      })
    )
  }

  return { traces, annotations, legend: { ...SECTIONED_LEGEND } }
}
