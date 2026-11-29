/** How wide the Curve fit window's value chips are drawn: measured from their longest label in the
 *  chip font, so a chip set lines up as one column. */

/** The width a chip needs for the longest of `labels` (600 11px, 4px padding each side, 1px borders),
 *  at least 28px, at most 160px. */
export function chipWidth(labels: string[]): number {
  const ctx = document.createElement('canvas').getContext('2d')
  let w = 0
  if (ctx) {
    ctx.font = `600 11px ${getComputedStyle(document.body).fontFamily}`
    for (const l of labels) w = Math.max(w, ctx.measureText(l).width)
  } else w = Math.max(0, ...labels.map((l) => l.length)) * 6.5
  return Math.min(160, Math.max(28, Math.ceil(w) + 10))
}
