/** Load data's settings by role (graph/config/roles.ts): the files and what they were when read
 *  are the data's; how they're read — the import mapping, numeric conditions, units — is import. */
import type { LoadConfig } from '../../graph/config/load'
import type { SettingRoles } from '../../graph/config/roles'

export const loadRoles: SettingRoles<LoadConfig> = {
  mode: 'import',
  data: 'data',
  samplesheet: 'data',
  db: 'data',
  matrix: 'data',
  units: 'import',
  numericConditions: 'import',
  interactive: 'import',
  convertedFrom: 'data',
  readStamps: 'data'
}
