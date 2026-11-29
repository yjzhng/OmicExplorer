/**
 * Vector lines and text for a 3-D scene in an exported SVG.
 *
 * Plotly draws a 3-D scene with WebGL, so its SVG embeds the scene as ONE bitmap — axis lines,
 * gridlines, ticks, labels and data curves included. Here the capture clone draws only the
 * surfaces and markers into that bitmap (prepareSceneClone hides everything else), and the lines
 * and text are written back on top as SVG (sceneOverlays), editable in Illustrator/PowerPoint.
 *
 * "As seen" is the rule: nothing is re-laid out. Every position is projected through the live
 * scene's own camera (gl-plot3d's model/view/projection), from the live gl-axes state — its
 * bounds, ticks, the cube edges it picked for each axis (lastCubeProps), pads, widths and colours
 * — following gl-axes' draw() and its text shader step for step. Lines behind a surface are
 * hidden with a software depth buffer of the surfaces, as WebGL's depth test hid them on screen.
 */
import {
  AXES,
  type FullTrace,
  type LiveScene,
  projector,
  type Rgba,
  type Vec3
} from './sceneGeometry'
import { sceneOcclusion } from './sceneOcclusion'
import {
  applyAlignOption,
  CAP_RATIO,
  contrastWithWhite,
  cssColor,
  esc,
  fmt,
  HALF_PI,
  richText,
  TEXT_PX
} from './sceneSvgText'

/** One scene's overlay, in the scene viewport's CSS px (0,0 = its top-left). */
export interface ScenePlan {
  width: number
  height: number
  /** SVG markup: lines, then text */
  body: string
  /** SVG markup drawn UNDER the bitmap: the gridlines and zero lines on the box's back walls and
   *  floor, behind all the data — the bitmap's own (translucent) surfaces then cover them exactly
   *  as WebGL did, no depth test needed */
  back: string
}

/**
 * Hide what the overlay redraws from a capture clone's data/layout, in place: the scene's axis
 * chrome (lines, grid, ticks, labels), strokeAxes3d's drawn labels and the line traces that will
 * be drawn as vector. The
 * clone's axis ranges and aspect are pinned to the live scene's first, so hiding a trace can't
 * re-fit the box. Returns the indices of the hidden traces (the ones the overlay draws).
 */
export function prepareSceneClone(
  liveLayout: Record<string, unknown>,
  fullData: FullTrace[],
  layout: Record<string, unknown>,
  data: Record<string, unknown>[]
): Set<number> {
  const drawn = new Set<number>()
  // Hiding a trace can drop the legend, which would re-size the plot area under the scene.
  if (typeof liveLayout.showlegend === 'boolean') layout.showlegend = liveLayout.showlegend
  for (const [key, flRaw] of Object.entries(liveLayout)) {
    if (!/^scene\d*$/.test(key)) continue
    const fl = flRaw as Record<string, unknown> & { aspectratio?: unknown }
    const scene = { ...((layout[key] as Record<string, unknown>) ?? {}) }
    for (const ax of AXES) {
      const flAx = (fl[ax] ?? {}) as { range?: unknown[] }
      scene[ax] = {
        ...((scene[ax] as Record<string, unknown>) ?? {}),
        ...(Array.isArray(flAx.range) ? { range: [...flAx.range], autorange: false } : {}),
        showgrid: false,
        zeroline: false,
        showline: false,
        showticklabels: false,
        ticks: '',
        showspikes: false,
        title: { text: '' }
      }
    }
    if (fl.aspectratio) {
      scene.aspectmode = 'manual'
      scene.aspectratio = { ...(fl.aspectratio as object) }
    }
    layout[key] = scene
  }
  fullData.forEach((t, i) => {
    // strokeAxes3d's drawn labels: the overlay sets them as text (oeText), so not in the bitmap too
    if (t.meta?.oeTextFill) {
      if (data[i]) data[i] = { ...data[i], visible: false }
      return
    }
    if (t.type !== 'scatter3d' || t.visible !== true || !t.mode?.includes('lines')) return
    // A colour-mapped line stays in the bitmap: one CSS colour can't stand in for it.
    if (typeof t.line?.color !== 'string') return
    drawn.add(i)
    const d = data[i]
    if (!d) return
    if (t.mode.includes('markers') || t.mode.includes('text'))
      data[i] = { ...d, mode: t.mode.replace(/\+?lines\+?/, '') || 'markers' }
    else data[i] = { ...d, visible: false }
  })
  return drawn
}

