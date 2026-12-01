import { useCallback, useMemo } from 'react'

import { useElementSize } from '../../dashboard/useElementSize'
import { moduleParts } from '../../engine'
import { fitText, measureText } from '../../ui/plot/legendChips'
import { tooltip } from '../../ui/plot/condTooltip'
import { PlotlyChart } from '../../ui/plot/PlotlyChart'
import { CATEGORICAL, PALETTES, PLOT_TEXT, plotBase, plotFontCss } from '../../ui/app/theme'
import { useUiTheme } from '../../ui/app/useUiTheme'
import { emptyLayout, hexA, moduleColorStart } from '../enrich/chrome'
import { groupIndexer } from '../enrich/groupOrder'
import { type Chord, type ChordArc, chordLayout } from './chordLayout'
import { type LabelAt, labelReach, placeLabels } from './chordLabels'
import { type MapInput, moduleRanks, termName } from './layout'

/** The figure's inset, px; the terms' ring and the modules' band outside it, and the gaps. */
const PAD = 8
const ARC_W = 10
const MOD_W = 5
const RING_GAP = 2
/** The most of the figure's width a label may take, each side; a label's line; the leaders'
 *  width; and how many times the circle is shrunk to fit its labels. */
const LABEL_SHARE = 0.22
const LINE_H = PLOT_TEXT.tick + 3
const LEADER_W = 0.6
/** The least of a leader's level stretch, elbow to label; the label's gap from the leader's end;
 *  and where a label sits unmoved, out past the rings — every label's leader at least that. */
const LEADER_RUN = 6
const LEADER_GAP = 3
const LEADER_MIN = 14
const FIT_TRIES = 8
/** The least radius the circle gets, px: a tile too small for it (with its rings and labels)
 *  scrolls to it rather than shrinking it further. */
const MIN_R = 60
/** The widest a label is reckoned at for that least size, px (drawn, it takes the room it has). */
const MIN_LABEL_W = 120
/** How strong a chord is: faint, so chords laid over each other build up — at its weaker term's
 *  FDR the drawn terms' strongest, down to the least where it's their weakest. */
const CHORD_ALPHA = 0.3
const CHORD_ALPHA_MIN = 0.08
/** A term arc's opacity at the drawn terms' weakest FDR (the strongest: solid), on −log10 FDR. */
const FDR_ALPHA_MIN = 0.25
/** Points along an arc per radian, and along a chord's curve. */
const ARC_STEPS = 40
const CURVE_STEPS = 24
/** The most terms a module's hover lists. */
const MEMBERS_MAX = 12

const ARC_PREFIX = 'chord:arc:'
const MOD_PREFIX = 'chord:mod:'
const CHORD_PREFIX = 'chord:link:'

const pct = (part: number, whole: number): string =>
  whole ? `${Math.round((100 * part) / whole)}%` : '—'
/** A point at angle `a` (clockwise from 12 o'clock) and radius `r`, y up. */
const at = (a: number, r: number): [number, number] => [r * Math.sin(a), r * Math.cos(a)]

/** A chord's fill (its ends at radius `r`, in the plot's units), blending from its a end's colour to its b end's. Plotly's fill gradients run
 *  only across x or y, so along whichever its ends lie on opposite sides of the centre on (the
 *  curve through the centre then moves steadily from one end to the other along it), the one
 *  they're further apart on where both are; ends on the same side of both (neighbours, a short
 *  chord) blend over their own leg. */
function chordGradient(c: Chord, r: number, from: string, to: string): Record<string, unknown> {
  const [xa, ya] = at((c.aEnd.a0 + c.aEnd.a1) / 2, r)
  const [xb, yb] = at((c.bEnd.a0 + c.bEnd.a1) / 2, r)
  const axes = [
    { type: 'horizontal', s: xa, e: xb },
    { type: 'vertical', s: ya, e: yb }
  ]
  const across = axes.filter((x) => x.s * x.e <= 0)
  const pick = (across.length ? across : axes).reduce((m, x) =>
    Math.abs(x.e - x.s) > Math.abs(m.e - m.s) ? x : m
  )
  return {
    type: pick.type,
    start: pick.s,
    stop: pick.e,
    colorscale: [
      [0, from],
      [1, to]
    ]
  }
}

/** The rings' depth outside the circle: the terms' ring, and the modules' band where there are
 *  modules. */
