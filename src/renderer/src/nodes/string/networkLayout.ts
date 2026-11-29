/** The STRING network's geometry, pure: its force-directed layout (one global
 *  Fruchterman–Reingold, deterministic, rescaled to a uniform node gap) and the cluster
 *  territories' hulls (convex hull, offset outward into a rounded blob). */

/** Deterministic PRNG (mulberry32) so a network's layout is stable across re-renders. */
function rng32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Data-space gap between neighbouring nodes (uniform post-layout scale). */
export const NODE_GAP = 0.5

/** Layout dials for the force sim. After the median-nearest-neighbour rescale these act on the
 *  RATIO of intra- to inter-cluster distance, so they behave like:
 *   - TIGHTNESS: edge-attraction strength — higher packs each cluster tighter (and pulls linked
 *     clusters closer). 1 = neutral.
 *   - SPARSENESS: node-repulsion strength — higher pushes nodes (and clusters) further apart. 1 = neutral. */
const TIGHTNESS = 0.1
const SPARSENESS = 0.1

/** Centre points on the origin and scale so their median nearest-neighbour distance == NODE_GAP
 *  (consistent node spacing). Mutates the arrays in place. */
function scaleToGap(x: number[], y: number[]): void {
  const n = x.length
  if (n === 0) return
  let cx = 0
  let cy = 0
  for (let i = 0; i < n; i++) {
    cx += x[i]
    cy += y[i]
  }
  cx /= n
  cy /= n
  for (let i = 0; i < n; i++) {
    x[i] -= cx
    y[i] -= cy
  }
  const nn: number[] = []
  for (let i = 0; i < n; i++) {
    let best = Infinity
    for (let j = 0; j < n; j++) {
      if (i === j) continue
      const d = Math.hypot(x[i] - x[j], y[i] - y[j])
      if (d < best) best = d
    }
    if (Number.isFinite(best)) nn.push(best)
  }
  const sorted = nn.slice().sort((a, b) => a - b)
  const medNN = sorted.length ? sorted[sorted.length >> 1] : 1
  const scale = medNN > 1e-6 ? NODE_GAP / medNN : 1
  for (let i = 0; i < n; i++) {
    x[i] *= scale
    y[i] *= scale
  }
}

/**
 * Strength-mode layout for the (already singleton-free) node set: ONE global Fruchterman–Reingold
 * over ALL edges, so every edge (weak inter-cluster bridges included) pulls its endpoints together
 * and connected clusters stay adjacent with no overstretched links.
 */
export function layoutNetwork(
  n: number,
  edges: [number, number][],
  seed: number
): { x: number[]; y: number[] } {
  if (n === 0) return { x: [], y: [] }
  const c = fruchtermanReingold(n, edges, seed)
  const x = c.x.slice()
  const y = c.y.slice()
  scaleToGap(x, y)
  return { x, y }
}

/** Convex hull (Andrew's monotone chain), returned counter-clockwise. Points ≤2 pass through. */
export function convexHull(points: [number, number][]): [number, number][] {
  const pts = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1])
  if (pts.length < 3) return pts
  const cross = (o: number[], a: number[], b: number[]): number =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lower: [number, number][] = []
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0)
      lower.pop()
    lower.push(p)
  }
  const upper: [number, number][] = []
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i]
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0)
      upper.pop()
    upper.push(p)
  }
  lower.pop()
  upper.pop()
  return lower.concat(upper)
}

/**
 * Rounded outward offset of a convex hull by `R` — the Minkowski sum of the (CCW) hull with a disk
 * of radius R. Every vertex becomes an arc of radius R spanning its exterior angle, joined by
 * straight sides offset R outward. Handles degenerate hulls: 1 point → circle, 2 points → capsule,
 * so tiny/near-collinear clusters still read as a rounded blob covering their nodes. Closed ring.
 */
export function offsetHull(hull: [number, number][], R: number, steps = 6): [number, number][] {
  const n = hull.length
  if (n === 0) return []
  if (n === 1) {
    const [cx, cy] = hull[0]
    const out: [number, number][] = []
    const m = steps * 4
    for (let i = 0; i <= m; i++) {
      const a = (i / m) * 2 * Math.PI
      out.push([cx + R * Math.cos(a), cy + R * Math.sin(a)])
    }
    return out
  }
  // Outward normal of edge i (v[i]→v[i+1]); for a CCW hull that's the edge dir rotated −90°.
  const norm = (i: number): [number, number] => {
    const a = hull[i]
    const b = hull[(i + 1) % n]
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const d = Math.hypot(dx, dy) || 1e-6
    return [dy / d, -dx / d]
  }
  const out: [number, number][] = []
  for (let i = 0; i < n; i++) {
    const nPrev = norm((i - 1 + n) % n) // edge into vertex i
    const nCur = norm(i) // edge out of vertex i
    const a0 = Math.atan2(nPrev[1], nPrev[0])
    let a1 = Math.atan2(nCur[1], nCur[0])
    while (a1 < a0) a1 += 2 * Math.PI // sweep CCW (outward) from the incoming to the outgoing normal
    const span = a1 - a0
    const segs = Math.max(1, Math.ceil((span / (Math.PI / 2)) * steps))
    const [vx, vy] = hull[i]
    for (let s = 0; s <= segs; s++) {
      const a = a0 + (span * s) / segs
      out.push([vx + R * Math.cos(a), vy + R * Math.sin(a)])
    }
  }
  if (out.length) out.push(out[0])
  return out
}

/** Fruchterman–Reingold force layout with a light pull toward the origin for compactness. Seeded +
 *  fixed iterations for a stable result. Run once over the whole graph. */
function fruchtermanReingold(
  n: number,
  edges: [number, number][],
  seed: number
): { x: number[]; y: number[] } {
  const rand = rng32(seed)
  const k = Math.sqrt(1 / Math.max(1, n))
  const x = Array.from({ length: n }, () => rand() - 0.5)
  const y = Array.from({ length: n }, () => rand() - 0.5)
  let temp = 0.1
  const iters = 500
  const gravity = 0.4
  for (let it = 0; it < iters; it++) {
    const dx = new Array(n).fill(0)
    const dy = new Array(n).fill(0)
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const ddx = x[i] - x[j]
        const ddy = y[i] - y[j]
        const dist = Math.hypot(ddx, ddy) || 1e-4
        const rep = ((k * k) / dist) * SPARSENESS
        const ux = ddx / dist
        const uy = ddy / dist
        dx[i] += ux * rep
        dy[i] += uy * rep
        dx[j] -= ux * rep
        dy[j] -= uy * rep
      }
    for (const [a, b] of edges) {
      const ddx = x[a] - x[b]
      const ddy = y[a] - y[b]
      const dist = Math.hypot(ddx, ddy) || 1e-4
      const att = ((dist * dist) / k) * TIGHTNESS
      const ux = ddx / dist
      const uy = ddy / dist
      dx[a] -= ux * att
      dy[a] -= uy * att
      dx[b] += ux * att
      dy[b] += uy * att
    }
    for (let i = 0; i < n; i++) {
      dx[i] -= x[i] * gravity
      dy[i] -= y[i] * gravity
      const d = Math.hypot(dx[i], dy[i]) || 1e-4
      const lim = Math.min(d, temp)
      x[i] += (dx[i] / d) * lim
      y[i] += (dy[i] / d) * lim
    }
    temp *= 0.98
  }
  return { x, y }
}
