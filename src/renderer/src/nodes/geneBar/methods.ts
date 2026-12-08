/** The gene bar's methods rows: each bar's centre and what its error bar stands for, as
 *  engine/plot/geneBar.ts computes them. Colours, replicate dots, order and the axis are left out. */
import type { BarConfig } from '../../graph/config/genePlots'
import { methodRows } from '../../graph/methods/rows'
import type { MethodRow } from '../../graph/methods/types'

const ERROR: Record<string, string> = {
  sd: 'SD',
  sem: 'SEM',
  ci95: '95% CI of the mean (t)'
}

export function geneBarMethods(config: unknown): MethodRow[] {
  const c = config as Partial<BarConfig>
  const m = methodRows()
  m.in('Bars')
  m.add('bar', 'the mean of the replicates (on a log scale: the geometric mean)')
  const error = c.error ?? 'sd'
  // buildGeneBar: on a log value axis the whiskers are the geometric SD, whatever is picked
  m.add('error bars', `${ERROR[error] ?? error} (on a log scale: the geometric SD)`)
  return m.rows
}
