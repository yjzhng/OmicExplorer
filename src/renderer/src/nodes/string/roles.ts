/** STRING network's settings by role (graph/config/roles.ts): the species, the genes sent (the
 *  cap), the confidence cut and the interactors decide the network and its modules — analysis.
 *  The node outlines and colours are look. */
import type { StringConfig } from '../../graph/config/enrich'
import type { SettingRoles } from '../../graph/config/roles'

export const stringRoles: SettingRoles<StringConfig> = {
  fcPalette: 'look',
  effectColors: 'look',
  confidence: 'analysis',
  maxGenes: 'analysis',
  addInteractors: 'analysis',
  species: 'analysis',
  queryOutline: 'look',
  queryOutlineColor: 'look',
  interactorOutline: 'look',
  interactorOutlineColor: 'look',
  quick: 'look'
}
