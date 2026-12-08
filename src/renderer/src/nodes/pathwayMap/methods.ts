/** The pathway map's methods rows: which maps it offers and what a gene box shows, as its run and
 *  maps.ts compute them — an ORA of each pathway source (no setting changes it) picks the maps. The
 *  map shown, its layout and the process lit are left out: they pick what's drawn. */
import type { PathwayMapConfig } from '../../graph/config/enrich'
import { methodRows } from '../../graph/methods/rows'
import type { MethodRow } from '../../graph/methods/types'
import { enrichTest } from '../kit/methods'
import { ENRICHED_FDR } from './maps'

export function pathwayMapMethods(config: unknown): MethodRow[] {
  const c = config as Partial<PathwayMapConfig>
  const m = methodRows()
  m.in('Maps')
  m.add(
    'source',
    c.source === 'reactome'
      ? 'Reactome'
      : c.source === 'kegg'
        ? 'KEGG'
        : 'the first the genes carry (KEGG, else Reactome)'
  )
  m.add(
    'maps listed',
    `the pathways enriched below FDR ${ENRICHED_FDR}, best first; where none is, every map holding a significant gene, the most first`
  )
  m.add(
    'gene value',
    'log₂FC; a gene in several rows: its strongest significant row, else its strongest'
  )

  m.in('Enrichment')
  enrichTest(m, 'ora')
  return m.rows
}
