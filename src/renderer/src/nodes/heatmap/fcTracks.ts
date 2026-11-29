/** The fold-change heatmap's condition tracks along the comparison columns (buildFcTracks) —
 *  the comparison and each context condition, coloured as the Clean-data heatmap's condition bar
 *  — and the matrix transpose the landscape orientation uses. */
import { condLabel, type FcHeatmapData } from '../../engine'
import { levelPalette, type LevelPalettes, trackColours } from './trackColours'

/** A condition track's depth (px) across the comparison columns, the gap between two tracks, and
 *  the gap between the tracks and the cells. */
export const TRACK_PX = 10
const TRACK_GAP = 1
export const TRACK_BAND_GAP_PX = 6
/** The most of the cells' side (their share of the plot) the tracks may take. */
export const TRACK_MAX_FRAC = 0.2

/** The condition tracks along the comparison columns — what tells them apart: the comparison, then
 *  each context condition (FcHeatmapData.colConds), a track constant over every column left out
 *  (unless it's the only one). A heatmap trace on its own axis across the columns (`y4` in
 *  portrait, `x4` in landscape), coloured as the Clean-data heatmap's condition bar is (a numeric
 *  condition along its level palette, the rest categorical), with a gap in the panel's colour
 *  where a track's value changes. Null when the data carries none. */
export function buildFcTracks(
  data: FcHeatmapData,
  landscape: boolean,
  bg: string,
  levels: LevelPalettes
): { trace: Record<string, unknown>; shapes: Record<string, unknown>[]; n: number } | null {
  const all = (data.colConds ?? []).map((c, t) => ({
    c,
    label: c === 'comparison' ? 'comparison' : condLabel(c),
    vals: data.colValues.map((v) => v[t] ?? '')
  }))
  const varying = all.filter((t) => new Set(t.vals).size > 1)
  const kept = varying.length ? varying : all.slice(0, 1)
  if (!kept.length || !data.columns.length) return null
  const nC = data.columns.length
  // colours: numbered in the data's track order, so both orientations colour alike
  const palette: string[] = []
  const idxOf = new Map<string, number>()
  const colourIndex = (col: string): number => {
    let i = idxOf.get(col)
    if (i == null) {
      i = palette.length
      idxOf.set(col, i)
      palette.push(col)
    }
    return i
  }
  let catIndex = 0
  const colourOf = kept.map((t) => {
    const ramp = t.c === 'comparison' ? null : levelPalette(t.c, levels)
    return trackColours(t.vals, ramp, ramp ? 0 : catIndex++)
  })
  // each track's group per column for the hover focus: its value with every outer track's, so a
  // hover lights the column's nested group in each track
  const groups: string[][] = []
  kept.forEach((t, k) =>
    groups.push(t.vals.map((v, i) => (k > 0 ? `${groups[k - 1][i]}\u0001${v}` : v)))
  )
  // Portrait stacks the tracks up y, row 0 at the bottom: reversed, so they read top-down.
  const order = kept.map((_, k) => k)
  if (!landscape) order.reverse()
  const z = order.map((k) =>
    kept[k].vals.map((v) => (v === '' ? null : colourIndex(colourOf[k].get(v)!) + 0.5))
  )
  const text = order.map((k) =>
    kept[k].vals.map((v, i) => `${data.columns[i]}<br>${kept[k].label}: ${v || '—'}`)
  )
  const focusKeys = order.map((k) => groups[k])
  const labels = order.map((k) => kept[k].label)
  const K = palette.length
  const colorscale: Array<[number, string]> = []
  for (let i = 0; i < K; i++) colorscale.push([i / K, palette[i]], [(i + 1) / K, palette[i]])
  const shapes: Record<string, unknown>[] = []
  order.forEach((k, t) => {
    const vals = kept[k].vals
    for (let i = 0; i < nC - 1; i++) {
      if (vals[i] === vals[i + 1]) continue
      shapes.push(
        landscape
          ? {
              type: 'line',
              xref: 'x4',
              yref: 'y',
              x0: t - 0.5,
              x1: t + 0.5,
              y0: i + 0.5,
              y1: i + 0.5,
              line: { color: bg, width: 2 },
              layer: 'above'
            }
          : {
              type: 'line',
              xref: 'x',
              yref: 'y4',
              x0: i + 0.5,
              x1: i + 0.5,
              y0: t - 0.5,
              y1: t + 0.5,
              line: { color: bg, width: 2 },
              layer: 'above'
            }
      )
    }
  })
  const trace: Record<string, unknown> = {
    type: 'heatmap',
    z: landscape ? transpose(z) : z,
    x: landscape ? labels : data.columns,
    y: landscape ? data.columns : labels,
    // the column and its value as text, not customdata: a string customdata reads as a gene id
    text: landscape ? transpose(text) : text,
    hovertemplate: '%{text}<extra></extra>',
    meta: { focusKeys: landscape ? transpose(focusKeys) : focusKeys },
    colorscale,
    zmin: 0,
    zmax: Math.max(K, 1),
    showscale: false,
    // no gap along the columns (a run of one value reads as one bar); a small one between tracks
    xgap: landscape ? TRACK_GAP : 0,
    ygap: landscape ? 0 : TRACK_GAP,
    xaxis: landscape ? 'x4' : 'x',
    yaxis: landscape ? 'y' : 'y4'
  }
  return { trace, shapes, n: kept.length }
}

/** m[i][j] → m[j][i] (generic; preserves cell values incl. null). */
export function transpose<T>(m: T[][]): T[][] {
  const rows = m.length
  const cols = m[0]?.length ?? 0
  const out: T[][] = Array.from({ length: cols }, () => new Array<T>(rows))
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) out[j][i] = m[i][j]
  return out
}
