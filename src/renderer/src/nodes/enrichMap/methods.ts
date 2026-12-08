/** The enrichment map's methods rows: the enrichment plot's test (the same run), the term sets it
 *  maps, the FDR a term is mapped below and its term modules. The term cap, direction, layout,
 *  overlap and palettes only change what's drawn, so they're left out. */
import type { EnrichMapConfig } from '../../graph/config/enrich'
import { methodRows } from '../../graph/methods/rows'
import type { MethodRow } from '../../graph/methods/types'
import { enrichTest, fdrCut, moduleRows, termSetName } from '../kit/methods'
import { MAP_SOURCES, mapCut } from './terms'

export function enrichMapMethods(config: unknown): MethodRow[] {
  const c = config as Partial<EnrichMapConfig>
  const m = methodRows()
  m.in('Enrichment')
  // the sets picked (those the genes carry, in band order), else the one source (mapSources)
  const picked = MAP_SOURCES.filter((s) => c.sources?.includes(s))
  m.add('terms', picked.length ? picked.map(termSetName).join(', ') : termSetName(c.source))
  enrichTest(m, c.method)
  // an older map's "every significant term" reads as FDR 0.05 (mapCut)
  m.add('FDR below', fdrCut(mapCut({ terms: c.terms, termFdr: c.termFdr, topTerms: 0 }).fdr))
  m.in('Modules')
  const modules = c.modules ?? true
  m.add('gene modules', modules)
  if (modules) moduleRows(m)
  return m.rows
}
