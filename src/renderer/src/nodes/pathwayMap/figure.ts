/** The pathway map's figure: its graph (graph.ts) laid out afresh (by ELK: elk.ts, autoLayout.ts)
 *  or on its source's coordinates (placed.ts), and drawn
 *  minimal — a gene or complex a small box, striped by its measured genes' log₂FC (grey where not
 *  called, plain where not measured); a compound its name in muted text; a link to another map its
 *  name in a dashed outline; arrows for activation, a bar for inhibition, a plain line for binding,
 *  dashed where indirect, a modification (+p) written by its edge.
 *
 *  Drawn at its own scale (px = layout px × `scale`): the tile scrolls past it, as the other
 *  plots do past their least size. */
import { PALETTES, PLOT_TEXT, plotBase, plotFontCss } from '../../ui/app/theme'
import { divergeColor } from '../../ui/color/colormap'
import { type PaletteRef, paletteScale } from '../../ui/color/palettes'
import { tooltip } from '../../ui/plot/condTooltip'
import { fitText, measureText } from '../../ui/plot/legendChips'
import type { PathEdge, PathGraph, PathNode } from './graph'
import type { Laid, LEdge, LNode } from './elk'
import { type HoverLit, svgPath } from './hoverDim'
import type { Stripe } from './maps'

/** A gene box's height and side padding, a label's longest, px at scale 1. */
const BOX_H = 18
const BOX_PAD = 6
const LABEL_MAX = 160
/** Gaps between neighbours in a layer and between layers, and the figure's inset. */
const NODE_GAP = 10
const LAYER_GAP = 34
const PAD = 12
/** The least scale the map is drawn at (past it, the tile scrolls) and the most. */
const MIN_SCALE = 0.6
const MAX_SCALE = 1
/** Room on the right for the colour bar, px. */
const BAR_W = 70
/** An arrowhead's length and half-width, an inhibition bar's half-width, px at scale 1. */
const HEAD_L = 6
const HEAD_W = 3.5
const BAR_HALF = 5
/** A gene not called: grey, whatever its fold change. */
export const NOT_CALLED = '#c8c8c8'
const BOX_PREFIX = 'pw:'
/** A reaction point's side, px at scale 1. */
const REACTION = 8

type Pt = { x: number; y: number }

/** How firmly an edge points down in the layout: the flow (activation, a reaction) most, a
 *  regulator's inhibition less, a binding and anything indirect least — so a feedback loop's
 *  regulator is what gives way. */
export const layoutEdge = (e: PathEdge): PathEdge & { w: number } => ({
  ...e,
  w:
    (e.kind === 'activate' || e.kind === 'react' || e.kind === 'consume'
      ? 3
      : e.kind === 'inhibit'
        ? 1
        : 0.5) * (e.dashed ? 0.5 : 1)
})

const fmtFc = (v: number): string => (v >= 0 ? '+' : '') + v.toFixed(2)

/** A colour's lightness (0–1), for dark or light text over it. */
export function lightness(c: string): number {
  let r = 0
  let g = 0
  let b = 0
  const hex = /^#([0-9a-f]{6})$/i.exec(c)
  if (hex) {
    const n = parseInt(hex[1], 16)
    ;[r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  } else {
    const m = /rgba?\(([^)]+)\)/.exec(c)
    if (m) [r, g, b] = m[1].split(',').map((x) => Number(x.trim()))
  }
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255
}

/** A rounded rectangle as an SVG path. */
function rounded(x0: number, y0: number, x1: number, y1: number, r: number): string {
  const q = Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2)
  return (
    `M${x0 + q},${y0} L${x1 - q},${y0} Q${x1},${y0} ${x1},${y0 + q} L${x1},${y1 - q} ` +
    `Q${x1},${y1} ${x1 - q},${y1} L${x0 + q},${y1} Q${x0},${y1} ${x0},${y1 - q} ` +
    `L${x0},${y0 + q} Q${x0},${y0} ${x0 + q},${y0} Z`
  )
}

export interface PathFigure {
  data: Record<string, unknown>[]
  layout: Record<string, unknown>
  /** a box's hover id → its measured genes' uniqIDs, for a click */
  genesOf: Map<string, string[]>
  /** the figure's size, px */
  width: number
  height: number
  /** what a box's hover lights, the rest dimmed (hoverDim.ts) */
  hover?: HoverLit
}

/** A map's layout: each node's label and box, and where everything sits — apart from the
 *  figure, so lighting a process up doesn't lay the map out again. */
