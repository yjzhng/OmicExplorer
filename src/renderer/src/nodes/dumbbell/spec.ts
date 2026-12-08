/** dumbbell: its node contract (see nodes/contract.ts). */
import type { DumbbellConfig } from '../../graph/config/genePlots'
import { defineSpec } from '../contract'
import { dumbbellRoles } from './roles'

export const dumbbellSpec = defineSpec<'dumbbell'>({
  kind: 'dumbbell',
  label: 'Dumbbell',
  roles: dumbbellRoles,
  category: 'plotting',
  input: { accepts: ['contrast'] },
  output: null,
  hasRun: true,
  defaultConfig: (): DumbbellConfig => ({ capEnabled: true, topGenes: 20 }),
  plot: {
    tileHint: 'Group A ↔ group B per gene. Select to view.',
    configurable: true,
    legend: true,
    axes: true
  }
})
