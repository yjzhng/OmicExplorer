/** The STRING network's methods rows: the genes sent to STRING, the link confidence and the
 *  interactors, as its run reads them (run.ts; ui/plot/stringModel.ts) and its view resolves an
 *  unset confidence (View.tsx). The node outlines and palette are left out. */
import type { StringConfig } from '../../graph/config/enrich'
import { methodRows } from '../../graph/methods/rows'
import type { MethodRow } from '../../graph/methods/types'
import { stringLevelScore, stringSendLimit } from '../../ui/plot/stringModel'

/** The gene cap unset (or 0): the run's and view's default. */
const MAX_GENES = 40

export function stringMethods(config: unknown): MethodRow[] {
  const c = config as Partial<StringConfig>
  const m = methodRows()
  const maxGenes = c.maxGenes && c.maxGenes > 0 ? c.maxGenes : MAX_GENES
  m.in('Query')
  m.add('database', 'STRING (local links file for the organism)')
  m.add(
    'species',
    c.species && c.species > 0 ? `NCBI taxon ${c.species}` : 'from the annotations (NCBI taxon)'
  )
  m.add('networks', 'one per facet of the comparison')
  m.add('genes', 'the significant genes, each at its largest |log₂FC|, strongest first')
  m.add('genes sent', `the strongest ${stringSendLimit(maxGenes)}`)
  m.add(
    'max genes',
    `${maxGenes} nodes drawn (connected query genes first, then interactors; most connected first)`
  )

  m.in('Network')
  m.add(
    'confidence ≥',
    c.confidence
      ? `${stringLevelScore(c.confidence)} (combined score)`
      : 'auto (the highest of 0.15 / 0.40 / 0.70 / 0.90 with a network)'
  )
  m.add('interactors', c.addInteractors ? 'first-shell interactors added' : 'none')

  // fixed (stringModel.ts buildStringModel): no setting changes them
  m.in('Modules')
  m.add('clustering', 'Markov clustering (MCL, inflation 2) on the link scores')
  m.add(
    'labels',
    'KEGG pathways over-represented among a module’s query genes (hypergeometric, BH FDR < 0.05; background: the drawn query genes with a pathway)'
  )
  return m.rows
}
