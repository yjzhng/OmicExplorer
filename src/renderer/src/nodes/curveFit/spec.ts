/** curveFit: its node contract (see nodes/contract.ts). */
import type { CurveFitConfig } from '../../graph/types'
import { CURVECURATOR_THRESHOLD } from '../../graph/config/compare'
import { DEFAULT_THRESHOLD } from '../../engine'
import { defineSpec } from '../contract'
import { compareMethods } from '../compare/methods'
import { compareRoles } from '../compare/roles'

export const curveFitSpec = defineSpec<'curveFit'>({
  kind: 'curveFit',
  label: 'Curve fit',
  methods: compareMethods,
  roles: compareRoles,
  subtitle: 'dose / time curves',
  category: 'processing',
  input: { accepts: ['quantity'], max: 2 },
  output: 'curves',
  hasRun: true,
  defaultConfig: (): CurveFitConfig => ({
    analysis: 'curve_fit',
    method: 'ttest',
    curveAxis: 'dose',
    // Fresh tile: nothing declared — the user opens "Configure curve fit" to pick the
    // treatments and the control.
    num: {},
    den: {},
    match: [],
    condition: 'cmpd',
    pairNum: '',
    pairDen: '',
    condition2: 'dose',
    pair2Num: '',
    pair2Den: '',
    threshold: { ...DEFAULT_THRESHOLD, ...CURVECURATOR_THRESHOLD }
  })
})