/** One live scene's overlay: its axis chrome and the given line traces, as SVG. */
function scenePlan(
  sceneId: string,
  sc: LiveScene,
  fullData: FullTrace[],
  drawn: Set<number>,
  sub: Map<string, string>
): ScenePlan {
  const P = projector(sc)
  const ax = sc.glplot.axes
  const { model, view, projection, _ortho } = sc.glplot.cameraParams
  const bounds = ax.bounds
  const { cubeEdges, axis } = ax.lastCubeProps
  const scale = sc.dataScale
  const toWorld = (v: [unknown, unknown, unknown]): Vec3 | null => {
    const out: number[] = []
    for (let i = 0; i < 3; i++) {
      if (v[i] == null) return null
      const l = sc.fullSceneLayout[AXES[i]].d2l(v[i])
      if (!Number.isFinite(l)) return null
      out.push(l * scale[i])
    }
    return out as Vec3
  }

  const { occluders, polyline } = sceneOcclusion(sceneId, fullData, P, toWorld, bounds)

  const lines: string[] = []
  const chromeOcc = occluders(null)
  const stroke = (
    d: { shown: string; hidden: string },
    color: { color: string; opacity: number },
    width: number,
    extra = '',
    through = chromeOcc.through
  ): void => {
    const base = `fill="none" stroke="${color.color}" stroke-width="${fmt(width)}"${extra}`
    if (d.shown)
      lines.push(
        `<path d="${d.shown}" ${base}${color.opacity < 1 ? ` stroke-opacity="${fmt(color.opacity)}"` : ''}/>`
      )
    // Behind a translucent surface, WebGL blends the line UNDER the surface: what shows through is
    // the line's difference from the ground behind it, (1 − α)·(line − ground). Drawn on top of
    // the bitmap instead, it's scaled by that difference — so a pale gridline behind the surface
    // all but vanishes, as on screen, while a dark curve still shows faintly.
    const k = through * contrastWithWhite(color.color)
    if (d.hidden && k > 0.005)
      lines.push(`<path d="${d.hidden}" ${base} stroke-opacity="${fmt(color.opacity * k)}"/>`)
  }

  /** A world-space polyline whole, for the layer under the bitmap (no occlusion). */
  const back: string[] = []
  const backStroke = (
    pts: (Vec3 | null)[],
    color: { color: string; opacity: number },
    width: number
  ): void => {
    let d = ''
    let open = false
    for (const p of pts) {
      if (!p) {
        open = false
        continue
      }
      const q = P.px(p)
      d += `${open ? 'L' : 'M'}${fmt(q.x)},${fmt(q.y)}`
      open = true
    }
    if (d)
      back.push(
        `<path d="${d}" fill="none" stroke="${color.color}" stroke-width="${fmt(width)}"` +
          `${color.opacity < 1 ? ` stroke-opacity="${fmt(color.opacity)}"` : ''}/>`
      )
  }

  // ── Axis chrome, as gl-axes draw() lays it out ──
  // (Its line widths, like gl-line3d's, come out half as wide in CSS px — measured.)
  // Per axis: where its line, ticks and labels sit on the cube (primal) and which way is out.
  const offsets = [0, 1, 2].map((e) => {
    const primalOffset: Vec3 = [0, 0, 0]
    const mirrorOffset: Vec3 = [0, 0, 0]
    const primalMinor: Vec3 = [0, 0, 0]
    const mirrorMinor: Vec3 = [0, 0, 0]
    for (let u = 0; u < 3; u++) {
      if (u === e) continue
      let h = primalOffset
      let f = mirrorOffset
      let p = primalMinor
      let d = mirrorMinor
      if (cubeEdges[e] & (1 << u)) {
        h = mirrorOffset
        f = primalOffset
        p = mirrorMinor
        d = primalMinor
      }
      h[u] = bounds[0][u]
      f[u] = bounds[1][u]
      if (axis[u] > 0) {
        p[u] = -1
        d[u] = 0
      } else {
        p[u] = 0
        d[u] = 1
      }
    }
    return { primalOffset, mirrorOffset, primalMinor, mirrorMinor }
  })
  // World units per CSS px at the view centre (gl-axes' pixel → world factor).
  const k =
    ((_ortho ? 2 : 1) *
      (projection[3] * view[12] +
        projection[7] * view[13] +
        projection[11] * view[14] +
        projection[15] * view[15])) /
    P.height
  const range = (a: number, at: Vec3): Vec3[] => {
    const p0 = [...at] as Vec3
    const p1 = [...at] as Vec3
    p0[a] = bounds[0][a]
    p1[a] = bounds[1][a]
    return [p0, p1]
  }

  for (let A = 0; A < 3; A++) {
    const face: Vec3 = [0, 0, 0]
    face[A] = axis[A] > 0 ? bounds[1][A] : bounds[0][A]
    for (let s = 0; s < 2; s++) {
      const z = (A + 1 + s) % 3
      const o = (A + 1 + (1 ^ s)) % 3
      if (ax.gridEnable[z])
        for (const t of ax.ticks[z]) {
          const at = [...face] as Vec3
          at[z] = t.x
          backStroke(range(o, at), cssColor(ax.gridColor[z], sub), ax.gridWidth[z] / 2)
        }
    }
    for (let s = 0; s < 2; s++) {
      const z = (A + 1 + s) % 3
      const o = (A + 1 + (1 ^ s)) % 3
      if (
        ax.zeroEnable[o] &&
        Math.min(bounds[0][o], bounds[1][o]) <= 0 &&
        Math.max(bounds[0][o], bounds[1][o]) >= 0
      )
        backStroke(range(z, face), cssColor(ax.zeroLineColor[o], sub), ax.zeroLineWidth[o] / 2)
    }
  }
  for (let A = 0; A < 3; A++) {
    const off = offsets[A]
    if (ax.lineEnable[A])
      stroke(
        polyline(range(A, off.primalOffset), chromeOcc),
        cssColor(ax.lineColor[A], sub),
        ax.lineWidth[A] / 2
      )
    if (ax.lineMirror[A])
      stroke(
        polyline(range(A, off.mirrorOffset), chromeOcc),
        cssColor(ax.lineColor[A], sub),
        ax.lineWidth[A] / 2
      )
    const tickMarks = (offset: Vec3, minor: Vec3): void => {
      const D = minor.map((m, P2) => (m * ax.lineTickLength[P2] * k) / model[5 * P2]) as Vec3
      for (const t of ax.ticks[A]) {
        const p0 = [...offset] as Vec3
        p0[A] = t.x
        const p1: Vec3 = [p0[0] + D[0], p0[1] + D[1], p0[2] + D[2]]
        stroke(
          polyline([p0, p1], chromeOcc),
          cssColor(ax.lineTickColor[A], sub),
          ax.lineTickWidth[A] / 2
        )
      }
    }
    if (ax.lineTickEnable[A]) tickMarks(off.primalOffset, off.primalMinor)
    if (ax.lineTickMirror[A]) tickMarks(off.mirrorOffset, off.mirrorMinor)
  }

  // ── Data lines ──
  const texts: string[] = []
  fullData.forEach((t, i) => {
    if (!drawn.has(i) || t.scene !== sceneId) return
    // A stroke-font text trace (strokeAxes3d's labels) is set as real text instead, each label
    // mapped onto the plane it lies in: its reading direction and up, projected, as the matrix.
    const labels = t.meta?.oeText
    if (Array.isArray(labels)) {
      const raw = String(t.line?.color)
      const color = sub.get(raw.toLowerCase()) ?? raw
      for (const l of labels) {
        const a = toWorld(l.at)
        const d = toWorld(l.dir)
        const u = toWorld(l.up)
        if (!a || !d || !u || !l.s) continue
        const o = P.px(a)
        const dx = P.px(d)
        const ux = P.px(u)
        // Set at TEXT_PX and scaled down by the matrix: under a shear, Chromium's PDF output (the
        // clipboard's PDF, which Illustrator pastes) sets small, hinted, kerned type as one
        // positioned run per glyph or pair, and Illustrator imports each run as its own text.
        const k = l.cap / CAP_RATIO / TEXT_PX
        const fine = (n: number): string => (Math.round(n * 1e5) / 1e5).toString()
        const m = [
          fine((dx.x - o.x) * k),
          fine((dx.y - o.y) * k),
          fine(-(ux.x - o.x) * k),
          fine(-(ux.y - o.y) * k),
          fmt(o.x),
          fmt(o.y)
        ]
        texts.push(
          `<text x="0" y="0" text-anchor="${l.align}" transform="matrix(${m.join(' ')})"` +
            ` style="font-family: sans-serif; font-size: ${TEXT_PX}px; fill: ${color};` +
            ` text-rendering: geometricPrecision; font-kerning: none; font-variant-ligatures: none;` +
            ` fill-opacity: ${fmt(t.opacity ?? 1)}; white-space: pre;">${esc(l.s)}</text>`
        )
      }
      return
    }
    const n = Math.max(t.x?.length ?? 0, t.y?.length ?? 0, t.z?.length ?? 0)
    const pts: (Vec3 | null)[] = []
    for (let j = 0; j < n; j++) pts.push(toWorld([t.x?.[j], t.y?.[j], t.z?.[j]]))
    // A line trace marked as the back layer (strokeAxes3d's gridlines) goes under the bitmap.
    if (t.meta?.oeLayer === 'back') {
      const raw = String(t.line?.color)
      backStroke(
        pts,
        { color: sub.get(raw.toLowerCase()) ?? raw, opacity: t.opacity ?? 1 },
        (t.line?.width ?? 2) / 2
      )
      return
    }
    // gl-line3d draws a `width` line half that wide in CSS px (measured).
    const width = (t.line?.width ?? 2) / 2
    const dash =
      t.line?.dash === 'dot'
        ? `${fmt(width)},${fmt(width * 2)}`
        : t.line?.dash === 'dash' || t.line?.dash === 'longdash'
          ? `${fmt(width * 4)},${fmt(width * 2)}`
          : t.line?.dash === 'dashdot'
            ? `${fmt(width * 4)},${fmt(width * 2)},${fmt(width)},${fmt(width * 2)}`
            : ''
    const raw = String(t.line?.color)
    const occ = occluders({ index: i, opacity: t.opacity ?? 1 })
    stroke(
      // drawn axes (strokeAxes3d: gridlines, axis lines) lie on the box, not on a surface
      polyline(pts, occ, t.meta?.oeRole !== 'axes'),
      { color: sub.get(raw.toLowerCase()) ?? raw, opacity: t.opacity ?? 1 },
      width,
      ` stroke-linejoin="round" stroke-linecap="round"${dash ? ` stroke-dasharray="${dash}"` : ''}`,
      occ.through
    )
  })

  // ── Text: tick labels and axis titles, as gl-axes' text pass places them ──
  const viewAngle = (a: Vec3, b: Vec3): number => {
    const A2 = P.ndc(a)
    const B2 = P.ndc(b)
    return Math.atan2((B2[1] - A2[1]) * P.height, (B2[0] - A2[0]) * P.width)
  }
  const unit = (i: number): Vec3 => {
    const v: Vec3 = [0, 0, 0]
    v[i] = 1
    return v
  }
  /** One text, as the shader rotates it: `axisVec` (0 for a title), `alignDir`, `align`. */
  const text = (
    raw: string,
    at: Vec3,
    axisVec: Vec3,
    alignDir: Vec3,
    align: [number, number, number],
    angle: number,
    size: number,
    font: string,
    color: Rgba
  ): void => {
    if (!raw) return
    let beta = angle
    if (align[2] !== 0) {
      const isTitle = !axisVec[0] && !axisVec[1] && !axisVec[2]
      let axisAngle = isTitle
        ? HALF_PI
        : viewAngle(at, [at[0] + axisVec[0], at[1] + axisVec[1], at[2] + axisVec[2]])
      let clipAngle = viewAngle(at, [at[0] + alignDir[0], at[1] + alignDir[1], at[2] + alignDir[2]])
      if (!alignDir[0] && !alignDir[1] && !alignDir[2]) clipAngle = 0
      if (Math.sin(axisAngle) < 0) axisAngle += Math.PI
      if (Math.sin(clipAngle) < 0) clipAngle += Math.PI
      const flip =
        Math.cos(axisAngle) * Math.sin(clipAngle) + Math.sin(axisAngle) * -Math.cos(clipAngle) > 0
          ? 1
          : 0
      beta += applyAlignOption(align[0], clipAngle, flip * Math.PI, align[1])
    }
    const p = P.px(at)
    const c = cssColor(color, sub)
    const deg = (-beta * 180) / Math.PI
    texts.push(
      `<text x="${fmt(p.x)}" y="${fmt(p.y)}" dy="0.35em" text-anchor="middle"` +
        (Math.abs(deg) > 0.01 ? ` transform="rotate(${fmt(deg)} ${fmt(p.x)} ${fmt(p.y)})"` : '') +
        ` style="font-family: ${esc(font)}; font-size: ${fmt(size)}px; fill: ${c.color}; fill-opacity: ${fmt(c.opacity)}; white-space: pre;">` +
        richText(raw, size) +
        '</text>'
    )
  }
  const alignOf = (v: string | number): number => (v === 'auto' ? 0 : parseInt(String(v), 10) || 0)
  for (let A = 0; A < 3; A++) {
    const U = offsets[A].primalMinor
    const V = offsets[A].mirrorMinor
    const q = [...offsets[A].primalOffset] as Vec3
    for (let P2 = 0; P2 < 3; P2++)
      if (ax.lineTickEnable[A])
        q[P2] += (k * U[P2] * Math.max(ax.lineTickLength[P2], 0)) / model[5 * P2]
    if (ax.tickEnable[A]) {
      // gl-axes' j(): which neighbouring axis the tick text aligns along
      let C: Vec3 = [0, 0, 0]
      const n = (A + 1) % 3
      const i = (A + 2) % 3
      if (U[n] && V[i]) C = unit(n)
      else if (U[i] && V[n]) C = unit(i)
      for (let P2 = 0; P2 < 3; P2++) q[P2] += (k * U[P2] * ax.tickPad[P2]) / model[5 * P2]
      // On a redraw gl-axes keeps an 'auto' tick angle as align -1 (horizontal), as it drew it.
      const align: [number, number, number] =
        ax.tickAngle[A] === -3600 ? [0, 0.5, 1] : [alignOf(ax.tickAlign[A]), 0.5, 1]
      const angle = ax.tickAngle[A] === -3600 ? 0 : ax.tickAngle[A]
      for (const t of ax.ticks[A]) {
        if (!t.text) continue
        const at = [...q] as Vec3
        at[A] += t.x
        text(
          t.text,
          at,
          unit(A),
          C,
          align,
          angle,
          ax.tickSize[A] * ((t.fontSize ?? 12) / 12),
          t.font ?? ax.tickFont[A],
          ax.tickColor[A]
        )
      }
    }
    if (ax.labelEnable[A] && ax.labels[A]) {
      const long = ax.labels[A].length > 4
      for (let P2 = 0; P2 < 3; P2++) q[P2] += (k * U[P2] * ax.labelPad[P2]) / model[5 * P2]
      q[A] += 0.5 * (bounds[0][A] + bounds[1][A])
      text(
        ax.labels[A],
        q,
        [0, 0, 0],
        long ? unit(A) : [0, 0, 0],
        [alignOf(ax.labelAlign[A]), 0.5, long ? 1 : 0],
        ax.labelAngle[A],
        ax.labelSize[A],
        ax.labelFont[A],
        ax.labelColor[A]
      )
    }
  }

  return {
    width: P.width,
    height: P.height,
    body: lines.join('') + texts.join(''),
    back: back.join('')
  }
}

