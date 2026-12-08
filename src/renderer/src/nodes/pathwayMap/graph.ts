/** A KEGG map as a graph for the pathway map's own drawing (kgml.ts → this → elk.ts):
 *
 *  - every distinct gene set is ONE node — KEGG draws a molecule again in each place it acts (the
 *    cell adhesion map has it once per pair of cell types); here it's once, its interactions on it
 *  - a complex is one node, its members' genes together; a member drawn only inside it isn't drawn
 *    again on its own
 *  - compounds and links to other maps only where something connects to them
 *  - edges from the relations (activation, inhibition, binding…) and, on a metabolic map, from its
 *    reactions (substrate → enzyme → product), the enzyme–enzyme relations then left out (they
 *    repeat the reactions)
 *
 *  Pure. */
import type { EntryKind, Kgml, KgmlEntry } from './kgml'

/** An edge's look: an arrow (activation, into a reaction's product), a bar (inhibition), a plain
 *  line (binding; 'consume': a reaction's input, running into it) */
export type EdgeKind = 'activate' | 'inhibit' | 'bind' | 'react' | 'consume'

export interface PathNode {
  id: string
  /** (a 'reaction': a Reactome reaction's point, its inputs in and products out) */
  kind: EntryKind | 'reaction'
  label: string
  /** a gene or complex node's KEGG genes; a compound's or map's KEGG id */
  names: string[]
}

export interface PathEdge {
  from: string
  to: string
  kind: EdgeKind
  /** indirect, or a missing interaction */
  dashed: boolean
  /** a modification it carries (+p, −p, +u …) */
  mark?: string
}

export interface PathGraph {
  title: string
  nodes: PathNode[]
  edges: PathEdge[]
}

/** A reversible reaction drawn at least this steep (rise over run) reads downward. */
const DOWN_SLANT = 0.3

const MARKS: Record<string, string> = {
  phosphorylation: '+p',
  dephosphorylation: '−p',
  ubiquitination: '+u',
  glycosylation: '+g',
  methylation: '+m'
}

export function edgeOf(subtypes: string[]): Pick<PathEdge, 'kind' | 'dashed' | 'mark'> {
  const has = (s: string): boolean => subtypes.includes(s)
  const kind: EdgeKind =
    has('inhibition') || has('repression')
      ? 'inhibit'
      : (has('binding/association') || has('dissociation')) &&
          !has('activation') &&
          !has('expression')
        ? 'bind'
        : 'activate'
  const mark = subtypes.map((s) => MARKS[s]).find(Boolean)
  return {
    kind,
    dashed: has('indirect effect') || has('missing interaction') || has('dissociation'),
    ...(mark ? { mark } : null)
  }
}

