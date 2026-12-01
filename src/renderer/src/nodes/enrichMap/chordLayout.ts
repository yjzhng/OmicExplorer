/** The enrichment map as a circle (circos): the terms round the rim as arcs, grouped — by term set
 *  where the map draws several, else by the set's top-level group — and a chord across the middle
 *  for every pair of terms that share hit genes, so every pair of sets meets directly, whatever
 *  their order. Pure: angles only (radians, clockwise from 12 o'clock); ChordView draws it.
 *
 *  - An arc is as long as its term's genes, at one scale for the circle.
 *  - A chord is as wide as the genes its two terms share. A term's chord ends sit side by side on
 *    its arc, toward the partners they go to (the least crossing); where they hold more than the
 *    term's genes — one gene shared with several terms — they're thinned together to fit it.
 *  - Several sets: chords join terms of different sets only (their overlap is the question).
 *  - A term's module (where there are modules) is a band outside its arc; a group's terms are
 *    ordered by module, so a module's terms sit together. */
import { type MapInput, type MapTermIn, termKey } from './layout'

export interface ChordArc {
  /** the term's key (layout.ts termKey) */
  id: string
  term: MapTermIn
  group: string
  genes: string[]
  module?: string
  a0: number
  a1: number
}
export interface ChordEnd {
  a0: number
  a1: number
}
export interface Chord {
  id: string
  a: string
  b: string
  genes: string[]
  /** its ends on a's arc and on b's */
  aEnd: ChordEnd
  bEnd: ChordEnd
}
export interface ChordGroup {
  name: string
  a0: number
  a1: number
}
export interface ChordGeometry {
  arcs: ChordArc[]
  chords: Chord[]
  groups: ChordGroup[]
}

const TAU = 2 * Math.PI
/** Gaps round the rim, radians: between groups, and between the terms in one. */
const GROUP_GAP = 0.06
const TERM_GAP = 0.006
/** The most of the circle the gaps may take. */
const GAPS_MAX = 0.35

export function chordLayout(input: MapInput, groupOrder: readonly string[]): ChordGeometry {
  const several = !!input.sourceColumns
  // groups in their order (the sets', or the source's), then the rest by name
  const rank = new Map(groupOrder.map((g, i) => [g, i]))
  const byGroup = new Map<string, MapTermIn[]>()
  for (const t of input.terms) {
    const g = t.category ?? ''
    ;(byGroup.get(g) ?? byGroup.set(g, []).get(g)!).push(t)
  }
  const groupNames = [...byGroup.keys()].sort(
    (a, b) =>
      (rank.get(a) ?? groupOrder.length) - (rank.get(b) ?? groupOrder.length) || a.localeCompare(b)
  )
  // a group's terms by module (each module where its best term is), then by p
  const moduleOf = (t: MapTermIn): string | undefined => input.modules?.get(termKey(t))
  const modRank = new Map<string, number>()
  ;[...input.terms]
    .sort((a, b) => a.pAdjust - b.pAdjust)
    .forEach((t) => {
      const m = moduleOf(t)
      if (m !== undefined && !modRank.has(m)) modRank.set(m, modRank.size)
    })
  const modKey = (t: MapTermIn): number => {
    const m = moduleOf(t)
    return m === undefined ? Infinity : modRank.get(m)!
  }
  const ordered = groupNames.map((g) =>
    byGroup.get(g)!.sort((a, b) => modKey(a) - modKey(b) || a.pAdjust - b.pAdjust)
  )

  // the scale: the circle less its gaps, over every term's genes
  const n = input.terms.length
  const groupsN = groupNames.length
  let groupGap = groupsN > 1 ? GROUP_GAP : 0
  let termGap = TERM_GAP
  const gaps = groupsN * groupGap + Math.max(0, n - groupsN) * termGap
  if (gaps > GAPS_MAX * TAU) {
    const k = (GAPS_MAX * TAU) / gaps
    groupGap *= k
    termGap *= k
  }
  const units = input.terms.reduce((s, t) => s + new Set(t.genes).size, 0)
  const per = units ? (TAU - groupsN * groupGap - Math.max(0, n - groupsN) * termGap) / units : 0

  const arcs: ChordArc[] = []
  const groups: ChordGroup[] = []
  let at = groupGap / 2
  ordered.forEach((terms, gi) => {
    const g0 = at
    terms.forEach((t, i) => {
      if (i > 0) at += termGap
      const genes = [...new Set(t.genes)]
      arcs.push({
        id: termKey(t),
        term: t,
        group: groupNames[gi],
        genes,
        module: moduleOf(t),
        a0: at,
        a1: at + genes.length * per
      })
      at += genes.length * per
    })
    groups.push({ name: groupNames[gi], a0: g0, a1: at })
    at += groupGap
  })

  // chords: every pair sharing genes (several sets: of different sets)
  const chords: Chord[] = []
  const sets = arcs.map((a) => new Set(a.genes))
  for (let i = 0; i < arcs.length; i++)
    for (let j = i + 1; j < arcs.length; j++) {
      const a = arcs[i]
      const b = arcs[j]
      if (several && a.term.source === b.term.source) continue
      const shared = b.genes.filter((g) => sets[i].has(g))
      if (!shared.length) continue
      chords.push({
        id: `${a.id}\u0002${b.id}`,
        a: a.id,
        b: b.id,
        genes: shared,
        aEnd: { a0: 0, a1: 0 },
        bEnd: { a0: 0, a1: 0 }
      })
    }

  // each arc's chord ends, side by side toward their partners: going round the arc clockwise,
  // the partner furthest on clockwise first — so neighbouring chords don't cross
  const arcOf = new Map(arcs.map((a) => [a.id, a]))
  const mid = (a: ChordArc): number => (a.a0 + a.a1) / 2
  const endsOn = new Map<string, { chord: Chord; side: 'a' | 'b'; partner: ChordArc }[]>()
  for (const c of chords) {
    const a = arcOf.get(c.a)!
    const b = arcOf.get(c.b)!
    ;(endsOn.get(a.id) ?? endsOn.set(a.id, []).get(a.id)!).push({ chord: c, side: 'a', partner: b })
    ;(endsOn.get(b.id) ?? endsOn.set(b.id, []).get(b.id)!).push({ chord: c, side: 'b', partner: a })
  }
  for (const arc of arcs) {
    const ends = endsOn.get(arc.id)
    if (!ends) continue
    const ahead = (p: ChordArc): number => (mid(p) - mid(arc) + TAU) % TAU
    ends.sort((x, y) => ahead(y.partner) - ahead(x.partner))
    const total = ends.reduce((s, e) => s + e.chord.genes.length, 0)
    const span = arc.a1 - arc.a0
    const k = Math.min(per, span / total)
    let y = arc.a0 + (span - total * k) / 2
    for (const e of ends) {
      const w = e.chord.genes.length * k
      e.chord[e.side === 'a' ? 'aEnd' : 'bEnd'] = { a0: y, a1: y + w }
      y += w
    }
  }
  return { arcs, chords, groups }
}