/** Every 3-D scene's overlay, read from the LIVE graph div (its camera, axes and data); null if
 *  any scene's state can't be read. */
export function sceneOverlays(
  gd: Element,
  drawn: Set<number>,
  sub: Map<string, string>
): ScenePlan[] | null {
  const live = gd as unknown as {
    _fullLayout?: Record<string, unknown> & { _subplots?: { gl3d?: string[] } }
    _fullData?: FullTrace[]
  }
  const fl = live._fullLayout ?? {}
  const ids = fl._subplots?.gl3d ?? Object.keys(fl).filter((k) => /^scene\d*$/.test(k))
  const plans: ScenePlan[] = []
  for (const id of ids) {
    const sc = (fl[id] as { _scene?: LiveScene } | undefined)?._scene
    if (!sc?.glplot?.axes?.lastCubeProps || !sc.glplot.cameraParams) return null
    plans.push(scenePlan(id, sc, live._fullData ?? [], drawn, sub))
  }
  return plans.length ? plans : null
}

/** Put each plan around its scene's bitmap in Plotly's SVG — its back layer just before the n-th
 *  embedded image, the rest just after — mapped onto that image's box. */
export function insertSceneOverlays(svg: string, plans: ScenePlan[]): string {
  if (!plans.length) return svg
  let n = 0
  return svg.replace(/<image\b[^>]*?(?:\/>|>\s*<\/image>)/g, (img) => {
    const plan = plans[n++]
    if (!plan) return img
    const num = (a: string): number =>
      parseFloat(new RegExp(`\\s${a}="([-\\d.e]+)"`).exec(img)?.[1] ?? '0')
    const x = num('x')
    const y = num('y')
    const w = num('width') || plan.width
    const h = num('height') || plan.height
    const sx = w / plan.width
    const sy = h / plan.height
    const xf =
      Math.abs(sx - 1) < 1e-3 && Math.abs(sy - 1) < 1e-3
        ? `translate(${fmt(x)},${fmt(y)})`
        : `translate(${fmt(x)},${fmt(y)}) scale(${sx},${sy})`
    // Clipped to the scene's box, as the WebGL canvas clipped the same lines and text on screen.
    const layer = (cls: string, id: string, body: string): string =>
      body
        ? `<g class="${cls}" transform="${xf}">` +
          `<clipPath id="${id}"><rect width="${fmt(plan.width)}" height="${fmt(plan.height)}"/></clipPath>` +
          `<g clip-path="url(#${id})">${body}</g></g>`
        : ''
    return (
      layer('oe-scene-back', `oe-scene-back-${n}`, plan.back) +
      img +
      layer('oe-scene-vector', `oe-scene-clip-${n}`, plan.body)
    )
  })
}
