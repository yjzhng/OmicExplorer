/** What a facet's enrichment map is drawn from (layout.ts MapInput): one term set under its own
 *  levels, or several, a column of terms each (layoutSources.ts). Pure: the view builds it,
 *  MapView draws it. */
import {
  type EnrichData,
  type EnrichSource,
  termLevelsOf,
  type TermModules,
  termModules
} from '../../engine'
import type { EnrichMapConfig } from '../../graph/config/enrich'
import { groupOrderOf } from '../enrich/groupOrder'
import { type MapInput, type MapTermIn, termKey } from './layout'
import { mapTerms, sourceName } from './terms'

type Ann = Record<string, Record<string, string>>

export interface MapBuild {
  input: MapInput
  /** the top-level groups in their colour order: the set's own, or the sets' names */
  groupOrder: string[]
}

/** The modules of every tested term (not only those drawn) — of every set, by termKey, where the
 *  map draws several. */
function modulesOf(sets: { data: EnrichData; source?: string }[]): TermModules['of'] {
  return termModules(
    sets.flatMap(({ data, source }) =>
      [...data.up, ...data.down].map((t) => ({
        term: termKey({ term: t.term, source }),
        genes: t.geneIds ?? t.genes,
        pAdjust: t.pAdjust
      }))
    )
  ).of
}

export function mapInput(opts: {
  /** the facet's enrichment, by `${method}|${source}` */
  facet: Record<string, EnrichData> | undefined
  method: 'ora' | 'gsea'
  sources: readonly EnrichSource[]
  cfg: EnrichMapConfig
  modules: boolean
  ann: Ann
  cats: Record<string, string>
  goAncestors?: Record<string, string[]>
}): MapBuild | null {
  const { facet, method, sources, cfg, modules, ann, cats, goAncestors } = opts
  if (sources.length === 1) {
    const source = sources[0]
    const all = facet?.[`${method}|${source}`]
    if (!all) return null
    const lv = termLevelsOf(source, ann, cats)
    const order = groupOrderOf(source, ann, cats)
    const rank = new Map(order.map((g, i) => [g, i]))
    return {
      input: {
        terms: mapTerms(all, cfg),
        levels: lv.levels,
        paths: lv.paths,
        modules: modules ? modulesOf([{ data: all }]) : undefined,
        ancestors: source === 'go' ? goAncestors : undefined,
        topRank: (g) => rank.get(g) ?? order.length
      },
      groupOrder: order
    }
  }
  // several sets: a column of terms per set, coloured by set, and the modules' (layoutSources.ts)
  const terms: MapTermIn[] = []
  const columns: { source: string; name: string }[] = []
  const tested: { data: EnrichData; source: string }[] = []
  for (const source of sources) {
    const all = facet?.[`${method}|${source}`]
    if (!all) continue
    const name = sourceName(source)
    columns.push({ source, name })
    tested.push({ data: all, source })
    for (const t of mapTerms(all, cfg)) terms.push({ ...t, source, category: name })
  }
  if (!columns.length) return null
  terms.sort((a, b) => a.pAdjust - b.pAdjust)
  return {
    input: {
      terms,
      levels: [],
      paths: new Map(),
      modules: modules ? modulesOf(tested) : undefined,
      sourceColumns: columns
    },
    groupOrder: columns.map((c) => c.name)
  }
}
