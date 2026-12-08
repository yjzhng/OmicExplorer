/** A KEGG map's KGML, read for the pathway map's own drawing: its entries (genes, complexes,
 *  compounds, links to other maps), the relations between them (activation, inhibition, binding…)
 *  and its reactions (substrate → enzyme → product), with where KEGG draws each — for its own
 *  coordinates (placed.ts), or the topology alone laid out afresh (graph.ts, elk.ts). Pure (no
 *  DOM): the tags are flat and regular. */

export type EntryKind = 'gene' | 'group' | 'compound' | 'map'

export interface KgmlEntry {
  id: string
  kind: EntryKind
  /** its KEGG ids: genes ("hsa:1956", several where it stands for paralogues), a compound
   *  ("cpd:C00031"), a map ("path:hsa04210") */
  names: string[]
  /** the name KEGG prints for it (its graphics name's first) */
  label: string
  /** a complex's member entries */
  components?: string[]
  /** where KEGG draws it (its first box's centre) — laid out afresh, which way a reversible
   *  reaction reads */
  at?: { x: number; y: number }
  /** its box as KEGG draws it: centre, width and height (its first graphics) */
  box?: { x: number; y: number; w: number; h: number }
}

export interface KgmlRelation {
  from: string
  to: string
  /** KEGG's subtypes: activation, inhibition, expression, repression, binding/association,
   *  indirect effect, phosphorylation, … */
  subtypes: string[]
}

export interface KgmlReaction {
  /** the enzyme entries catalysing it */
  enzymes: string[]
  substrates: string[]
  products: string[]
  reversible: boolean
}

export interface Kgml {
  title: string
  entries: KgmlEntry[]
  relations: KgmlRelation[]
  reactions: KgmlReaction[]
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'"
}
const decode = (s: string): string =>
  s.replace(/&(#\d+|[a-z]+);/g, (m, e: string) =>
    e.startsWith('#') ? String.fromCharCode(Number(e.slice(1))) : (ENTITIES[e] ?? m)
  )

function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const m of tag.matchAll(/([\w:-]+)="([^"]*)"/g)) out[m[1]] = decode(m[2])
  return out
}

/** Every `<tag …>…</tag>` or `<tag …/>`: its attributes and body. */
function* elements(
  text: string,
  tag: string
): Generator<{ a: Record<string, string>; body: string }> {
  const re = new RegExp(`<${tag}\\b([^>]*?)(/>|>([\\s\\S]*?)</${tag}>)`, 'g')
  for (const m of text.matchAll(re)) yield { a: attrs(m[1]), body: m[3] ?? '' }
}

const KINDS: Record<string, EntryKind> = {
  gene: 'gene',
  group: 'group',
  compound: 'compound',
  glycan: 'compound',
  map: 'map'
}

export function parseKgml(text: string): Kgml {
  const title = attrs(/<pathway\b[^>]*>/.exec(text)?.[0] ?? '').title ?? ''
  const entries: KgmlEntry[] = []
  for (const { a, body } of elements(text, 'entry')) {
    const kind = KINDS[a.type ?? '']
    if (!kind || !a.id) continue
    const g = attrs(/<graphics\b[^>]*>/.exec(body)?.[0] ?? '')
    const components = [...body.matchAll(/<component\b[^>]*\bid="([^"]+)"/g)].map((m) => m[1])
    entries.push({
      id: a.id,
      kind,
      names: (a.name ?? '').split(/\s+/).filter((n) => n && n !== 'undefined'),
      label: (g.name ?? '')
        .split(',')[0]
        .replace(/\.\.\.$/, '')
        .trim(),
      ...(components.length ? { components } : null),
      ...(Number.isFinite(Number(g.x)) && Number.isFinite(Number(g.y)) && g.x && g.y
        ? {
            at: { x: Number(g.x), y: Number(g.y) },
            box: {
              x: Number(g.x),
              y: Number(g.y),
              w: Number(g.width) || 0,
              h: Number(g.height) || 0
            }
          }
        : null)
    })
  }
  const relations: KgmlRelation[] = []
  for (const { a, body } of elements(text, 'relation')) {
    if (!a.entry1 || !a.entry2 || a.type === 'maplink') continue
    relations.push({
      from: a.entry1,
      to: a.entry2,
      subtypes: [...body.matchAll(/<subtype\b[^>]*\bname="([^"]+)"/g)].map((m) => m[1])
    })
  }
  const reactions: KgmlReaction[] = []
  for (const { a, body } of elements(text, 'reaction')) {
    const ids = (tag: string): string[] =>
      [...body.matchAll(new RegExp(`<${tag}\\b[^>]*\\bid="([^"]+)"`, 'g'))].map((m) => m[1])
    reactions.push({
      enzymes: (a.id ?? '').split(/\s+/).filter(Boolean),
      substrates: ids('substrate'),
      products: ids('product'),
      reversible: a.type === 'reversible'
    })
  }
  return { title, entries, relations, reactions }
}
