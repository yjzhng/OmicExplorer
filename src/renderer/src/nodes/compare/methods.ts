/** A Compare's and a Curve fit's methods rows: the design (what's compared against what, in which
 *  context), the test, and how genes are called — each default spelled out (graph/config/compare.ts,
 *  engine stats.ts). One describer for both tiles: they share CompareConfig. */
import {
  CC_Q_MIN,
  condLabel,
  type ConditionKey,
  type CondSelector,
  DESCRIBE_Q,
  fdrMethodOf,
  presetModel,
  SAM_PERMUTATIONS,
  SAM_S0,
  samPermutationConditions,
  type ThresholdConfig,
  thresholdLabel,
  validFilterOn
} from '../../engine'
import {
  type CompareConfig,
  curveMethodOf,
  describesAll,
  modelViewOf
} from '../../graph/config/compare'
import { fitOf, SHAPE_LABEL } from '../../graph/models/axisFits'
import { conds, fmt, fromLog10, methodRows } from '../../graph/methods/rows'
import type { MethodRow } from '../../graph/methods/types'

type Rows = ReturnType<typeof methodRows>

/** A side of the comparison: each pinned condition's values ("cmpd: drugA, drugB; dose: 10"). */
const side = (s: CondSelector | undefined): string => {
  const parts = Object.entries(s ?? {})
    .filter(([, v]) => v && v.length)
    .map(([c, v]) => `${condLabel(c as ConditionKey)}: ${v!.join(', ')}`)
  return parts.length ? parts.join('; ') : '—'
}

const FDR_NAME = { none: 'none (raw p)', bh: 'Benjamini–Hochberg', bonferroni: 'Bonferroni' }

/** How genes are called: the method, its boundary and cutoffs. */
function statistic(m: Rows, t: ThresholdConfig, isCurveFit: boolean): void {
  m.in('Calling genes')
  if (!isCurveFit) {
    const min = t.validFilterUnit === 'count' ? t.validFilterCount : t.validFilterPct
    m.add(
      'valid filter',
      !validFilterOn(t)
        ? 'off'
        : min == null
          ? 'all replicates'
          : t.validFilterUnit === 'count'
            ? `at least ${min} replicates per group`
            : `at least ${min}% per group`
    )
  }
  if (t.type === 'sam_fdr') {
    m.add('method', 'SAM (moderated t, permutation FDR)')
    m.add('fudge factor s0', t.samS0 ?? SAM_S0)
    m.add('permutations', t.permutations ?? SAM_PERMUTATIONS)
    m.add(
      'permutation grouping',
      samPermutationConditions(t).map(condLabel).join(' × ') || 'unrestricted within comparison'
    )
    m.add('FDR ≤', fromLog10(t.statMin))
  } else if (t.type === 'curvecurator') {
    m.add('method', 'CurveCurator relevance score (F-test shrunk by fold change)')
    m.add('α', fromLog10(t.statMin))
    m.add('called by', t.ccCallBy === 'fdr' ? 'target FDR (decoy curves)' : 'α cutoff')
    if (t.ccCallBy === 'fdr') m.add('target FDR', fromLog10(t.ccQMin ?? CC_Q_MIN))
    m.add('|log₂FC| limit (up)', t.fcHigh)
    if (t.asymmetric) m.add('|log₂FC| limit (down)', -t.fcLow)
  } else {
    m.add('method', 'P-value')
    const fdr = fdrMethodOf(t)
    m.add('significance', fdr === 'none' ? 'p' : 'q')
    m.add('multiple-testing correction', FDR_NAME[fdr])
    m.add('boundary', t.type === 'linear' ? 'linear' : 'hyperbolic')
    if (t.type === 'linear') {
      m.add(`${fdr === 'none' ? 'p' : 'q'} ≤`, fromLog10(t.statMin))
      m.add('log₂FC ≥ (up)', t.fcHigh)
      m.add('log₂FC ≤ (down)', t.fcLow)
    } else {
      // −log₁₀ stat > P_lim + b / (|log₂FC| − FC_lim), stored with s0 = −FC_lim
      m.add(`${fdr === 'none' ? 'p' : 'q'} asymptote`, fromLog10(t.statMin))
      m.add('|log₂FC| asymptote FC_lim (up)', -t.s0)
      if (t.asymmetric) m.add('|log₂FC| asymptote FC_lim (down)', -(t.s0Down ?? t.s0))
      m.add('curvature b', t.b)
    }
  }
  m.add('asymmetric up / down', !!t.asymmetric)
  m.add('as written in results', thresholdLabel(t))
}

