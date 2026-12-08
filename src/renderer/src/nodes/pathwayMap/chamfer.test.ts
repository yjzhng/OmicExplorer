import { describe, expect, it } from 'vitest'
import { chamfer } from './chamfer'

describe('chamfer', () => {
  it('cuts a right angle at 45°, no more than half a short run', () => {
    const out = chamfer(
      [
        { x: 0, y: 0 },
        { x: 0, y: 40 },
        { x: 6, y: 40 }
      ],
      10
    )
    expect(out).toEqual([
      { x: 0, y: 0 },
      { x: 0, y: 37 },
      { x: 3, y: 40 },
      { x: 6, y: 40 }
    ])
  })
})
