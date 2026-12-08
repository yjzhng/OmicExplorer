/** A Reactome diagram's figure, on Reactome's own curated layout, drawn in the pathway map's
 *  minimal style (figure.ts): compartments as faint named outlines; an entity a box striped by
 *  its measured genes' log₂FC (grey where not called, plain where not measured), a chemical a
 *  pill, a link to another pathway a dashed pill; a reaction a small square, its inputs running
 *  in, an arrow out to each output, a catalyst a dotted line ending in a ring, an activator an
 *  arrow, an inhibitor a bar. A subpathway lit, its reactions and their entities are drawn, the
 *  rest faded.
 *
 *  Drawn at its own scale — the diagram fitted to the tile's width, but no smaller than
 *  MIN_SCALE, past which the tile scrolls. */
import { PALETTES, PLOT_TEXT, plotBase, plotFontCss } from '../../ui/app/theme'
import { divergeColor } from '../../ui/color/colormap'
import { type PaletteRef, paletteScale } from '../../ui/color/palettes'
import { tooltip } from '../../ui/plot/condTooltip'
import { fitText } from '../../ui/plot/legendChips'
import { lightness, NOT_CALLED, type PathFigure } from './figure'
import { svgPath } from './hoverDim'
import type { Stripe } from './maps'

type Reply = Awaited<ReturnType<typeof window.api.reactomeMap>>
export type ReactomeNode = NonNullable<Reply['nodes']>[number]
export type ReactomeReaction = NonNullable<Reply['reactions']>[number]

/** The least and most scale the diagram is drawn at, the inset, room for the colour bar. */
const MIN_SCALE = 0.6
const MAX_SCALE = 1
const PAD = 12
const BAR_W = 70
/** A reaction square's half-side, a head's length and half-width, a bar's half-width, a ring's
 *  radius — px in the diagram's own units. */
const SQ = 4
const HEAD_L = 9
const HEAD_W = 5
const BAR_HALF = 8
const RING = 4
const FADED = 0.18
const BOX_PREFIX = 'pr:'

type Pt = { x: number; y: number }

const fmtFc = (v: number): string => (v >= 0 ? '+' : '') + v.toFixed(2)

/** Where the segment from a box's centre toward `to` leaves the box. */
function exitOf(n: ReactomeNode, to: Pt): Pt {
  const cx = n.x + n.w / 2
  const cy = n.y + n.h / 2
  const dx = to.x - cx
  const dy = to.y - cy
  if (!dx && !dy) return { x: cx, y: cy }
  const t = Math.min(dx ? n.w / 2 / Math.abs(dx) : Infinity, dy ? n.h / 2 / Math.abs(dy) : Infinity)
  return { x: cx + dx * Math.min(1, t), y: cy + dy * Math.min(1, t) }
}

/** An entity's short name: Reactome's, less its compartment ("EGFR [plasma membrane]") and
 *  modifications ("p-Y1068 EGFR" → "EGFR"). */
export const shortName = (label: string): string =>
  label
    .replace(/\s*\[[^\]]*\]\s*$/, '')
    .replace(/^(p-|ub-|me\d?-|ac-)\S+\s+/i, '')
    .trim()

/** A label broken onto up to two lines that fit `w` px. */
function twoLines(text: string, w: number, font: string): string {
  const one = fitText(text, w, font)
  if (one === text) return text
  const words = text.split(/(?<=[\s:/,-])/)
  let first = ''
  for (const wd of words) {
    if (fitText(first + wd, w, font) !== first + wd) break
    first += wd
  }
  if (!first) return one
  return `${first.trim()}<br>${fitText(text.slice(first.length).trim(), w, font)}`
}

