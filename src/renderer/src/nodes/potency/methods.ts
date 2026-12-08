/** The potency plot's methods rows: what its potency is and where a flat curve goes
 *  (PotencyView.tsx). Which curves are shown, the labels and the look are left out. */
import type { PotencyConfig } from '../../graph/config/dr'
import { methodRows } from '../../graph/methods/rows'
import type { MethodRow } from '../../graph/methods/types'
import { flatPotency } from '../kit/methods'

export function potencyMethods(config: unknown): MethodRow[] {
  const c = config as Partial<PotencyConfig>
  const m = methodRows()
  m.in('Potency')
  m.add('potency', 'pEC50 = −log₁₀ EC50 in molar (on a linear axis: the EC50 itself)')
  m.add('flat curves', flatPotency(c.forcePEC50))
  return m.rows
}
