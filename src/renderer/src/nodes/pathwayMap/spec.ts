/** pathwayMap: its node contract (see nodes/contract.ts). */
import type { PathwayMapConfig } from '../../graph/config/enrich'
import { defineSpec } from '../contract'
import { pathwayMapMethods } from './methods'
import { pathwayMapRoles } from './roles'

/** The pathway sources the genes carry (KEGG, Reactome) — kept by the map: asked on every
 *  canvas render, and a result's annotation map is never changed once made. */
export type MapSource = 'kegg' | 'reactome'
const COLUMN: Record<MapSource, string> = { kegg: 'KEGG', reactome: 'Reactome' }
export const columnOf = (s: MapSource): string => COLUMN[s]
const carried = new WeakMap<object, MapSource[]>()
export function mapSources(ann: Record<string, Record<string, string>> | undefined): MapSource[] {
  if (!ann) return []
  let got = carried.get(ann)
  if (!got) {
    const found = new Set<MapSource>()
    for (const uid in ann) {
      for (const s of ['kegg', 'reactome'] as const) if (ann[uid][COLUMN[s]]) found.add(s)
      if (found.size === 2) break
    }
    got = (['kegg', 'reactome'] as const).filter((s) => found.has(s))
    carried.set(ann, got)
  }
  return got
}

export const pathwayMapSpec = defineSpec<'pathwayMap'>({
  kind: 'pathwayMap',
  label: 'Pathway map',
  methods: pathwayMapMethods,
  roles: pathwayMapRoles,
  subtitle: 'KEGG and Reactome maps coloured by fold change',
  category: 'plotting',
  input: { accepts: ['comparison', 'curves'] },
  output: null,
  hasRun: true,
  defaultConfig: (): PathwayMapConfig => ({}),
  requirement: (u) => {
    if (u.result?.kind !== 'compare') return null // unknown until run
    return mapSources(u.result.annotationMap).length
      ? null
      : 'No KEGG or Reactome pathways on these genes — fetch either in the interactive import (Metadata step), then re-run Clean data and the Compare / Curve fit.'
  },
  plot: {
    configurable: true,
    computes: true
  }
})