export function buildGraph(kgml: Kgml): PathGraph {
  const byEntry = new Map(kgml.entries.map((e) => [e.id, e]))
  // entry → its node's id: genes by their gene set, compounds and maps by their id
  const nodeOf = new Map<string, string>()
  const nodes = new Map<string, PathNode>()
  const places = new Map<string, { x: number; y: number }[]>()
  const add = (e: KgmlEntry, id: string, names: string[], label: string, at = e.at): void => {
    nodeOf.set(e.id, id)
    if (!nodes.has(id)) nodes.set(id, { id, kind: e.kind, label: label || names[0] || e.id, names })
    if (at) places.set(id, [...(places.get(id) ?? []), at])
  }
  for (const e of kgml.entries) {
    if (e.kind === 'gene' && e.names.length)
      add(e, `g:${[...e.names].sort().join(' ')}`, e.names, e.label)
    else if ((e.kind === 'compound' || e.kind === 'map') && e.names.length)
      add(e, `${e.kind[0]}:${e.names[0]}`, e.names, e.label)
  }
  const inGroup = new Set<string>()
  for (const e of kgml.entries) {
    if (e.kind !== 'group' || !e.components?.length) continue
    const members = e.components
      .map((c) => byEntry.get(c))
      .filter((c): c is KgmlEntry => c?.kind === 'gene')
    if (!members.length) continue
    for (const c of members) inGroup.add(nodeOf.get(c.id)!)
    const genes = [...new Set(members.flatMap((c) => c.names))]
    add(
      e,
      `c:${members
        .map((c) => nodeOf.get(c.id))
        .sort()
        .join('|')}`,
      genes,
      members.map((c) => c.label).join('·')
    )
  }
  const edges = new Map<string, PathEdge>()
  const link = (
    a: string | undefined,
    b: string | undefined,
    e: Omit<PathEdge, 'from' | 'to'>
  ): void => {
    if (!a || !b || a === b) return
    const key = `${a}>${b}>${e.kind}`
    if (!edges.has(key)) edges.set(key, { from: a, to: b, ...e })
  }
  const metabolic = kgml.reactions.length > 0
  for (const r of kgml.relations) {
    if (
      metabolic &&
      byEntry.get(r.from)?.kind === 'gene' &&
      r.subtypes.every((s) => s === 'compound')
    )
      continue
    link(nodeOf.get(r.from), nodeOf.get(r.to), edgeOf(r.subtypes))
  }
  // A reversible reaction runs the way the map reads. KEGG writes its substrate and product
  // either way round, which against its neighbours would make a cycle of a chain (glycolysis run
  // half backwards); KEGG draws its maps to read down and across the page. One it doesn't place
  // carries on from its neighbours (what one makes, the next takes). A true loop (glycolysis'
  // kinase against gluconeogenesis' phosphatase) stays, for the layout to cut where the drawing
  // runs back.
  const atOf = (id: string): { x: number; y: number } | undefined => byEntry.get(id)?.at
  const meanAt = (ids: string[]): { x: number; y: number } | null => {
    const ps = ids.map(atOf).filter((q): q is { x: number; y: number } => !!q)
    return ps.length
      ? {
          x: ps.reduce((a, q) => a + q.x, 0) / ps.length,
          y: ps.reduce((a, q) => a + q.y, 0) / ps.length
        }
      : null
  }
  const cpd = (ids: string[]): string[] => ids.map((id) => nodeOf.get(id) ?? id)
  // a reversible reaction reads the way KEGG's page does: down where it's drawn going down at
  // all (a split into two products sits wide of its substrate), else rightward
  const set: ({ subs: string[]; prods: string[] } | null)[] = kgml.reactions.map((r) => {
    if (!r.reversible) return { subs: r.substrates, prods: r.products }
    const a = meanAt(r.substrates)
    const b = meanAt(r.products)
    if (!a || !b || (a.x === b.x && a.y === b.y)) return null
    const back = Math.abs(b.y - a.y) >= DOWN_SLANT * Math.abs(b.x - a.x) ? b.y < a.y : b.x < a.x
    return back
      ? { subs: r.products, prods: r.substrates }
      : { subs: r.substrates, prods: r.products }
  })
  const touching = new Map<string, number[]>()
  kgml.reactions.forEach((r, i) => {
    for (const c of cpd([...r.substrates, ...r.products]))
      touching.set(c, [...(touching.get(c) ?? []), i])
  })
  // Downstream first: what a set reaction makes, the next takes — a chain read on from its one-way
  // steps. Only then upstream (what one takes, another made), which a branch point makes a guess:
  // a compound two reactions take tells nothing of which one runs the other way.
  const carryOn = (from: number[], upstream: boolean): void => {
    const queue = [...from]
    while (queue.length) {
      const i = queue.shift()!
      const made = new Set(cpd(set[i]!.prods))
      const taken = new Set(cpd(set[i]!.subs))
      for (const c of upstream ? [...made, ...taken] : made)
        for (const j of touching.get(c) ?? []) {
          if (set[j]) continue
          const r = kgml.reactions[j]
          const asSub = cpd(r.substrates).includes(c)
          // what i makes, j takes; what i takes, j makes
          const keep = made.has(c) ? asSub : !asSub
          set[j] = keep
            ? { subs: r.substrates, prods: r.products }
            : { subs: r.products, prods: r.substrates }
          queue.push(j)
        }
    }
  }
  const setNow = (): number[] => set.flatMap((r, i) => (r ? [i] : []))
  carryOn(setNow(), false)
  carryOn(setNow(), true)
  // (one KEGG doesn't place: as written)
  kgml.reactions.forEach((r, i) => {
    if (!set[i]) set[i] = { subs: r.substrates, prods: r.products }
  })
  kgml.reactions.forEach((r, i) => {
    const subIds = set[i]!.subs
    const prodIds = set[i]!.prods
    const enzymes = [...new Set(r.enzymes.map((id) => nodeOf.get(id)).filter(Boolean))]
    const subs = subIds.map((id) => nodeOf.get(id))
    const prods = prodIds.map((id) => nodeOf.get(id))
    const plain = { kind: 'react' as const, dashed: false }
    if (!enzymes.length) for (const s of subs) for (const p of prods) link(s, p, plain)
    for (const en of enzymes) {
      for (const s of subs) link(s, en, plain)
      for (const p of prods) link(en, p, plain)
    }
  })
  // what's drawn: every gene and complex (a complex's member only where it's linked on its own),
  // compounds and maps where linked
  const linked = new Set<string>()
  for (const e of edges.values()) linked.add(e.from).add(e.to)
  const kept = [...nodes.values()].filter((n) =>
    n.kind === 'gene'
      ? !inGroup.has(n.id) || linked.has(n.id)
      : n.kind === 'group' || linked.has(n.id)
  )
  const keptIds = new Set(kept.map((n) => n.id))
  return {
    title: kgml.title,
    nodes: kept,
    edges: [...edges.values()].filter((e) => keptIds.has(e.from) && keptIds.has(e.to))
  }
}
