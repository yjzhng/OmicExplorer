/** The pathway map's hover: pointing at a gene or complex box keeps it, the boxes it's joined to
 *  and the lines between at full strength, and dims the rest. Each mark (a shape, an annotation)
 *  carries keys — its node's, its edge's or reaction's — and the figure says which keys each box's
 *  hover lights (figure.ts, reactomeFigure.ts). The dimming is set on the drawn SVG itself (each
 *  shape and annotation Plotly draws carries its index), not redrawn: instant, and the tooltip
 *  under the pointer stays. Set again after any redraw while the hover lasts. */
import { type RefObject, useEffect } from 'react'

import { useSelection } from '../../ui/plot/useSelection'

export interface HoverLit {
  /** each shape's keys, and each annotation's, in the layout's order (empty: never dimmed) */
  shapes: string[][]
  annotations: string[][]
  /** a box's hover id → the keys its hover lights */
  lit: Map<string, Set<string>>
}

/** How faint a dimmed mark goes (a fraction of its own opacity). */
const DIM = 0.15

type Pt = { x: number; y: number }

/** A polyline as an SVG path (a shape's `path`). */
export const svgPath = (pts: readonly Pt[]): string =>
  pts.map((q, k) => `${k ? 'L' : 'M'}${q.x},${q.y}`).join(' ')

type PlotDiv = HTMLElement & {
  on?: (ev: string, fn: () => void) => void
  removeListener?: (ev: string, fn: () => void) => void
}

export function useHoverDim(
  contentRef: RefObject<HTMLElement | null>,
  fig: { layout: Record<string, unknown>; hover?: HoverLit } | null
): void {
  const hoverId = useSelection((s) => s.hoverId)
  useEffect(() => {
    const gd = contentRef.current?.querySelector<PlotDiv>('.js-plotly-plot')
    const hover = fig?.hover
    if (!gd || !hover) return
    const lit = hoverId ? hover.lit.get(hoverId) : undefined
    const base = (list: unknown, k: number): number =>
      ((list as { opacity?: number }[] | undefined)?.[k]?.opacity ?? 1) as number
    const set = (el: Element, keys: string[] | undefined, own: number): void => {
      const dim = !!lit && !!keys?.length && !keys.some((k) => lit.has(k))
      ;(el as HTMLElement).style.opacity = String(dim ? own * DIM : own)
    }
    const apply = (): void => {
      gd.querySelectorAll('.shapelayer path[data-index]').forEach((el) => {
        const k = Number(el.getAttribute('data-index'))
        set(el, hover.shapes[k], base(fig.layout.shapes, k))
      })
      gd.querySelectorAll('g.annotation[data-index]').forEach((el) => {
        const k = Number(el.getAttribute('data-index'))
        set(el, hover.annotations[k], base(fig.layout.annotations, k))
      })
    }
    apply()
    gd.on?.('plotly_afterplot', apply)
    return () => gd.removeListener?.('plotly_afterplot', apply)
  }, [contentRef, fig, hoverId])
}
