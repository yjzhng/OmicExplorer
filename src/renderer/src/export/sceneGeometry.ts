/**
 * The geometry under a 3-D scene's vector overlay (see sceneVector): the shapes of the live
 * Plotly/gl-plot3d/gl-axes state it reads, the scene's projection from world space to the
 * viewport's CSS px (with view depth), and the software depth buffer of its surfaces and markers
 * that decides which lines they hide.
 */

export type Vec3 = [number, number, number]
type Mat4 = ArrayLike<number>
export type Rgba = ArrayLike<number>

/** The parts of a live gl3d scene this reads (Plotly/gl-plot3d/gl-axes internals). */
interface GlAxes {
  bounds: [Vec3, Vec3]
  ticks: { x: number; text?: string; fontSize?: number; font?: string }[][]
  lastCubeProps: { cubeEdges: Vec3; axis: Vec3 }
  tickEnable: boolean[]
  tickFont: string[]
  tickSize: number[]
  tickAngle: number[]
  tickAlign: (string | number)[]
  tickColor: Rgba[]
  tickPad: number[]
  labels: string[]
  labelEnable: boolean[]
  labelFont: string[]
  labelSize: number[]
  labelAngle: number[]
  labelAlign: (string | number)[]
  labelColor: Rgba[]
  labelPad: number[]
  lineEnable: boolean[]
  lineMirror: boolean[]
  lineWidth: number[]
  lineColor: Rgba[]
  lineTickEnable: boolean[]
  lineTickMirror: boolean[]
  lineTickLength: number[]
  lineTickWidth: number[]
  lineTickColor: Rgba[]
  gridEnable: boolean[]
  gridWidth: number[]
  gridColor: Rgba[]
  zeroEnable: boolean[]
  zeroLineColor: Rgba[]
  zeroLineWidth: number[]
}
export interface LiveScene {
  dataScale: Vec3
  fullSceneLayout: Record<'xaxis' | 'yaxis' | 'zaxis', { d2l: (v: unknown) => number }>
  glplot: {
    pixelRatio: number
    gl: { drawingBufferWidth: number; drawingBufferHeight: number }
    cameraParams: { model: Mat4; view: Mat4; projection: Mat4; _ortho?: boolean }
    axes: GlAxes
  }
}
export interface FullTrace {
  type?: string
  scene?: string
  visible?: boolean | 'legendonly'
  mode?: string
  opacity?: number
  x?: unknown[]
  y?: unknown[]
  z?: unknown[]
  line?: { color?: unknown; width?: number; dash?: string }
  /** strokeAxes3d's labels, on its text trace (see strokeText) */
  meta?: { oeText?: StrokeText[]; oeRole?: string; oeLayer?: string; oeTextFill?: boolean }
}
/** One label of a stroke-font text trace: its string and alignment, its anchor on the baseline
 *  and the points one font unit along its reading direction and up (data coordinates), and the
 *  cap height in those units. */
interface StrokeText {
  s: string
  align: 'start' | 'middle' | 'end'
  at: [number, number, number]
  dir: [number, number, number]
  up: [number, number, number]
  cap: number
}

export const AXES = ['xaxis', 'yaxis', 'zaxis'] as const

/** out = a·b, column-major 4×4 (gl-matrix layout). */
function mul(a: Mat4, b: Mat4): number[] {
  const out = new Array<number>(16)
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let s = 0
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]
      out[c * 4 + r] = s
    }
  return out
}

/** A scene's projection: world → viewport CSS px, plus view depth (clip w) for occlusion. */
export function projector(sc: LiveScene): {
  px: (p: Vec3) => { x: number; y: number; w: number }
  ndc: (p: Vec3) => [number, number]
  width: number
  height: number
} {
  const { model, view, projection } = sc.glplot.cameraParams
  const m = mul(projection, mul(view, model))
  const ratio = sc.glplot.pixelRatio || 1
  const width = sc.glplot.gl.drawingBufferWidth / ratio
  const height = sc.glplot.gl.drawingBufferHeight / ratio
  const clip = (p: Vec3): [number, number, number] => {
    const [x, y, z] = p
    const w = m[3] * x + m[7] * y + m[11] * z + m[15]
    const d = Math.max(w, 0.0001)
    return [
      (m[0] * x + m[4] * y + m[8] * z + m[12]) / d,
      (m[1] * x + m[5] * y + m[9] * z + m[13]) / d,
      w
    ]
  }
  return {
    width,
    height,
    ndc: (p) => {
      const [x, y] = clip(p)
      return [x, y]
    },
    px: (p) => {
      const [x, y, w] = clip(p)
      return { x: ((x + 1) / 2) * width, y: ((1 - y) / 2) * height, w }
    }
  }
}

