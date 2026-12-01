import { describe, expect, it } from 'vitest'
import { labelReach, placeLabels, SLANT_MAX, SLANT_MIN, slantAt } from './chordLabels'

const H = 10
const byId = <T extends { id: string }>(xs: T[]): Map<string, T> =>
  new Map(xs.map((x) => [x.id, x]))

describe('placeLabels — horizontal circos labels', () => {
  it('leaves well-spaced labels at their arcs, reading outward on each side', () => {
    const at = byId(
      placeLabels(
        [
          { id: 'e', angle: Math.PI / 2 },
          { id: 'w', angle: (3 * Math.PI) / 2 }
        ],
        100,
        H
      )
    )
    expect(at.get('e')).toMatchObject({ side: 'right', moved: false })
    expect(at.get('e')!.x).toBeCloseTo(100)
    expect(at.get('e')!.y).toBeCloseTo(0)
    expect(at.get('w')).toMatchObject({ side: 'left', moved: false })
    expect(at.get('w')!.x).toBeCloseTo(-100)
  })

  it('moves crowded labels near the top pole up, a line apart, on elbowed leaders from their arcs', () => {
    const angles = [0.05, 0.1, 0.15, 0.2, 0.25]
    const placed = placeLabels(
      angles.map((a, i) => ({ id: `t${i}`, angle: a })),
      100,
      H,
      90,
      10
    )
    const ys = placed.map((l) => l.y).sort((a, b) => a - b)
    for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeGreaterThanOrEqual(H - 1e-9)
    for (const l of placed) {
      expect(l.y).toBeGreaterThanOrEqual(l.sy - 1e-9) // never down, into the circle
      if (!l.moved) continue
      // from the arc's middle (at the bar's radius), out at 45° to the label's height, then level
      expect(Math.hypot(l.bx, l.by)).toBeCloseTo(90)
      expect(Math.atan2(l.bx, l.by)).toBeCloseTo(angles[Number(l.id.slice(1))])
      expect((l.ey - l.by) / (l.ex - l.bx)).toBeCloseTo(
        Math.tan(slantAt(angles[Number(l.id.slice(1))]))
      )
      expect(l.ey).toBeCloseTo(l.y)
      expect(l.x).toBeCloseTo(Math.max(l.ex + 10, l.sx))
    }
    expect(placed.some((l) => l.moved)).toBe(true)
  })

  it('moves crowded labels near the bottom pole down, and on the left side outward to the left', () => {
    const placed = placeLabels(
      [3.2, 3.25, 3.3].map((a, i) => ({ id: `b${i}`, angle: a })),
      100,
      H
    )
    for (const l of placed) {
      expect(l.side).toBe('left')
      expect(l.y).toBeLessThanOrEqual(l.sy + 1e-9)
      if (l.moved)
        expect((l.by - l.ey) / (l.bx - l.ex)).toBeCloseTo(
          Math.tan(slantAt([3.2, 3.25, 3.3][Number(l.id.slice(1))]))
        )
    }
  })

  it('keeps the top and bottom halves of a side apart at the middle', () => {
    const placed = byId(
      placeLabels(
        [
          { id: 'a', angle: Math.PI / 2 - 0.01 },
          { id: 'b', angle: Math.PI / 2 + 0.01 }
        ],
        100,
        H
      )
    )
    expect(placed.get('a')!.y - placed.get('b')!.y).toBeGreaterThanOrEqual(H - 1e-9)
  })

  it('slants a leader 10° beside the middle, 80° at the poles, steeper nearer them', () => {
    expect(slantAt(Math.PI / 2)).toBeCloseTo(SLANT_MIN)
    expect(slantAt((3 * Math.PI) / 2)).toBeCloseTo(SLANT_MIN)
    expect(slantAt(0)).toBeCloseTo(SLANT_MAX)
    expect(slantAt(Math.PI)).toBeCloseTo(SLANT_MAX)
    expect(slantAt(0.2)).toBeGreaterThan(slantAt(0.6))
    expect(slantAt(Math.PI - 0.2)).toBeGreaterThan(slantAt(Math.PI - 0.6))
  })

  it('labelReach: the far end of the widest text and half a line past the outermost', () => {
    const placed = placeLabels([{ id: 'e', angle: Math.PI / 2 }], 100, H)
    const r = labelReach(placed, () => 40, 5, H)
    expect(r.x).toBeCloseTo(145)
    expect(r.y).toBeCloseTo(5)
  })
})