export interface PathLayout {
  labels: Map<string, string>
  size: Map<string, { w: number; h: number }>
  laid: Laid
  scale: number
  /** on KEGG's own coordinates (placed.ts): a compound a dot with its name beside it, a complex
   *  an outline round its members' boxes (they carry the colour and the hover) */
  placed?: boolean
  /** the graph as laid out — a hub compound drawn once per reaction it's in (splitHubs) */
  graph?: PathGraph
}

/** The cofactors a metabolic map's reactions share — ATP, water, NAD(P)(H), phosphate… (KEGG's
 *  ids, Reactome's names) — and the most edges any other compound may have before it's treated
 *  the same: as one node each would pull every reaction that uses it into a knot of long wires. */
const CURRENCY_IDS = new Set(
  [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 14, 20, 35, 44, 80].map(
    (n) => `cpd:C${String(n).padStart(5, '0')}`
  )
)
const CURRENCY_NAMES = new Set(
  'atp adp amp gtp gdp pi ppi h2o h+ nad+ nadh nadp+ nadph coa-sh coa co2 o2 nh3 nh4+'.split(' ')
)
const HUB_DEGREE = 8
const isCurrency = (n: PathNode): boolean =>
  CURRENCY_IDS.has(n.names[0] ?? '') ||
  CURRENCY_NAMES.has(n.label.replace(/\s*\[[^\]]*\]\s*$/, '').toLowerCase())

/** The graph with each cofactor (and any compound in more than HUB_DEGREE edges) split into a
 *  copy per edge — the way a circuit's ground or supply is a symbol at every part, not one wire
 *  to all of them. A pathway's own intermediates (glucose 6-phosphate) stay whole. */
export function splitHubs(graph: PathGraph): PathGraph {
  const degree = new Map<string, number>()
  for (const e of graph.edges) {
    degree.set(e.from, (degree.get(e.from) ?? 0) + 1)
    degree.set(e.to, (degree.get(e.to) ?? 0) + 1)
  }
  const hubs = new Set(
    graph.nodes
      .filter(
        (n) =>
          n.kind === 'compound' &&
          (degree.get(n.id) ?? 0) > 1 &&
          (isCurrency(n) || (degree.get(n.id) ?? 0) > HUB_DEGREE)
      )
      .map((n) => n.id)
  )
  if (!hubs.size) return graph
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  const nodes = graph.nodes.filter((n) => !hubs.has(n.id))
  const edges = graph.edges.map((e, k) => {
    const copy = (id: string): string => {
      if (!hubs.has(id)) return id
      const c = `${id}#${k}`
      nodes.push({ ...byId.get(id)!, id: c })
      return c
    }
    return { ...e, from: copy(e.from), to: copy(e.to) }
  })
  return { ...graph, nodes, edges }
}

const textOf = (n: PathNode, compounds: Record<string, string>): string =>
  n.kind === 'compound'
    ? (compounds[n.names[0]] ?? (n.label || (n.names[0] ?? '').replace(/^cpd:|^gl:/, '')))
    : n.label || (n.names[0] ?? '')

/** A graph readied for laying out afresh: cofactors split (splitHubs), each node's label fitted
 *  and box sized. */
export interface LayoutPrep {
  graph: PathGraph
  labels: Map<string, string>
  size: Map<string, LNode>
  nodes: LNode[]
  edges: LEdge[]
}

/** The least gaps between boxes in a layer and between layers, px. */
export const LAYOUT_GAPS = { nodeGap: NODE_GAP, layerGap: LAYER_GAP }

export function prepareLayout(graph: PathGraph, compounds: Record<string, string>): LayoutPrep {
  const fontCss = plotFontCss()
  const labelFont = `${PLOT_TEXT.label}px ${fontCss}`
  const smallFont = `${PLOT_TEXT.dense}px ${fontCss}`
  graph = splitHubs(graph)
  const labels = new Map<string, string>()
  const nodes = graph.nodes.map((n): LNode => {
    if (n.kind === 'reaction') {
      labels.set(n.id, '')
      return { id: n.id, w: REACTION, h: REACTION }
    }
    const small = n.kind === 'compound' || n.kind === 'map'
    const font = small ? smallFont : labelFont
    const text = fitText(textOf(n, compounds), LABEL_MAX, font)
    labels.set(n.id, text)
    const w = Math.ceil(measureText(text, font)) + (n.kind === 'compound' ? 2 : 2 * BOX_PAD)
    return {
      id: n.id,
      w: Math.max(n.kind === 'compound' ? 8 : 24, w),
      h: small ? 14 : BOX_H
    }
  })
  const size = new Map(nodes.map((s) => [s.id, s]))
  return { graph, labels, size, nodes, edges: graph.edges.map(layoutEdge) }
}

