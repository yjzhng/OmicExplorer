/** The fold-change heatmap's clustering strips: the dendrogram drawn by topology (evenHeights,
 *  treeLine), the tree cut into clusters (cutTree), the strips' sizes, and the cluster bars a
 *  pointer is over (barAt). */
import type { DendroLink } from '../../engine'

/** A dendrogram strip's depth (px), the same on both sides — at most DENDRO_MAX_FRAC of the
 *  plot's shorter side, so a small tile still leaves room for the cells. */
export const DENDRO_PX = 76
export const DENDRO_MAX_FRAC = 0.2
/** The gap between the cells and the cluster bars (or, uncut, the tree) — px, the same on both
 *  sides. */
export const DENDRO_GAP_PX = 16

/** A tree's heights as drawn: by topology alone, evenly — a leaf (or a collapsed clade) at 0, a
 *  merge one level above the taller of its two children, the root at 1. The merge distances only
 *  pick the clusters (cutTree); they don't set branch lengths. Links come children-first (merge
 *  order), and a child is known by the rows it spans (a subtree's rows are one block). */
export function evenHeights(links: DendroLink[]): DendroLink[] {
  const level = new Map<string, number>()
  const key = (s: [number, number]): string => `${s[0]}:${s[1]}`
  const lv = links.map((l) => {
    const n = 1 + Math.max(level.get(key(l.sa)) ?? 0, level.get(key(l.sb)) ?? 0)
    level.set(`${Math.min(l.sa[0], l.sb[0])}:${Math.max(l.sa[1], l.sb[1])}`, n)
    return n
  })
  const top = Math.max(1, ...lv)
  return links.map((l, i) => ({
    ...l,
    ha: (level.get(key(l.sa)) ?? 0) / top,
    hb: (level.get(key(l.sb)) ?? 0) / top,
    h: lv[i] / top
  }))
}

/** The cluster bars' thickness (px), the same on both sides. */
export const CLUSTER_BAR_PX = 8

/** A tree cut into at most `max` clusters — `max`, or every row when it has fewer: its `k − 1`
 *  highest merges kept, every child below the cut collapsed — its branch run down to the leaves.
 *  `clusters` are the groups at the cut (each a collapsed subtree or a lone row), by their first
 *  and last row, in row order. `max` 0 (or below 2), or a tree with no merge to cut: the whole
 *  tree, no clusters. Ties at the cut keep every merge of that height. */
export function cutTree(
  links: DendroLink[],
  max: number
): { links: DendroLink[]; clusters: Array<[number, number]> } {
  if (max < 2 || links.length < 1) return { links, clusters: [] }
  // a tree of n rows has n − 1 merges: at most n clusters
  const clades = Math.min(max, links.length + 1)
  const cut = clades <= 1 ? Infinity : [...links].sort((p, q) => q.h - p.h)[clades - 2].h
  const clusters: Array<[number, number]> = []
  const kept: DendroLink[] = []
  // a child below the cut: a leaf, or a subtree (more than one row) that collapses
  const below = (h: number, sp: [number, number]): boolean => h < cut || sp[1] === sp[0]
  for (const l of links) {
    if (l.h < cut) continue
    const ca = below(l.ha, l.sa)
    const cb = below(l.hb, l.sb)
    if (ca) clusters.push(l.sa)
    if (cb) clusters.push(l.sb)
    kept.push(ca || cb ? { ...l, ha: ca ? 0 : l.ha, hb: cb ? 0 : l.hb } : l)
  }
  clusters.sort((p, q) => p[0] - q[0])
  return { links: kept, clusters }
}

/** A tree's links as one polyline (null-separated): each child's branch up to its merge's height,
 *  then the bar joining the two. `alongX`:
 *  positions along x, heights up y (a tree above the cells); else positions along y, heights
 *  across x (a tree to their right). */
export function treeLine(
  links: DendroLink[],
  alongX: boolean
): { x: Array<number | null>; y: Array<number | null> } {
  const x: Array<number | null> = []
  const y: Array<number | null> = []
  const path = (pts: number[][]): void => {
    for (const [pos, h] of pts) {
      x.push(alongX ? pos : h)
      y.push(alongX ? h : pos)
    }
    x.push(null)
    y.push(null)
  }
  for (const l of links)
    path([
      [l.a, l.ha],
      [l.a, l.h],
      [l.b, l.h],
      [l.b, l.hb]
    ])
  return { x, y }
}

/** Where a side's cluster bars sit, for clicking one: along x (above the cells) or along y (to
 *  their right); the cells' end on the other axis (paper share), the row (or column) count, and
 *  each cluster's first and last row. */
export interface GeneBars {
  alongX: boolean
  /** the cells' far edge across the bars: xEnd for bars on the right, yEnd for bars on top */
  edge: number
  /** the cells' end along the bars (paper share): yEnd on the right, xEnd on top */
  span: number
  n: number
  clusters: Array<[number, number]>
}

/** The gene cluster under a pointer, by its rows (first, last), or null. `px`/`py`: the pointer
 *  in the plot area's pixels (y down); `w`/`h`: the plot area's size. */
export function barAt(
  b: GeneBars,
  px: number,
  py: number,
  w: number,
  h: number
): [number, number] | null {
  const SLOP = 2
  const near = DENDRO_GAP_PX - SLOP
  const far = DENDRO_GAP_PX + CLUSTER_BAR_PX + SLOP
  // across: the pointer's distance out from the cells' edge; along: its share along the rows
  const across = b.alongX ? h - py - b.edge * h : px - b.edge * w
  const along = b.alongX ? px / w : 1 - py / h
  if (across < near || across > far || along < 0 || along > b.span) return null
  const row = Math.min(b.n - 1, Math.floor((along / b.span) * b.n))
  return b.clusters.find(([s0, s1]) => row >= s0 && row <= s1) ?? null
}
