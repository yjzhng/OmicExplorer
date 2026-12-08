/** A right-angled route's corners cut at 45° (the ELK layout's, elk.ts), as a circuit board's
 *  traces turn. Pure. */

type Pt = { x: number; y: number }

/** Each inner corner of `pts` replaced by a 45° cut of at most `size` px (less where a run either
 *  side is short: half of it). */
export function chamfer(pts: readonly Pt[], size: number): Pt[] {
  if (pts.length < 3) return [...pts]
  const out: Pt[] = [pts[0]]
  for (let k = 1; k < pts.length - 1; k++) {
    const [a, p, b] = [pts[k - 1], pts[k], pts[k + 1]]
    const la = Math.hypot(p.x - a.x, p.y - a.y)
    const lb = Math.hypot(b.x - p.x, b.y - p.y)
    const c = Math.min(size, la / 2, lb / 2)
    if (c < 0.5) {
      out.push(p)
      continue
    }
    out.push(
      { x: p.x - ((p.x - a.x) / la) * c, y: p.y - ((p.y - a.y) / la) * c },
      { x: p.x + ((b.x - p.x) / lb) * c, y: p.y + ((b.y - p.y) / lb) * c }
    )
  }
  out.push(pts[pts.length - 1])
  return out
}