const ringsOf = (arcs: readonly ChordArc[]): number =>
  ARC_W + (arcs.some((a) => a.module !== undefined) ? RING_GAP + MOD_W : 0)

/** The labels placed for a circle of radius `r` (chordLabels.ts): a label where its arc is a line
 *  tall at least, out past the rings by `outset`. */
function placeFor(arcs: readonly ChordArc[], r: number, outset: number): LabelAt[] {
  const rOut = r + outset
  return placeLabels(
    arcs
      .filter((a) => (a.a1 - a.a0) * rOut >= PLOT_TEXT.tick)
      .map((a) => ({ id: a.id, angle: (a.a0 + a.a1) / 2 })),
    rOut,
    LINE_H,
    r + RING_GAP + ARC_W,
    LEADER_RUN
  )
}

/** The enrichment map as a circle (chordLayout.ts): the terms round the rim, a chord for every
 *  pair sharing genes, the modules as a band outside. Hovering a term focuses it, its chords and
 *  the terms they go to; a chord, it and its ends; a module, its terms and the chords between
 *  them. A click selects the genes, in every plot. */
export function ChordView({
  input,
  groupOrder = [],
  categorical = CATEGORICAL,
  moduleCategorical,
  displayMap
}: {
  input: MapInput
  groupOrder?: readonly string[]
  categorical?: readonly string[]
  moduleCategorical?: readonly string[]
  displayMap?: Record<string, string>
}) {
  const mode = useUiTheme((s) => s.mode)
  const { ref, width: boxW, height: boxH } = useElementSize<HTMLDivElement>()
  const W = boxW > 0 ? Math.floor(boxW / 10) * 10 : 0
  const H = boxH > 0 ? Math.floor(boxH / 10) * 10 : 0
  const geo = useMemo(() => chordLayout(input, groupOrder), [input, groupOrder])
  // The least the figure is drawn at: the circle at MIN_R with its rings and labels round it. The
  // box never gets smaller (the area it's in scrolls), so the circle never shrinks past it.
  const minSize = useMemo(() => {
    if (!geo.arcs.length) return { w: 0, h: 0 }
    const font = `${PLOT_TEXT.tick}px ${plotFontCss()}`
    const labels = geo.arcs.map((a) => `${a.term.term} (${a.genes.length})`)
    const labelW = Math.min(
      MIN_LABEL_W,
      Math.ceil(Math.max(0, ...labels.map((t) => measureText(t, font)))) + 2
    )
    const widths = new Map(
      geo.arcs.map((a, i) => [a.id, measureText(fitText(labels[i], labelW, font), font)])
    )
    const outset = RING_GAP + ringsOf(geo.arcs) + LEADER_MIN
    const reach = labelReach(
      placeFor(geo.arcs, MIN_R, outset),
      (id) => widths.get(id) ?? 0,
      LEADER_GAP,
      LINE_H
    )
    const r = MIN_R + outset
    return {
      w: Math.ceil(2 * (Math.max(reach.x, r) + PAD)),
      h: Math.ceil(2 * (Math.max(reach.y, r) + PAD))
    }
  }, [geo])

  const { data, layout, genesOf, membersOf } = useMemo(() => {
    const p = PALETTES[mode]
    const none = {
      data: [] as Record<string, unknown>[],
      layout: emptyLayout(p),
      genesOf: new Map<string, string[]>(),
      membersOf: new Map<string, string[]>()
    }
    if (!geo.arcs.length || W <= 0 || H <= 0) return none
    const font = `${PLOT_TEXT.tick}px ${plotFontCss()}`
    const labelOf = (a: ChordArc): string => `${a.term.term} (${a.genes.length})`
    const hasModules = geo.arcs.some((a) => a.module !== undefined)
    const labelW = Math.min(
      Math.floor(W * LABEL_SHARE),
      Math.ceil(Math.max(0, ...geo.arcs.map((a) => measureText(labelOf(a), font)))) + 2
    )
    // each label cut to a share of the width to size the circle by; drawn, it takes all the room
    // its place leaves it
    const fullText = new Map(geo.arcs.map((a) => [a.id, labelOf(a)]))
    const texts = new Map([...fullText].map(([id, t]) => [id, fitText(t, labelW, font)]))
    const widths = new Map([...texts].map(([id, t]) => [id, measureText(t, font)]))
    const rings = ringsOf(geo.arcs)
    // the circle as big as its labels let it be: they read across, so beside it they take their
    // width and over and under it their lines — where they stack up near the poles, more; so
    // shrunk by what they overrun until they fit (a few tries, no smaller than MIN_R)
    const outset = RING_GAP + rings + LEADER_MIN
    let R = Math.max(
      MIN_R,
      Math.min(W / 2 - PAD - LEADER_GAP - labelW, H / 2 - PAD - LINE_H / 2) - outset
    )
    let placed: LabelAt[] = []
    for (let i = 0; i < FIT_TRIES; i++) {
      placed = placeFor(geo.arcs, R, outset)
      const reach = labelReach(placed, (id) => widths.get(id) ?? 0, LEADER_GAP, LINE_H)
      const over = Math.max(reach.x - (W / 2 - PAD), reach.y - (H / 2 - PAD))
      if (over <= 0.5 || R <= MIN_R) break
      R = Math.max(MIN_R, R - over)
    }
    const r0 = R + RING_GAP

    // colours: a group's by its place in the order given (the sets', or the source's groups); a
    // module's from the modules' palette, past the groups' colours
    const gi = groupIndexer(groupOrder)
    const groupColor = new Map(
      geo.groups.map((g, i) => [g.name, categorical[gi(g.name, i) % categorical.length]])
    )
    const modPal = moduleCategorical ?? categorical
    const modStart = moduleColorStart(modPal, categorical, groupOrder.length)
    // (in the sankey's order too: layout.ts moduleRanks)
    const modColor = new Map(
      moduleRanks(input).map((m, i) => [m, modPal[(modStart + i) % modPal.length]])
    )
    const colorOf = (a: ChordArc): string => groupColor.get(a.group) ?? p.textMuted

    const names = (ids: readonly string[]): string => {
      const ns = ids.map((g) => displayMap?.[g] ?? g)
      return ns.length <= 12
        ? ns.join(', ')
        : `${ns.slice(0, 12).join(', ')} +${ns.length - 12} more`
    }
    const modName = (m: string): string => {
      const k = moduleParts(m)
      return k ? `${termName(k.rep)} +${k.size - 1}` : termName(m)
    }

    // focus sets: a term lights its chords and the terms they go to; a module its terms and the
    // chords between them
    const genesOf = new Map<string, string[]>()
    const membersOf = new Map<string, string[]>()
    const chordsOf = new Map<string, Chord[]>()
    for (const c of geo.chords)
      for (const end of [c.a, c.b]) (chordsOf.get(end) ?? chordsOf.set(end, []).get(end)!).push(c)

    // a ring segment from a0 to a1 between radii ri and ro
    const band = (a0: number, a1: number, ri: number, ro: number): [number[], number[]] => {
      const xs: number[] = []
      const ys: number[] = []
      const steps = Math.max(2, Math.ceil((a1 - a0) * ARC_STEPS))
      for (let i = 0; i <= steps; i++) {
        const [x, y] = at(a0 + ((a1 - a0) * i) / steps, ro)
        xs.push(x)
        ys.push(y)
      }
      for (let i = steps; i >= 0; i--) {
        const [x, y] = at(a0 + ((a1 - a0) * i) / steps, ri)
        xs.push(x)
        ys.push(y)
      }
      xs.push(xs[0])
      ys.push(ys[0])
      return [xs, ys]
    }
    const shape = (
      id: string,
      xs: number[],
      ys: number[],
      fill: string,
      text: string
    ): Record<string, unknown> => ({
      type: 'scatter',
      mode: 'lines',
      __oeNoLabel: true,
      x: xs,
      y: ys,
      fill: 'toself',
      fillcolor: fill,
      line: { width: 0 },
      hoveron: 'fills',
      hoverinfo: 'text',
      text,
      __oeOwnIds: true,
      __oeId: id,
      customdata: xs.map(() => id),
      showlegend: false
    })

    // how strong a term's FDR is among the drawn terms, 0–1 (−log10, so each tenfold step counts
    // the same; all alike: all 1): its arc as solid as that, a chord as its weaker end
    const sig = (a: ChordArc): number => -Math.log10(Math.max(a.term.pAdjust, 1e-300))
    const sigs = geo.arcs.map(sig)
    const sigLo = Math.min(...sigs)
    const sigSpan = Math.max(...sigs) - sigLo
    const strength = (a: ChordArc): number => (sigSpan > 0 ? (sig(a) - sigLo) / sigSpan : 1)
    const alphaOf = (a: ChordArc): number => FDR_ALPHA_MIN + (1 - FDR_ALPHA_MIN) * strength(a)
    // a chord's colour at each end: that term's colour, as faint as its FDR is weak
    const chordEnd = (a: ChordArc): string =>
      hexA(colorOf(a), CHORD_ALPHA_MIN + (CHORD_ALPHA - CHORD_ALPHA_MIN) * strength(a))

    const data: Record<string, unknown>[] = []
    const arcOf = new Map(geo.arcs.map((a) => [a.id, a]))
    // chords first, under the arcs: along a's end, a curve through the middle to b's end, along
    // it, and back through the middle
    for (const c of geo.chords) {
      const a = arcOf.get(c.a)!
      const b = arcOf.get(c.b)!
      const xs: number[] = []
      const ys: number[] = []
      const along = (a0: number, a1: number): void => {
        const steps = Math.max(2, Math.ceil(Math.abs(a1 - a0) * ARC_STEPS))
        for (let i = 0; i <= steps; i++) {
          const [x, y] = at(a0 + ((a1 - a0) * i) / steps, R)
          xs.push(x)
          ys.push(y)
        }
      }
      const across = (from: number, to: number): void => {
        const [x0, y0] = at(from, R)
        const [x2, y2] = at(to, R)
        for (let i = 1; i < CURVE_STEPS; i++) {
          const u = i / CURVE_STEPS
          // a quadratic curve with its control at the centre
          xs.push((1 - u) * (1 - u) * x0 + u * u * x2)
          ys.push((1 - u) * (1 - u) * y0 + u * u * y2)
        }
      }
      along(c.aEnd.a0, c.aEnd.a1)
      across(c.aEnd.a1, c.bEnd.a0)
      along(c.bEnd.a0, c.bEnd.a1)
      across(c.bEnd.a1, c.aEnd.a0)
      xs.push(xs[0])
      ys.push(ys[0])
      const id = CHORD_PREFIX + c.id
      genesOf.set(id, c.genes)
      membersOf.set(id, [id, ARC_PREFIX + a.id, ARC_PREFIX + b.id])
      const trace = shape(
        id,
        xs,
        ys,
        chordEnd(a),
        tooltip(
          {
            title: `${a.term.term} ↔ ${b.term.term}`,
            values: [
              ['shared genes', c.genes.length],
              [`of ${a.group} term`, pct(c.genes.length, a.genes.length)],
              [`of ${b.group} term`, pct(c.genes.length, b.genes.length)]
            ]
          },
          p.textMuted
        ) + `<br>${names(c.genes)}`
      )
      trace.fillgradient = chordGradient(c, R, chordEnd(a), chordEnd(b))
      data.push(trace)
    }

    const annotations: Record<string, unknown>[] = []
    for (const a of geo.arcs) {
      const id = ARC_PREFIX + a.id
      const cs = chordsOf.get(a.id) ?? []
      genesOf.set(id, a.genes)
      membersOf.set(id, [
        id,
        ...cs.map((c) => CHORD_PREFIX + c.id),
        ...cs.map((c) => ARC_PREFIX + (c.a === a.id ? c.b : c.a))
      ])
      const t = a.term
      const values: [string, string | number][] = [['genes', a.genes.length]]
      if (t.source) values.push(['term set', a.group])
      values.push(['p.adj', t.pAdjust.toExponential(2)])
      if (t.direction !== 'both') values.push(['direction', t.direction])
      if (a.module !== undefined) values.push(['module', modName(a.module)])
      const [xs, ys] = band(a.a0, a.a1, r0, r0 + ARC_W)
      data.push(
        shape(
          id,
          xs,
          ys,
          hexA(colorOf(a), alphaOf(a)),
          tooltip({ title: t.term, values }, p.textMuted) + `<br>${names(a.genes)}`
        )
      )
    }

    // the labels, across, out from the rim, each on its leader from its arc (chordLabels.ts)
    const lx: (number | null)[] = []
    const ly: (number | null)[] = []
    for (const l of placed) {
      lx.push(l.bx, l.ex, l.x, null)
      ly.push(l.by, l.ey, l.y, null)
      annotations.push({
        // as long as the room to the figure's edge allows (the share above only sized the circle)
        text: fitText(
          fullText.get(l.id) ?? '',
          Math.max(widths.get(l.id) ?? 0, W / 2 - PAD - Math.abs(l.x) - LEADER_GAP),
          font
        ),
        x: l.x,
        y: l.y,
        xref: 'x',
        yref: 'y',
        xanchor: l.side === 'right' ? 'left' : 'right',
        xshift: (l.side === 'right' ? 1 : -1) * LEADER_GAP,
        yanchor: 'middle',
        showarrow: false,
        font: { size: PLOT_TEXT.tick, color: p.text }
      })
    }

    // the modules' band: a module's segment in its colour over each run of its terms side by side
    // (one piece over the gaps between them — broken only where its terms are, a group apart)
    if (hasModules) {
      const place = new Map(geo.arcs.map((a, i) => [a.id, i]))
      const termsOf = new Map<string, ChordArc[]>()
      for (const a of geo.arcs)
        if (a.module !== undefined)
          (termsOf.get(a.module) ?? termsOf.set(a.module, []).get(a.module)!).push(a)
      for (const [m, arcs] of termsOf) {
        const ids = arcs.map((a) => a.id)
        const inside = geo.chords.filter((c) => ids.includes(c.a) && ids.includes(c.b))
        // its runs: terms next to one another round the rim, in one group
        const runs: ChordArc[][] = []
        for (const a of arcs) {
          const run = runs[runs.length - 1]
          const last = run?.[run.length - 1]
          if (last && last.group === a.group && place.get(a.id) === place.get(last.id)! + 1)
            run.push(a)
          else runs.push([a])
        }
        const members = [
          ...arcs.map((a) => ARC_PREFIX + a.id),
          ...inside.map((c) => CHORD_PREFIX + c.id),
          ...runs.map((r) => MOD_PREFIX + r[0].id)
        ]
        const genes = [...new Set(arcs.flatMap((a) => a.genes))]
        const listed = [...arcs].sort((x, y) => x.term.pAdjust - y.term.pAdjust)
        const values: [string, string | number][] = [['genes', genes.length]]
        for (const a of listed.slice(0, MEMBERS_MAX))
          values.push([a.term.source ? a.group : 'term', a.term.term])
        if (listed.length > MEMBERS_MAX) values.push(['', `+${listed.length - MEMBERS_MAX} more`])
        const text = tooltip({ title: modName(m), values }, p.textMuted) + `<br>${names(genes)}`
        for (const run of runs) {
          const id = MOD_PREFIX + run[0].id
          genesOf.set(id, genes)
          membersOf.set(id, members)
          const [xs, ys] = band(
            run[0].a0,
            run[run.length - 1].a1,
            r0 + ARC_W + RING_GAP,
            r0 + ARC_W + RING_GAP + MOD_W
          )
          data.push(shape(id, xs, ys, modColor.get(m) ?? p.textMuted, text))
        }
      }
    }

    // the leaders last: drawn over the bars they cross
    if (lx.length)
      data.push({
        type: 'scatter',
        mode: 'lines',
        x: lx,
        y: ly,
        line: { width: LEADER_W, color: p.textMuted },
        hoverinfo: 'skip',
        showlegend: false
      })

    const layout: Record<string, unknown> = {
      ...plotBase(p),
      showlegend: false,
      margin: { l: 0, r: 0, t: 0, b: 0 },
      xaxis: { visible: false, range: [-W / 2, W / 2], fixedrange: true },
      // one px a unit both ways: the circle stays round whatever the box
      yaxis: { visible: false, range: [-H / 2, H / 2], fixedrange: true, scaleanchor: 'x' },
      annotations,
      hovermode: 'closest'
    }
    return { data, layout, genesOf, membersOf }
  }, [geo, input, W, H, mode, groupOrder, categorical, moduleCategorical, displayMap])

  const pinIdsOf = useCallback((id: string) => genesOf.get(id) ?? null, [genesOf])
  const memberIdsOf = useCallback((id: string) => membersOf.get(id) ?? null, [membersOf])
  return (
    // never smaller than the circle at its least size, labels and all: a smaller tile scrolls
    <div
      ref={ref}
      style={{ width: '100%', height: '100%', minWidth: minSize.w, minHeight: minSize.h }}
    >
      <PlotlyChart
        data={data}
        layout={layout}
        emptyNote={false}
        pinIdsOf={pinIdsOf}
        memberIdsOf={memberIdsOf}
        controls="none"
      />
    </div>
  )
}