/** The room the tile gives a layout, px. */
export const layoutRoom = (boxW: number): number => Math.max(300, boxW - BAR_W - 2 * PAD)

/** A laid-out graph as the figure takes it: scaled to the tile's width, within limits. */
export function finishLayout(prep: LayoutPrep, laid: Laid, boxW: number): PathLayout {
  const room = layoutRoom(boxW)
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, room / Math.max(1, laid.width)))
  return { labels: prep.labels, size: prep.size, laid, scale, graph: prep.graph }
}

/** A named process on the map — a KEGG network or module, by its genes; a Reactome subpathway,
 *  by its nodes (its reactions and their participants). */
export interface PathProcess {
  name: string
  genes: ReadonlySet<string>
  nodes?: ReadonlySet<string>
}

export function pathFigure(opts: {
  graph: PathGraph
  layout: PathLayout
  stripes: Map<string, Stripe[]>
  compounds: Record<string, string>
  palette: PaletteRef
  /** the colour scale's end, |log₂FC| */
  end: number
  mode: 'dark' | 'light'
  /** the map's processes, named in a box's hover */
  processes?: readonly PathProcess[]
  /** the process lit: its genes (and the compounds between them) drawn, the rest faded */
  focus?: PathProcess | null
}): PathFigure {
  const { stripes, compounds, palette, end, mode, processes = [], focus } = opts
  const graph = opts.layout.graph ?? opts.graph
  const { labels, size, laid, scale, placed = false } = opts.layout
  const p = PALETTES[mode]
  // what the lit process holds: its gene and complex nodes, and anything joined to one
  const lit = new Set<string>()
  if (focus) {
    for (const n of graph.nodes)
      if (focus.nodes?.has(n.id) || n.names.some((g) => focus.genes.has(g))) lit.add(n.id)
    const kindOf = new Map(graph.nodes.map((n) => [n.id, n.kind]))
    const small = (id: string): boolean => kindOf.get(id) === 'compound' || kindOf.get(id) === 'map'
    for (const e of graph.edges) {
      if (lit.has(e.from) && small(e.to)) lit.add(e.to)
      if (lit.has(e.to) && small(e.from)) lit.add(e.from)
    }
  }
  const dim = (id: string): boolean => !!focus && !lit.has(id)
  /** a faded mark's opacity */
  const FADED = 0.18
  const colorOf = divergeColor(end, palette)
  const stripeColor = (s: Stripe): string => (s.read.signf ? colorOf(s.read.log2FC) : NOT_CALLED)
  const ink = mode === 'dark' ? '#d0d0d0' : '#5a5a5a'
  const shapes: Record<string, unknown>[] = []
  const annotations: Record<string, unknown>[] = []
  const data: Record<string, unknown>[] = []
  const genesOf = new Map<string, string[]>()
  // every mark's keys, for the hover's dimming (hoverDim.ts): a node's `n:<id>`, an edge's `e:<i>`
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

  // ── edges first (under the boxes), each its own shapes — its line, its head or bar — so a hover
  // can dim it on its own
  graph.edges.forEach((e: PathEdge, i) => {
    const pts = laid.paths[i]
    if (!pts || pts.length < 2) return
    const keys = [`e:${i}`]
    const tip = pts[pts.length - 1]
    const prev = pts[pts.length - 2]
    const len = Math.hypot(tip.x - prev.x, tip.y - prev.y) || 1
    const ux = (tip.x - prev.x) / len
    const uy = (tip.y - prev.y) / len
    const arrow = e.kind === 'activate' || e.kind === 'react'
    // the line stops at the head's base, so the head's point is the tip
    const back = arrow ? Math.min(HEAD_L, len * 0.5) : 0
    const route: Pt[] = [...pts.slice(0, -1), { x: tip.x - ux * back, y: tip.y - uy * back }]
    const faded = dim(e.from) || dim(e.to)
    const opacity = faded ? FADED : 1
    shape(keys, {
      type: 'path',
      path: svgPath(route),
      line: { color: ink, width: 1, dash: e.dashed ? 'dot' : 'solid' },
      opacity,
      layer: 'above'
    })
    if (arrow) {
      const bx = tip.x - ux * HEAD_L
      const by = tip.y - uy * HEAD_L
      shape(keys, {
        type: 'path',
        path: `${svgPath([
          tip,
          { x: bx - uy * HEAD_W, y: by + ux * HEAD_W },
          { x: bx + uy * HEAD_W, y: by - ux * HEAD_W }
        ])} Z`,
        fillcolor: ink,
        line: { color: ink, width: 0 },
        opacity,
        layer: 'above'
      })
    } else if (e.kind === 'inhibit')
      shape(keys, {
        type: 'path',
        path: svgPath([
          { x: tip.x - uy * BAR_HALF, y: tip.y + ux * BAR_HALF },
          { x: tip.x + uy * BAR_HALF, y: tip.y - ux * BAR_HALF }
        ]),
        line: { color: ink, width: 1.6 },
        opacity,
        layer: 'above'
      })
    if (e.mark) {
      const mid = pts[Math.floor(pts.length / 2) - (pts.length % 2 ? 0 : 1)]
      const nxt = pts[Math.min(pts.length - 1, pts.indexOf(mid) + 1)]
      note(keys, {
        text: e.mark,
        x: (mid.x + nxt.x) / 2,
        y: (mid.y + nxt.y) / 2,
        xref: 'x',
        yref: 'y',
        xanchor: 'left',
        xshift: 3,
        showarrow: false,
        opacity,
        font: { size: PLOT_TEXT.dense * scale, color: p.textMuted }
      })
    }
  })

  // ── nodes
  for (const n of graph.nodes) {
    const at = laid.pos.get(n.id)
    const s = size.get(n.id)
    if (!at || !s) continue
    const x0 = at.x - s.w / 2
    const x1 = at.x + s.w / 2
    const y0 = at.y - s.h / 2
    const y1 = at.y + s.h / 2
    const text = labels.get(n.id)!
    const op = dim(n.id) ? FADED : 1
    const nk = [`n:${n.id}`]
    if (n.kind === 'reaction') {
      shape(nk, {
        type: 'rect',
        x0,
        x1,
        y0,
        y1,
        line: { color: ink, width: 1 },
        fillcolor: p.bg,
        opacity: op,
        layer: 'above'
      })
      continue
    }
    if (placed && n.kind === 'compound') {
      shape(nk, {
        type: 'circle',
        x0,
        x1,
        y0,
        y1,
        line: { color: p.textMuted, width: 1 },
        fillcolor: p.bg,
        opacity: op,
        layer: 'above'
      })
      note(nk, {
        text,
        x: x1,
        y: at.y,
        xref: 'x',
        yref: 'y',
        xanchor: 'left',
        xshift: 2,
        showarrow: false,
        opacity: op,
        font: { size: PLOT_TEXT.dense * scale, color: p.textMuted }
      })
      continue
    }
    if (placed && n.kind === 'group') {
      shape(nk, {
        type: 'rect',
        x0: x0 - 1,
        x1: x1 + 1,
        y0: y0 - 1,
        y1: y1 + 1,
        line: { color: p.textMuted, width: 0.8, dash: 'dot' },
        fillcolor: 'rgba(0,0,0,0)',
        opacity: op,
        layer: 'below'
      })
      continue
    }
    if (n.kind === 'compound' || n.kind === 'map') {
      if (n.kind === 'map')
        shape(nk, {
          type: 'path',
          path: rounded(x0, y0, x1, y1, s.h / 2),
          line: { color: p.textMuted, width: 1, dash: 'dot' },
          fillcolor: 'rgba(0,0,0,0)',
          opacity: op,
          layer: 'above'
        })
      note(nk, {
        text,
        x: at.x,
        y: at.y,
        xref: 'x',
        yref: 'y',
        showarrow: false,
        opacity: op,
        font: { size: PLOT_TEXT.dense * scale, color: p.textMuted }
      })
      continue
    }
    const ss = stripes.get(n.id) ?? []
    if (ss.length) {
      const w = s.w / ss.length
      ss.forEach((st, k) =>
        shape(nk, {
          type: 'rect',
          x0: x0 + k * w,
          x1: x0 + (k + 1) * w,
          y0,
          y1,
          fillcolor: stripeColor(st),
          line: { width: 0 },
          opacity: op,
          layer: 'above'
        })
      )
    }
    shape(nk, {
      type: 'path',
      path: rounded(x0, y0, x1, y1, 2),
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
      x: at.x,
      y: at.y,
      xref: 'x',
      yref: 'y',
      showarrow: false,
      opacity: op,
      font: { size: PLOT_TEXT.label * scale, color: light ? '#111' : '#f4f4f4' }
    })
    // hover and click: the box, filled with nothing
    const key = BOX_PREFIX + n.id
    genesOf.set(
      key,
      ss.map((st) => st.read.uniqID)
    )
    const xs = [x0, x1, x1, x0, x0]
    data.push({
      type: 'scatter',
      mode: 'lines',
      __oeNoLabel: true,
      x: xs,
      y: [y0, y0, y1, y1, y0],
      fill: 'toself',
      fillcolor: 'rgba(0,0,0,0)',
      line: { width: 0 },
      hoveron: 'fills',
      hoverinfo: 'text',
      text: tooltip(
        {
          title: textOf(n, compounds),
          conds: [
            [ss.length ? `${ss.length} of ${n.names.length} genes measured` : 'not measured', ''],
            ...processes
              .filter((pr) => pr.nodes?.has(n.id) || n.names.some((g) => pr.genes.has(g)))
              .map((pr): [string, string] => [pr.name, ''])
          ],
          values: ss.map((st) => [
            st.name,
            `${fmtFc(st.read.log2FC)}${st.read.signf ? '' : ' (not called)'}`
          ])
        },
        p.textMuted
      ),
      __oeOwnIds: true,
      __oeId: key,
      customdata: xs.map(() => key),
      showlegend: false
    })
  }

  // the colour scale, top right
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
  const plotW = (laid.width + 2 * PAD) * scale
  const plotH = Math.max(140, (laid.height + 2 * PAD) * scale)
  const layout: Record<string, unknown> = {
    ...plotBase(p),
    // its size given: the box it's drawn in is sized to it (MapChart), and a pinch scales the
    // drawing, not the layout
    width: Math.ceil(plotW + BAR_W),
    height: Math.ceil(plotH),
    showlegend: false,
    margin: { l: 0, r: BAR_W, t: 0, b: 0, autoexpand: false },
    xaxis: { visible: false, range: [-PAD, laid.width + PAD], fixedrange: true },
    yaxis: {
      visible: false,
      range: [plotH / scale - PAD, -PAD],
      fixedrange: true
    },
    shapes: shapes.map((s) => ({ xref: 'x', yref: 'y', ...s })),
    annotations,
    hovermode: 'closest'
  }
  return {
    data,
    layout,
    genesOf,
    width: Math.ceil(plotW + BAR_W),
    height: Math.ceil(plotH),
    hover: { shapes: shapeKeys, annotations: annKeys, lit: hoverLit(graph, laid, size) }
  }
}