export function reactomeFigure(opts: {
  reply: Reply
  stripes: Map<string, Stripe[]>
  palette: PaletteRef
  end: number
  mode: 'dark' | 'light'
  boxW: number
  /** the subpathway lit, by id; null = none */
  focus: string | null
}): PathFigure & { scale: number } {
  const { reply, stripes, palette, end, mode, boxW, focus } = opts
  const p = PALETTES[mode]
  const nodes = reply.nodes ?? []
  const reactions = reply.reactions ?? []
  const comps = reply.compartments ?? []
  const byId = new Map(nodes.map((n) => [n.id, n]))
  // the diagram's extent
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const b of [...nodes, ...comps]) {
    x0 = Math.min(x0, b.x)
    y0 = Math.min(y0, b.y)
    x1 = Math.max(x1, b.x + b.w)
    y1 = Math.max(y1, b.y + b.h)
  }
  if (!Number.isFinite(x0)) [x0, y0, x1, y1] = [0, 0, 1, 1]
  const room = Math.max(300, boxW - BAR_W - 2 * PAD)
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, room / Math.max(1, x1 - x0)))
  const fontCss = plotFontCss()
  const font = `${PLOT_TEXT.dense}px ${fontCss}`

  // the lit subpathway: its reactions, and every entity in one
  const litR = new Set<number>()
  const litN = new Set<number>()
  const proc = focus ? reply.processes?.find((pr) => pr.id === focus) : undefined
  if (proc) {
    for (const rid of proc.reactions) litR.add(rid)
    for (const r of reactions)
      if (litR.has(r.rid))
        for (const id of [
          ...r.inputs,
          ...r.outputs,
          ...r.catalysts,
          ...r.activators,
          ...r.inhibitors
        ])
          litN.add(id)
  }
  const fadeN = (id: number): boolean => !!proc && !litN.has(id)
  const fadeR = (rid: number): boolean => !!proc && !litR.has(rid)

  const colorOf = divergeColor(end, palette)
  const stripeColor = (s: Stripe): string => (s.read.signf ? colorOf(s.read.log2FC) : NOT_CALLED)
  const ink = mode === 'dark' ? '#d0d0d0' : '#5a5a5a'
  const shapes: Record<string, unknown>[] = []
  const annotations: Record<string, unknown>[] = []
  const data: Record<string, unknown>[] = []
  const genesOf = new Map<string, string[]>()
  // every mark's keys, for the hover's dimming (hoverDim.ts): an entity's `n:<id>`, a reaction's
  // (its point and every line of it) `r:<rid>`; a compartment's none
  const shapeKeys: string[][] = []
  const annKeys: string[][] = []
  const shape = (keys: string[], s: Record<string, unknown>): void => {
    shapes.push(s)
    shapeKeys.push(keys)
  }
  const note = (keys: string[], a: Record<string, unknown>): void => {
    annotations.push(a)
    annKeys.push(keys)
  }

  // compartments: faint outlines, named at their top left
  for (const c of comps) {
    shape([], {
      type: 'rect',
      x0: c.x,
      x1: c.x + c.w,
      y0: c.y,
      y1: c.y + c.h,
      line: { color: p.border, width: 1.5 },
      fillcolor: 'rgba(0,0,0,0)',
      layer: 'below'
    })
    note([], {
      text: c.name,
      x: c.x + 6 / scale,
      y: c.y + 4 / scale,
      xanchor: 'left',
      yanchor: 'top',
      showarrow: false,
      font: { size: PLOT_TEXT.label, color: p.textMuted }
    })
  }

  // reactions: each its point and its lines in and out, as shapes of its own
  const ends = (a: Pt, b: Pt, back: number): { tip: Pt; base: Pt; ux: number; uy: number } => {
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
    const ux = (b.x - a.x) / len
    const uy = (b.y - a.y) / len
    return { tip: b, base: { x: b.x - ux * back, y: b.y - uy * back }, ux, uy }
  }
  for (const r of reactions) {
    const keys = [`r:${r.rid}`]
    const opacity = fadeR(r.rid) ? FADED : 1
    const at = { x: r.x, y: r.y }
    const line = (a: Pt, b: Pt, dash: string): void =>
      shape(keys, {
        type: 'path',
        path: svgPath([a, b]),
        line: { color: ink, width: 1, dash },
        opacity,
        layer: 'above'
      })
    const head = (tip: Pt, base: Pt, ux: number, uy: number): void =>
      shape(keys, {
        type: 'path',
        path: `${svgPath([
          tip,
          { x: base.x - uy * HEAD_W, y: base.y + ux * HEAD_W },
          { x: base.x + uy * HEAD_W, y: base.y - ux * HEAD_W }
        ])} Z`,
        fillcolor: ink,
        line: { color: ink, width: 0 },
        opacity,
        layer: 'above'
      })
    const from = (id: number): Pt | null => {
      const n = byId.get(id)
      return n ? exitOf(n, at) : null
    }
    for (const id of r.inputs) {
      const a = from(id)
      if (a) line(a, at, 'solid')
    }
    for (const id of r.outputs) {
      const n = byId.get(id)
      if (!n) continue
      const b = exitOf(n, at)
      const { base, ux, uy } = ends(at, b, HEAD_L)
      line(at, base, 'solid')
      head(b, base, ux, uy)
    }
    for (const id of r.catalysts) {
      const a = from(id)
      if (!a) continue
      const { base } = ends(a, at, RING + SQ)
      line(a, base, 'dot')
      shape(keys, {
        type: 'circle',
        x0: base.x - RING,
        x1: base.x + RING,
        y0: base.y - RING,
        y1: base.y + RING,
        fillcolor: p.bg,
        line: { color: ink, width: 1 },
        opacity,
        layer: 'above'
      })
    }
    for (const id of r.activators) {
      const a = from(id)
      if (!a) continue
      const { tip, base, ux, uy } = ends(a, at, HEAD_L + SQ)
      line(a, base, 'dash')
      head({ x: tip.x - ux * SQ, y: tip.y - uy * SQ }, base, ux, uy)
    }
    for (const id of r.inhibitors) {
      const a = from(id)
      if (!a) continue
      const { base, ux, uy } = ends(a, at, SQ + 2)
      line(a, base, 'dash')
      shape(keys, {
        type: 'path',
        path: svgPath([
          { x: base.x - uy * BAR_HALF, y: base.y + ux * BAR_HALF },
          { x: base.x + uy * BAR_HALF, y: base.y - ux * BAR_HALF }
        ]),
        line: { color: ink, width: 1.8 },
        opacity,
        layer: 'above'
      })
    }
    // the reaction's point, over its lines
    shape(keys, {
      type: 'rect',
      x0: at.x - SQ,
      x1: at.x + SQ,
      y0: at.y - SQ,
      y1: at.y + SQ,
      fillcolor: p.bg,
      line: { color: ink, width: 1 },
      opacity,
      layer: 'above'
    })
  }

  // entities
  for (const n of nodes) {
    const op = fadeN(n.id) ? FADED : 1
    const nk = [`n:${n.id}`]
    const nx0 = n.x
    const nx1 = n.x + n.w
    const ny0 = n.y
    const ny1 = n.y + n.h
    const name = shortName(n.label)
    const text = twoLines(name, Math.max(10, n.w * scale - 6), font)
    if (n.kind !== 'gene') {
      shape(nk, {
        type: 'path',
        path: pill(nx0, ny0, nx1, ny1),
        line: { color: p.textMuted, width: 1, dash: n.kind === 'map' ? 'dot' : 'solid' },
        fillcolor: p.bg,
        opacity: op,
        layer: 'above'
      })
      note(nk, {
        text,
        x: (nx0 + nx1) / 2,
        y: (ny0 + ny1) / 2,
        showarrow: false,
        opacity: op,
        font: { size: PLOT_TEXT.dense, color: p.textMuted }
      })
      continue
    }
    const key = String(n.id)
    const ss = stripes.get(key) ?? []
    if (ss.length) {
      const w = n.w / ss.length
      ss.forEach((st, k) =>
        shape(nk, {
          type: 'rect',
          x0: nx0 + k * w,
          x1: nx0 + (k + 1) * w,
          y0: ny0,
          y1: ny1,
          fillcolor: stripeColor(st),
          line: { width: 0 },
          opacity: op,
          layer: 'above'
        })
      )
    }
    shape(nk, {
      type: 'rect',
      x0: nx0,
      x1: nx1,
      y0: ny0,
      y1: ny1,
      line: { color: ss.length ? ink : p.textMuted, width: ss.length ? 1 : 0.8 },
      fillcolor: ss.length ? 'rgba(0,0,0,0)' : p.bg,
      opacity: op,
      layer: 'above'
    })
    const light = ss.length
      ? ss.reduce((a, st) => a + lightness(stripeColor(st)), 0) / ss.length > 0.55
      : mode === 'light'
    note(nk, {
      text,
      x: (nx0 + nx1) / 2,
      y: (ny0 + ny1) / 2,
      showarrow: false,
      opacity: op,
      font: { size: PLOT_TEXT.dense, color: light ? '#111' : '#f4f4f4' }
    })
    const hid = BOX_PREFIX + key
    genesOf.set(
      hid,
      ss.map((st) => st.read.uniqID)
    )
    const xs = [nx0, nx1, nx1, nx0, nx0]
    data.push({
      type: 'scatter',
      mode: 'lines',
      __oeNoLabel: true,
      x: xs,
      y: [ny0, ny0, ny1, ny1, ny0],
      fill: 'toself',
      fillcolor: 'rgba(0,0,0,0)',
      line: { width: 0 },
      hoveron: 'fills',
      hoverinfo: 'text',
      text: tooltip(
        {
          title: n.label,
          conds: [
            [ss.length ? `${ss.length} of ${n.accs.length} proteins measured` : 'not measured', '']
          ],
          values: ss.map((st) => [
            st.name,
            `${fmtFc(st.read.log2FC)}${st.read.signf ? '' : ' (not called)'}`
          ])
        },
        p.textMuted
      ),
      __oeOwnIds: true,
      __oeId: hid,
      customdata: xs.map(() => hid),
      showlegend: false
    })
  }

  data.push({
    type: 'scatter',
    mode: 'markers',
    x: [null],
    y: [null],
    hoverinfo: 'skip',
    showlegend: false,
    marker: {
      color: [0],
      colorscale: paletteScale(palette),
      cmin: -end,
      cmax: end,
      showscale: true,
      colorbar: {
        title: { text: 'log₂FC', side: 'right', font: { size: PLOT_TEXT.tick } },
        thickness: 10,
        lenmode: 'pixels',
        len: 120,
        x: 1,
        xanchor: 'left',
        xpad: 12,
        y: 1,
        yanchor: 'top',
        outlinewidth: 0,
        tickfont: { size: PLOT_TEXT.tick }
      }
    }
  })
  const plotW = (x1 - x0 + 2 * PAD) * scale
  const plotH = Math.max(140, (y1 - y0 + 2 * PAD) * scale)
  const layout: Record<string, unknown> = {
    ...plotBase(p),
    // its size given: the box it's drawn in is sized to it (MapChart), and a pinch scales the
    // drawing, not the layout
    width: Math.ceil(plotW + BAR_W),
    height: Math.ceil(plotH),
    showlegend: false,
    margin: { l: 0, r: BAR_W, t: 0, b: 0, autoexpand: false },
    xaxis: { visible: false, range: [x0 - PAD, x1 + PAD], fixedrange: true },
    yaxis: { visible: false, range: [y0 - PAD + plotH / scale, y0 - PAD], fixedrange: true },
    shapes: shapes.map((s) => ({ xref: 'x', yref: 'y', ...s })),
    annotations: annotations.map((a) => ({ xref: 'x', yref: 'y', ...a })),
    hovermode: 'closest'
  }
  return {
    data,
    layout,
    genesOf,
    width: Math.ceil(plotW + BAR_W),
    height: Math.ceil(plotH),
    scale,
    hover: { shapes: shapeKeys, annotations: annKeys, lit: hoverLit(nodes, reactions) }
  }
}

