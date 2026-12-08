/** A KEGG map on KEGG's own coordinates, for the pathway map's minimal drawing (figure.ts): every
 *  entry where KEGG draws it, at its size — a gene box, a compound's dot, a link to another map,
 *  a complex's outline round its members — and the edges straight between them: the relations
 *  (activation, inhibition, binding…) and, on a metabolic map, each reaction from substrate to
 *  product (its enzyme's box sits on the line, as KEGG draws it). Nothing merged or moved: a
 *  molecule KEGG draws twice is two boxes. Pure. */
import { PLOT_TEXT, plotFontCss } from '../../ui/app/theme'
import { fitText } from '../../ui/plot/legendChips'
import type { PathLayout } from './figure'
import { edgeOf, type PathEdge, type PathGraph, type PathNode } from './graph'
import type { Kgml, KgmlEntry } from './kgml'

/** The least and most scale the map is drawn at (past the least, the tile scrolls), the inset
 *  and the colour bar's room — as the drawn layout's (figure.ts). */
const MIN_SCALE = 0.6
const MAX_SCALE = 1.2
const PAD = 12
const BAR_W = 70
/** A compound's dot, px on KEGG's map (its label sits beside it, as KEGG's). */
const DOT = 4

type Pt = { x: number; y: number }
type Box = { x: number; y: number; w: number; h: number }

/** Where the line from a box's centre toward `to` leaves the box (a dot: its circle). */
function exitOf(b: Box, dot: boolean, to: Pt): Pt {
  const dx = to.x - b.x
  const dy = to.y - b.y
  const d = Math.hypot(dx, dy)
  if (!d) return { x: b.x, y: b.y }
  if (dot) return { x: b.x + (dx / d) * DOT, y: b.y + (dy / d) * DOT }
  const t = Math.min(dx ? b.w / 2 / Math.abs(dx) : Infinity, dy ? b.h / 2 / Math.abs(dy) : Infinity)
  return { x: b.x + dx * Math.min(1, t), y: b.y + dy * Math.min(1, t) }
}

export function placeKegg(
  kgml: Kgml,
  compounds: Record<string, string>,
  /** the width the tile has, px */
  boxW: number
): { graph: PathGraph; layout: PathLayout } {
  const byEntry = new Map(kgml.entries.map((e) => [e.id, e]))
  const nodes: PathNode[] = []
  const boxes = new Map<string, Box>()
  const dots = new Set<string>()
  const keep = (e: KgmlEntry): boolean =>
    !!e.box &&
    !(e.kind === 'map' && /^TITLE:/.test(e.label)) &&
    (e.kind !== 'gene' || e.names.length > 0)
  for (const e of kgml.entries) {
    if (!keep(e)) continue
    const names =
      e.kind === 'group'
        ? [...new Set((e.components ?? []).flatMap((c) => byEntry.get(c)?.names ?? []))]
        : e.names
    const id = `e:${e.id}`
    nodes.push({ id, kind: e.kind, label: e.label, names })
    if (e.kind === 'compound') {
      dots.add(id)
      boxes.set(id, { x: e.box!.x, y: e.box!.y, w: 2 * DOT, h: 2 * DOT })
    } else boxes.set(id, { ...e.box! })
  }
  const edges: PathEdge[] = []
  const seen = new Set<string>()
  const link = (a: string, b: string, e: Omit<PathEdge, 'from' | 'to'>): void => {
    const [from, to] = [`e:${a}`, `e:${b}`]
    const key = `${from}>${to}>${e.kind}`
    if (from === to || !boxes.has(from) || !boxes.has(to) || seen.has(key)) return
    seen.add(key)
    edges.push({ from, to, ...e })
  }
  const metabolic = kgml.reactions.length > 0
  for (const r of kgml.relations) {
    // a metabolic map's enzyme–enzyme relations repeat its reactions
    if (metabolic && r.subtypes.every((s) => s === 'compound')) continue
    link(r.from, r.to, edgeOf(r.subtypes))
  }
  for (const r of kgml.reactions)
    for (const s of r.substrates)
      for (const p of r.products)
        link(
          s,
          p,
          r.reversible ? { kind: 'bind', dashed: false } : { kind: 'react', dashed: false }
        )

  // the map's extent, from its top left
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const b of boxes.values()) {
    x0 = Math.min(x0, b.x - b.w / 2)
    y0 = Math.min(y0, b.y - b.h / 2)
    x1 = Math.max(x1, b.x + b.w / 2)
    y1 = Math.max(y1, b.y + b.h / 2)
  }
  if (!Number.isFinite(x0)) [x0, y0, x1, y1] = [0, 0, 1, 1]
  const pos = new Map<string, Pt>()
  const size = new Map<string, { w: number; h: number }>()
  for (const [id, b] of boxes) {
    pos.set(id, { x: b.x - x0, y: b.y - y0 })
    size.set(id, { w: b.w, h: b.h })
  }
  const paths = edges.map((e) => {
    const [a, b] = [boxes.get(e.from)!, boxes.get(e.to)!]
    const pa = exitOf(a, dots.has(e.from), b)
    const pb = exitOf(b, dots.has(e.to), a)
    return [
      { x: pa.x - x0, y: pa.y - y0 },
      { x: pb.x - x0, y: pb.y - y0 }
    ]
  })
  // labels fit to their boxes (a compound's and a map link's in the smaller font, a compound's
  // beside its dot)
  const font = `${PLOT_TEXT.label}px ${plotFontCss()}`
  const small = `${PLOT_TEXT.dense}px ${plotFontCss()}`
  const labels = new Map<string, string>()
  for (const n of nodes) {
    const b = boxes.get(n.id)!
    if (n.kind === 'compound')
      labels.set(
        n.id,
        fitText(compounds[n.names[0]] ?? n.names[0].replace(/^cpd:|^gl:/, ''), 120, small)
      )
    else if (n.kind === 'map') labels.set(n.id, fitText(n.label, Math.max(10, b.w - 4), small))
    else if (n.kind === 'gene') labels.set(n.id, fitText(n.label, Math.max(10, b.w - 4), font))
    else labels.set(n.id, '')
  }
  const width = x1 - x0
  const height = y1 - y0
  const room = Math.max(300, boxW - BAR_W - 2 * PAD)
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, room / Math.max(1, width)))
  return {
    graph: { title: kgml.title, nodes, edges },
    layout: { labels, size, laid: { pos, paths, width, height }, scale, placed: true }
  }
}
