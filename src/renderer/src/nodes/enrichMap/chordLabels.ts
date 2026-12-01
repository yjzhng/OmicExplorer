/** The circle's term labels, all horizontal: each beside its arc, out from the rim — on the right
 *  half reading out to the right, on the left half to the left — and every one on a leader from
 *  the middle of its arc: out on a slant to an elbow at the label's height, then level as far as
 *  the label (at least a short stretch; on to where the label would sit by its arc, where that's
 *  further). The slant steepens toward the poles: 10° from level beside the middle of the circle,
 *  80° at the very top or bottom. Where two labels would overlap (near the poles, where the rim
 *  runs nearly flat and arcs side by side sit at nearly one height), the one nearer the pole moves
 *  on, away from the middle — up in the top half, down in the bottom, so its leader never crosses
 *  the circle. Pure: ChordView draws it.
 *
 *  Units are the plot's (px, y up, the circle's centre at 0, 0); angles radians clockwise from
 *  12 o'clock (chordLayout.ts). */

export interface LabelIn {
  id: string
  /** where on the rim: the arc's middle */
  angle: number
}
export interface LabelAt {
  id: string
  /** reading out to the right (the right half) or the left */
  side: 'right' | 'left'
  /** where it would sit, unmoved: out from its arc's middle, at the labels' radius */
  sx: number
  sy: number
  /** where the label starts (text reads on from here, outward): the leader's end */
  x: number
  y: number
  /** it moved off its arc's height, out of another's way */
  moved: boolean
  /** its leader: from its arc's middle (bx, by), out on its slant to the elbow (ex, ey), then
   *  level to (x, y) */
  bx: number
  by: number
  ex: number
  ey: number
}

/** Moves smaller than this (px) draw no leader. */
const STILL = 0.5
/** A leader's slant from level: at an arc beside the circle's middle, and at a pole. */
export const SLANT_MIN = (10 * Math.PI) / 180
export const SLANT_MAX = (80 * Math.PI) / 180

/** A leader's slant for an arc at `angle`: from SLANT_MIN level with the centre to SLANT_MAX at a
 *  pole, by how far up or down the circle the arc sits (its angle from level). */
export function slantAt(angle: number): number {
  const fromLevel = Math.abs(Math.asin(Math.max(-1, Math.min(1, Math.cos(angle)))))
  return SLANT_MIN + ((SLANT_MAX - SLANT_MIN) * fromLevel) / (Math.PI / 2)
}

/** `r`: the labels' radius (where one sits unmoved); `rBar`: where a leader meets its arc (its
 *  edge); `run`: the least of a leader's level stretch, elbow to label. */
export function placeLabels(
  labels: readonly LabelIn[],
  r: number,
  lineH: number,
  rBar = r,
  run = 0
): LabelAt[] {
  const out: LabelAt[] = []
  for (const side of ['right', 'left'] as const) {
    const on = labels
      .map((l) => ({
        id: l.id,
        sx: r * Math.sin(l.angle),
        sy: r * Math.cos(l.angle),
        bx: rBar * Math.sin(l.angle),
        by: rBar * Math.cos(l.angle),
        slant: slantAt(l.angle)
      }))
      .filter((l) => (side === 'right' ? l.sx >= 0 : l.sx < 0))
    // the top half from the middle up, each at least a line over the one before; then the bottom
    // from the middle down, starting under the top half's lowest
    const up = on.filter((l) => l.sy >= 0).sort((a, b) => a.sy - b.sy)
    const down = on.filter((l) => l.sy < 0).sort((a, b) => b.sy - a.sy)
    const ys = new Map<string, number>()
    let prev = -Infinity
    for (const l of up) {
      prev = Math.max(l.sy, prev + lineH)
      ys.set(l.id, prev)
    }
    prev = up.length ? ys.get(up[0].id)! : Infinity
    for (const l of down) {
      prev = Math.min(l.sy, prev - lineH)
      ys.set(l.id, prev)
    }
    const dir = side === 'right' ? 1 : -1
    for (const l of on) {
      const y = ys.get(l.id)!
      const moved = Math.abs(y - l.sy) >= STILL
      // the elbow: out from the arc on its slant to the label's height; the label a level stretch
      // on, or further, at where it would sit by its arc
      const ex = l.bx + (dir * Math.abs(y - l.by)) / Math.tan(l.slant)
      const x = dir > 0 ? Math.max(ex + run, l.sx) : Math.min(ex - run, l.sx)
      out.push({
        id: l.id,
        side,
        sx: l.sx,
        sy: l.sy,
        x,
        y,
        moved,
        bx: l.bx,
        by: l.by,
        ex,
        ey: y
      })
    }
  }
  return out
}

/** How far the labels reach, px from the centre: across (their text's far ends, given each one's
 *  width) and up or down (half a line past the outermost). */
export function labelReach(
  placed: readonly LabelAt[],
  widthOf: (id: string) => number,
  gap: number,
  lineH: number
): { x: number; y: number } {
  let x = 0
  let y = 0
  for (const l of placed) {
    x = Math.max(x, Math.abs(l.x) + gap + widthOf(l.id))
    y = Math.max(y, Math.abs(l.y) + lineH / 2)
  }
  return { x, y }
}