function comparison(m: Rows, c: CompareConfig): void {
  const anova = c.analysis === 'anova'
  m.in('Design')
  m.add('analysis', anova ? 'ANOVA (an F-test per factor and interaction)' : 't-test')
  if (c.compared) m.add('compared conditions', conds(c.compared))
  m.add('test values', side(c.num))
  m.add('control', side(c.den))
  m.add('matched like-for-like', conds(c.match))
  if (c.pool) m.add('pooled', conds(c.pool))
  if (anova) {
    const numeric = (c.compared ?? []).filter((k) => !(c.asFactor ?? []).includes(k))
    m.add('numeric conditions as factors', conds(c.asFactor))
    if (numeric.length) m.add('scale of slopes', axisScales(c, numeric))
  } else {
    m.add('batches', c.splitBatch ? 'one comparison per batch' : 'blocked in the t-test (when set)')
  }
}

/** Each axis's scale: as set in the window, else read off its levels' spacing. */
const axisScales = (c: CompareConfig, axes: readonly ConditionKey[]): string =>
  axes.map((a) => `${condLabel(a)}: ${c.axisScale?.[a] ?? 'from the levels’ spacing'}`).join('; ')

function curveFit(m: Rows, c: CompareConfig): void {
  const surface = !!c.surface
  const axes: ConditionKey[] = surface
    ? (c.surfacePair ?? ['dose', 'time'])
    : [c.curveAxis ?? 'dose']
  const detection = c.detection ?? '4pl'
  m.in('Design')
  m.add('analysis', 'curve fit')
  m.add('dimensions', surface ? '2D (a surface)' : '1D (a curve)')
  m.add(surface ? 'axes' : 'axis', conds(axes))
  m.add('treatments', side(c.num))
  m.add('control', side(c.den))
  m.add('matched like-for-like', conds(c.match))
  if (c.controlBackground) m.add('control', 'a background treatment, not the vehicle')
  for (const a of axes) {
    m.add(`${condLabel(a)}: scale`, c.axisScale?.[a] ?? 'from the levels’ spacing (else linear)')
    m.add(
      `${condLabel(a)}: baseline`,
      (c.axisBaseline?.[a] ?? presetModel(a).baseline) === 'matched'
        ? 'its own first level (matched)'
        : 'the control (reference)'
    )
  }

  m.in('Model')
  const method = curveMethodOf(c)
  m.add(
    'method',
    method === 'hybrid' ? 'Hybrid' : method === '4pl' ? '4PL (CurveCurator)' : 'custom'
  )
  axes.forEach((a, i) => {
    const f = fitOf(c.axisFits, axes, i, detection, c.axisBaseline)
    m.add(`${condLabel(a)}: detector`, SHAPE_LABEL[f.detect])
    m.add(`${condLabel(a)}: descriptor`, SHAPE_LABEL[f.describe])
    if (surface && f.describe === '4pl')
      m.add(`${condLabel(a)}: midpoint drifts along the other`, f.coupled)
  })
  if (surface) {
    const intent = c.surfaceIntent ?? 'shape'
    m.add(
      'fitted for',
      intent === 'changes' ? 'response changes across the other axis' : 'the response’s shape'
    )
    if (intent === 'changes') {
      m.add('response axis', c.responseAxis ? condLabel(c.responseAxis) : '—')
      m.add(
        'F null',
        c.changesStat === 'nparc' ? 'NPARC (df across genes)' : 'adjusted F (simulated)'
      )
    }
  } else if (detection === '4pl') {
    m.add('interpolation', !!c.interpolation)
  }
  m.add(
    'described',
    describesAll(c, surface) ? 'every gene' : `responders only (q ≤ ${fmt(DESCRIBE_Q)})`
  )
  // the fold changes every step below reads (graph/results/modelView.ts)
  m.add(
    'fold changes passed on',
    modelViewOf(c) === 'descriptor'
      ? 'the descriptor’s (none for an undescribed gene)'
      : 'the detector’s'
  )
}

export function compareMethods(config: unknown): MethodRow[] {
  const c = config as CompareConfig
  const m = methodRows()
  if (c.analysis === 'curve_fit') curveFit(m, c)
  else comparison(m, c)
  statistic(m, c.threshold, c.analysis === 'curve_fit')
  return m.rows
}
