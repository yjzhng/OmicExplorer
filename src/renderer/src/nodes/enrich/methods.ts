/** The enrichment plot's methods rows: the test (ORA or GSEA, each with the parameters its run
 *  uses — engine/enrich/ora.ts, gsea.ts), the term set, and the FDR a term is drawn below. The
 *  term cap (Max terms) only limits what's drawn, so it's left out; so are the style, order and
 *  palettes. The test's rows are shared with other kinds (kit/methods.ts). */
import type { EnrichConfig } from '../../graph/config/enrich'
import { methodRows } from '../../graph/methods/rows'
import type { MethodRow } from '../../graph/methods/types'
import { enrichTest, fdrCut, moduleRows, termSetName } from '../kit/methods'

export function enrichMethods(config: unknown): MethodRow[] {
  const c = config as Partial<EnrichConfig>
  const m = methodRows()
  m.in('Enrichment')
  // the saved set, else (genes without it) the first of ENRICH_FALLBACK the genes carry
  m.add('terms', termSetName(c.source))
  enrichTest(m, c.method)
  m.add('FDR below', fdrCut(c.termFdr))
  m.in('Modules')
  m.add('gene modules', !!c.modules)
  if (c.modules) moduleRows(m)
  return m.rows
}