/** A software depth buffer of a scene's surfaces (nearest view depth per CSS px). */
export class DepthBuffer {
  private readonly buf: Float32Array
  private readonly w: number
  private readonly h: number
  /** `width`×`height` CSS px, held at `res` cells per px — as finely as WebGL resolved coverage
   *  (its pixel ratio), so a line a fraction of a pixel clear of a surface's edge stays clear. */
  constructor(
    width: number,
    height: number,
    private readonly res: number
  ) {
    this.w = Math.ceil(width * res)
    this.h = Math.ceil(height * res)
    this.buf = new Float32Array(this.w * this.h).fill(Infinity)
  }
  /** A triangle, covering every pixel whose centre lies within half a pixel of its INNER edges
   *  (`grow`: b–c, c–a, a–b): closes the sub-pixel gaps between the thin triangles of a surface
   *  seen edge-on, which a line behind would leak through, while the surface's outline stays
   *  exact — a line along it (an axis edge) isn't cut. */
  triangle(
    pa: { x: number; y: number; w: number },
    pb: typeof pa,
    pc: typeof pa,
    grow: [boolean, boolean, boolean] = [true, true, true]
  ): void {
    const r = this.res
    const a = { x: pa.x * r, y: pa.y * r, w: pa.w }
    const b = { x: pb.x * r, y: pb.y * r, w: pb.w }
    const c = { x: pc.x * r, y: pc.y * r, w: pc.w }
    const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x) - 1))
    const x1 = Math.min(this.w - 1, Math.ceil(Math.max(a.x, b.x, c.x) + 1))
    const y0 = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y) - 1))
    const y1 = Math.min(this.h - 1, Math.ceil(Math.max(a.y, b.y, c.y) + 1))
    const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)
    if (!area) return
    // half a pixel, in each barycentric coordinate: 0.5 / (that vertex's altitude)
    const abs = Math.abs(area)
    const t1 = grow[0] ? (0.5 * Math.hypot(c.x - b.x, c.y - b.y)) / abs : 1e-6
    const t2 = grow[1] ? (0.5 * Math.hypot(a.x - c.x, a.y - c.y)) / abs : 1e-6
    const t3 = grow[2] ? (0.5 * Math.hypot(b.x - a.x, b.y - a.y)) / abs : 1e-6
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5
        const py = y + 0.5
        const l1 = ((b.x - px) * (c.y - py) - (c.x - px) * (b.y - py)) / area
        const l2 = ((c.x - px) * (a.y - py) - (a.x - px) * (c.y - py)) / area
        const l3 = 1 - l1 - l2
        if (l1 < -t1 || l2 < -t2 || l3 < -t3) continue
        const d = l1 * a.w + l2 * b.w + l3 * c.w
        const i = y * this.w + x
        if (d < this.buf[i]) this.buf[i] = d
      }
  }
  /** A flat disc (a marker sprite, which faces the camera) at depth `w`. */
  disc(px: number, py: number, pr: number, w: number): void {
    const cx = px * this.res
    const cy = py * this.res
    const r = pr * this.res
    for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(this.h - 1, Math.ceil(cy + r)); y++)
      for (
        let x = Math.max(0, Math.floor(cx - r));
        x <= Math.min(this.w - 1, Math.ceil(cx + r));
        x++
      ) {
        if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 > r * r) continue
        const i = y * this.w + x
        if (w < this.buf[i]) this.buf[i] = w
      }
  }
  /** The nearest surface depth at (x, y) (Infinity where no surface is drawn). */
  at(x: number, y: number): number {
    return this.cell(Math.floor(x * this.res), Math.floor(y * this.res))
  }
  private cell(xx: number, yy: number): number {
    if (xx < 0 || yy < 0 || xx >= this.w || yy >= this.h) return Infinity
    return this.buf[yy * this.w + xx]
  }
  /** The FARTHEST of those depths within a CSS px of (x, y): for a line lying on a surface
   *  seen near edge-on, where the depth jumps from one pixel to the next. A surface truly in
   *  front of the line is nearer across the whole neighbourhood, so it still hides it. */
  around(x: number, y: number): number {
    const cx = Math.floor(x * this.res)
    const cy = Math.floor(y * this.res)
    const r = this.res
    let d = -Infinity
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) d = Math.max(d, this.cell(cx + dx, cy + dy))
    return d
  }
}

/** Depth-buffer cells per CSS px (see DepthBuffer). */
export const DEPTH_RES = 3