/** What hovering each gene or complex box lights (hoverDim.ts): the box, the boxes it's joined
 *  to and the edges joining them. A box drawn inside a complex's outline (KEGG's own
 *  coordinates) counts as the complex too — its edges are often the complex's — and an outline
 *  lit lights the boxes in it. */
function hoverLit(
  graph: PathGraph,
  laid: Laid,
  size: Map<string, { w: number; h: number }>
): Map<string, Set<string>> {
  const edgesOf = new Map<string, number[]>()
  graph.edges.forEach((e, i) => {
    for (const id of [e.from, e.to]) edgesOf.set(id, [...(edgesOf.get(id) ?? []), i])
  })
  // each complex outline's boxes: those inside it whose genes are its
  const inside = (g: PathNode, n: PathNode): boolean => {
    const a = laid.pos.get(g.id)
    const b = laid.pos.get(n.id)
    const sa = size.get(g.id)
    if (!a || !b || !sa || !n.names.length) return false
    const names = new Set(g.names)
    return (
      Math.abs(b.x - a.x) <= sa.w / 2 &&
      Math.abs(b.y - a.y) <= sa.h / 2 &&
      n.names.every((x) => names.has(x))
    )
  }
  const membersOf = new Map<string, string[]>()
  const groupsOf = new Map<string, string[]>()
  const groups = graph.nodes.filter((n) => n.kind === 'group')
  if (groups.length)
    for (const n of graph.nodes)
      if (n.kind === 'gene')
        for (const g of groups)
          if (inside(g, n)) {
            membersOf.set(g.id, [...(membersOf.get(g.id) ?? []), n.id])
            groupsOf.set(n.id, [...(groupsOf.get(n.id) ?? []), g.id])
          }
  const out = new Map<string, Set<string>>()
  for (const n of graph.nodes) {
    if (n.kind !== 'gene' && n.kind !== 'group') continue
    const core = [n.id, ...(groupsOf.get(n.id) ?? [])]
    const nodes = new Set(core)
    const keys = new Set<string>()
    for (const c of core)
      for (const i of edgesOf.get(c) ?? []) {
        keys.add(`e:${i}`)
        nodes.add(graph.edges[i].from)
        nodes.add(graph.edges[i].to)
      }
    for (const id of [...nodes]) for (const m of membersOf.get(id) ?? []) nodes.add(m)
    for (const id of nodes) keys.add(`n:${id}`)
    out.set(BOX_PREFIX + n.id, keys)
  }
  return out
}
