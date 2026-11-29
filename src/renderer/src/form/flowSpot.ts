/**
 * Where a step added from the form lands on the canvas: one column right of its input, below
 * whatever already sits in that column — so the canvas layout stays readable when the user
 * switches to it.
 */
import { type GraphNode, isStep } from '../graph/types'

/** Canvas geometry for steps added from the form: a tile's width plus the gap to the next column,
 *  a tile's assumed height before it's measured, and the gap kept between stacked tiles. */
const COL_STEP = 270
const FIRST_COL_X = 120
const TILE_H = 120
const ROW_GAP = 30
const GROUP_ROW_H = 30

/** Where a step added in the form sits on the canvas: the column right of its input's (`from`), or
 *  the first column, at `from`'s height — or lower, below whatever already occupies that column. */
export function flowSpot(
  nodes: GraphNode[],
  id: string,
  from: { x: number; y: number } | undefined
): { x: number; y: number } {
  const x = from ? from.x + COL_STEP : FIRST_COL_X
  let y = from?.y ?? 0
  const inColumn = nodes.filter((n) => n.id !== id && Math.abs(n.position.x - x) < COL_STEP - 20)
  // A tile's height as last drawn on the canvas; one never drawn there (made in the form) is
  // estimated — a plot group grows a row per plot.
  const height = (n: GraphNode): number => {
    if (n.measured?.height) return n.measured.height
    const kids =
      isStep(n) && n.data.kind === 'plotGroup'
        ? ((n.data.config as { children?: unknown[] }).children?.length ?? 0)
        : 0
    return TILE_H + kids * GROUP_ROW_H
  }
  const bottom = (n: GraphNode): number => n.position.y + height(n)
  // Step down past any tile the new one would overlap, until it fits.
  for (let moved = true; moved;) {
    moved = false
    for (const n of inColumn)
      if (y < bottom(n) + ROW_GAP && y + TILE_H + ROW_GAP > n.position.y) {
        y = bottom(n) + ROW_GAP
        moved = true
      }
  }
  return { x, y }
}
