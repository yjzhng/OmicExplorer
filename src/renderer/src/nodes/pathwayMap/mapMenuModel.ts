/** The map menu's tree (MapMenu): the source's whole catalogue, category › group › map, as the
 *  gene menu groups pathways — filtered to what the facet has on each map, each level with its
 *  enriched / called tally so the relevant maps read in the context of the rest. Pure. */
import type { CatalogueMap } from './maps'

/** Which of the catalogue's maps the menu lists. */
export type MapFilter = 'all' | 'measured' | 'called' | 'enriched'
export const MAP_FILTERS: readonly MapFilter[] = ['all', 'measured', 'called', 'enriched']

export const keeps = (f: MapFilter, m: CatalogueMap): boolean =>
  f === 'all' || (f === 'measured' ? m.measured > 0 : f === 'called' ? m.called > 0 : m.fdr != null)

/** An FDR, short. */
export const fmtFdr = (v: number): string => (v < 0.001 ? v.toExponential(1) : v.toPrecision(2))

/** Where a map sits without a fetched hierarchy. */
export const UNPLACED = 'Other'

/** A level's tally: its maps listed, and of those enriched, and holding a called gene. */
export interface Tally {
  maps: number
  enriched: number
  called: number
}

export type MenuRow =
  | { t: 'cat'; key: string; name: string; tally: Tally }
  | { t: 'grp'; key: string; name: string; tally: Tally }
  | { t: 'map'; key: string; m: CatalogueMap; indent: 0 | 1 | 2; path?: string }

interface Level {
  name: string
  maps: CatalogueMap[]
}
interface Cat extends Level {
  groups: Map<string, Level>
}

const tallyOf = (maps: readonly CatalogueMap[]): Tally => ({
  maps: maps.length,
  enriched: maps.filter((m) => m.fdr != null).length,
  called: maps.filter((m) => m.called > 0).length
})

const byName = new Intl.Collator(undefined, { numeric: true }).compare

/** The listed maps, by category and group: in the catalogue's order (KEGG's numbering follows its
 *  categories), or by name (`byNames`: Reactome's ids say nothing). */
function grouped(maps: readonly CatalogueMap[], byNames: boolean): Cat[] {
  const cats = new Map<string, Cat>()
  for (const m of maps)
    for (const pl of m.places ?? [{ cat: UNPLACED }]) {
      const c =
        cats.get(pl.cat) ??
        cats.set(pl.cat, { name: pl.cat, maps: [], groups: new Map() }).get(pl.cat)!
      if (!pl.grp) c.maps.push(m)
      else {
        const g =
          c.groups.get(pl.grp) ?? c.groups.set(pl.grp, { name: pl.grp, maps: [] }).get(pl.grp)!
        g.maps.push(m)
      }
    }
  const out = [...cats.values()]
  if (byNames) {
    out.sort((a, b) => byName(a.name, b.name))
    for (const c of out) {
      c.maps.sort((a, b) => byName(a.name, b.name))
      c.groups = new Map([...c.groups].sort((a, b) => byName(a[0], b[0])))
      for (const g of c.groups.values()) g.maps.sort((a, b) => byName(a.name, b.name))
    }
  }
  // the unplaced last
  return [...out.filter((c) => c.name !== UNPLACED), ...out.filter((c) => c.name === UNPLACED)]
}

export const catKey = (cat: string): string => `c|${cat}`
export const grpKey = (cat: string, grp: string): string => `g|${cat}|${grp}`

/** The menu's rows: each category, open ones with their maps then their groups (open ones with
 *  their maps). Searching (`query`), the matching maps flat, each with its place. */
export function menuRows(
  catalogue: readonly CatalogueMap[],
  opts: { filter: MapFilter; open: ReadonlySet<string>; query?: string; byNames: boolean }
): MenuRow[] {
  const listed = catalogue.filter((m) => keeps(opts.filter, m))
  const q = opts.query?.trim().toLowerCase()
  if (q) {
    const rows: MenuRow[] = []
    for (const m of listed) {
      if (!m.name.toLowerCase().includes(q)) continue
      const pl = m.places?.[0]
      const path = pl ? [pl.cat, pl.grp].filter(Boolean).join(' › ') : undefined
      rows.push({ t: 'map', key: `s|${m.id}`, m, indent: 0, ...(path ? { path } : null) })
    }
    return byNamesSorted(rows, opts.byNames)
  }
  const rows: MenuRow[] = []
  for (const c of grouped(listed, opts.byNames)) {
    const all = [...c.maps, ...[...c.groups.values()].flatMap((g) => g.maps)]
    const ck = catKey(c.name)
    rows.push({ t: 'cat', key: ck, name: c.name, tally: tallyOf([...new Set(all)]) })
    if (!opts.open.has(ck)) continue
    for (const m of c.maps) rows.push({ t: 'map', key: `${ck}|${m.id}`, m, indent: 1 })
    for (const g of c.groups.values()) {
      const gk = grpKey(c.name, g.name)
      rows.push({ t: 'grp', key: gk, name: g.name, tally: tallyOf(g.maps) })
      if (opts.open.has(gk))
        for (const m of g.maps) rows.push({ t: 'map', key: `${gk}|${m.id}`, m, indent: 2 })
    }
  }
  return rows
}

const byNamesSorted = (rows: MenuRow[], byNames: boolean): MenuRow[] =>
  byNames
    ? rows.sort((a, b) => (a.t === 'map' && b.t === 'map' ? byName(a.m.name, b.m.name) : 0))
    : rows

/** The levels holding a map (opened when the menu opens on it). */
export function levelsOf(m: CatalogueMap | undefined): string[] {
  if (!m) return []
  return (m.places ?? [{ cat: UNPLACED }]).flatMap((pl) =>
    pl.grp ? [catKey(pl.cat), grpKey(pl.cat, pl.grp)] : [catKey(pl.cat)]
  )
}

/** Each filter's count of maps, for its pill. */
export const filterCounts = (catalogue: readonly CatalogueMap[]): Record<MapFilter, number> =>
  Object.fromEntries(
    MAP_FILTERS.map((f) => [f, catalogue.filter((m) => keeps(f, m)).length])
  ) as Record<MapFilter, number>
