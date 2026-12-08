/** The Venn & UpSet plot's methods rows: what its sets hold and the rule a member is in by. From
 *  Clean data a set is a sample group's measured genes; from a Compare / Curve fit a facet's
 *  called genes, or its enriched terms (the enrichment plot's test). The config can't tell which
 *  it hangs off, so a genes config states both. Defaults as model.ts applies them. The view,
 *  column order and cap, and the palette are left out. */
import { condLabel } from '../../engine'
import type { SetCompareConfig } from '../../graph/config/enrich'
import { methodRows } from '../../graph/methods/rows'
import type { MethodRow } from '../../graph/methods/types'
import { enrichTest, termSetName } from '../kit/methods'
import { DEFAULT_FDR, DEFAULT_LEVELS, DEFAULT_SETS, DEFAULT_SHARE } from './model'

const DIRECTION: Record<string, string> = {
  any: 'up or down',
  up: 'up',
  down: 'down',
  split: 'up and down as two sets'
}

export function setCompareMethods(config: unknown): MethodRow[] {
  const c = config as Partial<SetCompareConfig>
  const m = methodRows()
  const terms = c.elements === 'terms'
  const direction = c.direction ?? 'any'
  if (terms) {
    m.in('Sets')
    m.add('show', 'enriched terms')
    m.add('a set', 'a facet’s terms enriched below the FDR')
    m.add('direction', DIRECTION[direction] ?? direction)
    m.add('sets', c.sets?.length ? c.sets.join(', ') : `the first ${DEFAULT_SETS}`)
    m.in('Enrichment')
    m.add('terms', termSetName(c.source))
    enrichTest(m, c.method)
    m.add('FDR below', c.termFdr ?? DEFAULT_FDR)
    return m.rows
  }

  m.in('Sets (Clean data)')
  const by = c.groupBy
  m.add(
    'group by',
    by === 'sample'
      ? 'each sample'
      : by?.length
        ? by.map(condLabel).join(', ')
        : 'the first condition with two or more levels'
  )
  const share = c.minShare ?? DEFAULT_SHARE
  m.add(
    'measured in ≥',
    share > 0 ? `${Number((share * 100).toPrecision(6))}% of the group’s samples` : 'any one sample'
  )
  m.add('sets', c.sets?.length ? c.sets.join(', ') : `every level (up to ${DEFAULT_LEVELS})`)

  m.in('Sets (comparison)')
  m.add('a set', 'a facet’s significant genes')
  m.add('direction', DIRECTION[direction] ?? direction)
  m.add('sets', c.sets?.length ? c.sets.join(', ') : `the first ${DEFAULT_SETS}`)

  if (c.geneSets?.length) {
    m.in('Saved gene sets')
    m.add('gene sets', c.geneSets.length)
  }
  return m.rows
}