/** What hovering each protein box lights (hoverDim.ts): every reaction it's in — its point and
 *  lines — and every entity in those. */
function hoverLit(nodes: ReactomeNode[], reactions: ReactomeReaction[]): Map<string, Set<string>> {
  const inR = new Map<number, ReactomeReaction[]>()
  for (const r of reactions)
    for (const id of [...r.inputs, ...r.outputs, ...r.catalysts, ...r.activators, ...r.inhibitors])
      inR.set(id, [...(inR.get(id) ?? []), r])
  const out = new Map<string, Set<string>>()
  for (const n of nodes) {
    if (n.kind !== 'gene') continue
    const keys = new Set([`n:${n.id}`])
    for (const r of inR.get(n.id) ?? []) {
      keys.add(`r:${r.rid}`)
      for (const id of [
        ...r.inputs,
        ...r.outputs,
        ...r.catalysts,
        ...r.activators,
        ...r.inhibitors
      ])
        keys.add(`n:${id}`)
    }
    out.set(BOX_PREFIX + n.id, keys)
  }
  return out
}

/** A pill (fully rounded ends) as an SVG path. */
function pill(x0: number, y0: number, x1: number, y1: number): string {
  const r = Math.min((y1 - y0) / 2, (x1 - x0) / 2)
  return (
    `M${x0 + r},${y0} L${x1 - r},${y0} Q${x1},${y0} ${x1},${y0 + r} L${x1},${y1 - r} ` +
    `Q${x1},${y1} ${x1 - r},${y1} L${x0 + r},${y1} Q${x0},${y1} ${x0},${y1 - r} ` +
    `L${x0},${y0 + r} Q${x0},${y0} ${x0 + r},${y0} Z`
  )
}
