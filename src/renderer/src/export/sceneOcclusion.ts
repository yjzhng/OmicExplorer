/**
 * Which lines a 3-D scene's surfaces and markers hide, for its vector overlay (see sceneVector):
 * every visible surface and marker set projected into software depth buffers (an opaque one
 * hides a line; a translucent one lets it show through, as gl-plot3d's passes blend it), and a
 * world-space polyline turned into SVG path data split into its visible and hidden runs.
 */
import { DEPTH_RES, DepthBuffer, type FullTrace, type projector, type Vec3 } from './sceneGeometry'
import { fmt } from './sceneSvgText'

/** What hides a line, by gl-plot3d's passes (checked against Plotly's own render): an opaque
 *  surface hides it; a translucent one lets it show through at (1 − opacity) — except that a
 *  translucent LINE drawn after a translucent surface is blended over it, unoccluded. */
export interface Occluders {
  hard: DepthBuffer
  soft: DepthBuffer
  /** how much of a line behind `soft` shows through */
  through: number
}

/** One scene's occlusion: its occluders (cached per translucent line) and its polyline splitter,
 *  over the scene's projection `P`, its world mapping `toWorld` and its box `bounds`. */
export function sceneOcclusion(
  sceneId: string,
  fullData: FullTrace[],
  P: ReturnType<typeof projector>,
  toWorld: (v: [unknown, unknown, unknown]) => Vec3 | null,
  bounds: [Vec3, Vec3]
): {
  occluders: (line: { index: number; opacity: number } | null) => Occluders
  polyline: (
    pts: (Vec3 | null)[],
    occ: Occluders,
    onSurface?: boolean
  ) => { shown: string; hidden: string }
} {
  // ── Occluders: every visible surface, as projected triangles ──
  const W = Math.ceil(P.width)
  const H = Math.ceil(P.height)
  type Px = { x: number; y: number; w: number }
  const surfaces: {
    index: number
    opacity: number
    tris: { v: [Px, Px, Px]; grow: [boolean, boolean, boolean] }[]
    discs?: { p: Px; r: number }[]
  }[] = []
  fullData.forEach((t, index) => {
    if (t.type !== 'surface' || t.scene !== sceneId || t.visible !== true) return
    const z = Array.from((t.z ?? []) as ArrayLike<unknown>[], (r) => Array.from(r ?? []))
    const xs = (t.x ?? []) as unknown[]
    const ys = (t.y ?? []) as unknown[]
    const at = (i: number, j: number): unknown[] => {
      const xv = Array.isArray(xs[i]) ? (xs[i] as unknown[])[j] : (xs[j] ?? j)
      const yv = Array.isArray(ys[i]) ? (ys[i] as unknown[])[j] : (ys[i] ?? i)
      return [xv, yv, z[i]?.[j]]
    }
    const grid = z.map((row, i) =>
      Array.from(row ?? [], (_, j) => {
        const w = toWorld(at(i, j) as [unknown, unknown, unknown])
        return w ? P.px(w) : null
      })
    )
    const tris: { v: [Px, Px, Px]; grow: [boolean, boolean, boolean] }[] = []
    // An edge is inner when a cell lies on its other side too (no grid border, no missing value).
    const cell = (i: number, j: number): boolean =>
      !!grid[i]?.[j] && !!grid[i]?.[j + 1] && !!grid[i + 1]?.[j] && !!grid[i + 1]?.[j + 1]
    for (let i = 0; i + 1 < grid.length; i++)
      for (let j = 0; j + 1 < grid[i].length; j++) {
        const a = grid[i][j]
        const b = grid[i][j + 1]
        const c = grid[i + 1][j]
        const d = grid[i + 1][j + 1]
        const full = !!(a && b && c && d)
        // grow flags are per edge opposite each vertex: [v1–v2, v2–v0, v0–v1]
        if (a && b && c)
          tris.push({
            v: [a, b, c],
            grow: [full, j > 0 && cell(i, j - 1), i > 0 && cell(i - 1, j)]
          })
        if (b && c && d)
          tris.push({
            v: [b, d, c],
            grow: [
              i + 2 < grid.length && cell(i + 1, j),
              full,
              j + 2 < grid[i].length && cell(i, j + 1)
            ]
          })
      }
    surfaces.push({ index, opacity: t.opacity ?? 1, tris })
  })
  // Markers hide what's behind them too (they stay in the bitmap): discs ~1.78 × marker.size
  // across, as gl-scatter3d draws them (measured).
  fullData.forEach((t, index) => {
    const m = (t as { marker?: { size?: unknown; opacity?: unknown } }).marker
    if (t.type !== 'scatter3d' || t.scene !== sceneId || t.visible !== true) return
    if (!t.mode?.includes('markers') || !m) return
    const n = Math.max(t.x?.length ?? 0, t.y?.length ?? 0, t.z?.length ?? 0)
    const discs: { p: Px; r: number }[] = []
    for (let j = 0; j < n; j++) {
      const w = toWorld([t.x?.[j], t.y?.[j], t.z?.[j]])
      const size = Array.isArray(m.size) ? Number(m.size[j]) : Number(m.size ?? 8)
      if (w && size > 0) discs.push({ p: P.px(w), r: 0.888 * size })
    }
    const mo = typeof m.opacity === 'number' ? m.opacity : 1
    surfaces.push({ index, opacity: (t.opacity ?? 1) * mo, tris: [], discs })
  })
  const occCache = new Map<string, Occluders>()
  const occluders = (line: { index: number; opacity: number } | null): Occluders => {
    const translucent = !!line && line.opacity < 1
    const key = translucent ? `t${line.index}` : 'opaque'
    const hit = occCache.get(key)
    if (hit) return hit
    const hard = new DepthBuffer(W, H, DEPTH_RES)
    const soft = new DepthBuffer(W, H, DEPTH_RES)
    let softOpacity = 0
    for (const sf of surfaces) {
      const into = (buf: DepthBuffer): void => {
        for (const t of sf.tris) buf.triangle(...t.v, t.grow)
        for (const d of sf.discs ?? []) buf.disc(d.p.x, d.p.y, d.r, d.p.w)
      }
      if (sf.opacity >= 1) into(hard)
      else if (!translucent || sf.index > line.index) {
        softOpacity = Math.max(softOpacity, sf.opacity)
        into(soft)
      }
    }
    const occ = { hard, soft, through: 1 - softOpacity }
    occCache.set(key, occ)
    return occ
  }
  // Depth slack, as a share of the box's depth: a data curve drawn ON the surface sits at the
  // surface's own depth (give it room); axis chrome lies on the box, and where a surface meets
  // it (a gridline under the surface's edge) the surface wins, as it does on screen.
  const corners: number[] = []
  for (let i = 0; i < 8; i++)
    corners.push(P.px([bounds[i & 1][0], bounds[(i >> 1) & 1][1], bounds[(i >> 2) & 1][2]]).w)
  const boxDepth = Math.max(...corners) - Math.min(...corners) || 1
  const CHROME_EPS = -0.002 * boxDepth
  const CURVE_EPS = 0.04 * boxDepth

  /** A world-space polyline as path data, split into visible and hidden runs. Each segment is
   *  tested every ~1 CSS px; flickers shorter than MIN_RUN px (a line grazing a surface edge-on)
   *  take their neighbours' state. A straight 3-D segment projects straight, so a run needs a
   *  point only at the polyline's vertices and where the visibility changes. */
  const MIN_RUN = 3
  const polyline = (
    pts: (Vec3 | null)[],
    occ: Occluders,
    onSurface = false
  ): { shown: string; hidden: string } => {
    const eps = onSurface ? CURVE_EPS : CHROME_EPS
    const behind = (buf: DepthBuffer, p: Px): boolean =>
      p.w > (onSurface ? buf.around(p.x, p.y) : buf.at(p.x, p.y)) + eps
    const runs = { shown: '', hidden: '' }
    const lerp = (a: Vec3, b: Vec3, f: number): Vec3 => [
      a[0] + (b[0] - a[0]) * f,
      a[1] + (b[1] - a[1]) * f,
      a[2] + (b[2] - a[2]) * f
    ]
    const pt = (p: { x: number; y: number }): string => `${fmt(p.x)},${fmt(p.y)}`
    // One chain of consecutive non-null points at a time.
    const chain = (c: Vec3[]): void => {
      if (c.length < 2) return
      // samples: the start point of each ~1 px step, its state, and whether its end is a vertex
      const at: { x: number; y: number }[] = []
      // 0 shown, 1 behind a translucent surface, 2 behind an opaque one (not drawn)
      const state: number[] = []
      const vertexEnd: boolean[] = []
      for (let k = 0; k + 1 < c.length; k++) {
        const pa = P.px(c[k])
        const pb = P.px(c[k + 1])
        const n = Math.max(1, Math.ceil(Math.hypot(pb.x - pa.x, pb.y - pa.y)))
        for (let s = 0; s < n; s++) {
          at.push(s === 0 ? pa : P.px(lerp(c[k], c[k + 1], s / n)))
          const mid = P.px(lerp(c[k], c[k + 1], (s + 0.5) / n))
          state.push(behind(occ.hard, mid) ? 2 : behind(occ.soft, mid) ? 1 : 0)
          vertexEnd.push(s === n - 1)
        }
      }
      at.push(P.px(c[c.length - 1]))
      for (let i = 0; i < state.length;) {
        let j = i
        while (j < state.length && state[j] === state[i]) j++
        if (j - i < MIN_RUN && (i > 0 || j < state.length)) {
          const to = i > 0 ? state[i - 1] : state[j]
          for (let q = i; q < j; q++) state[q] = to
        }
        i = j
      }
      const put = (st: number, d: string): void => {
        if (st === 0) runs.shown += d
        else if (st === 1) runs.hidden += d
      }
      let d = ''
      for (let i = 0; i < state.length; i++) {
        if (i === 0 || state[i] !== state[i - 1]) {
          if (i > 0) {
            d += `L${pt(at[i])}`
            put(state[i - 1], d)
          }
          d = `M${pt(at[i])}`
        }
        if (vertexEnd[i] || i === state.length - 1) d += `L${pt(at[i + 1])}`
      }
      put(state[state.length - 1], d)
    }
    let cur: Vec3[] = []
    for (const p of pts) {
      if (p) cur.push(p)
      else {
        chain(cur)
        cur = []
      }
    }
    chain(cur)
    return runs
  }

  return { occluders, polyline }
}
