/** geneBar: its node contract (see nodes/contract.ts). */
import type { BarConfig } from '../../graph/config/genePlots'
import { defineSpec } from '../contract'
import { geneBarMethods } from './methods'
import { geneBarRoles } from './roles'

export const geneBarSpec = defineSpec<'geneBar'>({
  kind: 'geneBar',
  label: 'Bar',
  methods: geneBarMethods,
  roles: geneBarRoles,
  category: 'plotting',
  // Off Clean data: its samples by condition; off a Contrast: its two sides side by side per
  // context.
  input: { accepts: ['quantity', 'contrast'] },
  output: null,
  hasRun: true,
  // Colour left unset: by condition with few samples, by value with many (barColoring). The
  // replicates are shown as dots over their bars from the start.
  defaultConfig: (): BarConfig => ({ replicates: true }),
  plot: {
    tileHint: 'Selected gene value across conditions. Select to view.',
    configurable: true,
    legend: true,
    axes: true
  }
})
