/**
 * The Curve fit window: Model (model, axis — any numeric condition, or dose × time — a surface's fit,
 * and the baseline's kind), Filter (each condition's values kept), Baseline (picked with the grid's
 * header chips — the curve's axis by its partner; the grid only shows the result), Context
 * (the other conditions' values, their curves left out by clicking), and the engine's own preview of
 * the config it compiles (curveModel). Baselines the engine can't run yet are disabled with the reason.
 */
import { type ReactNode, useMemo, useState } from 'react'

import {
  type CompareInput,
  compareSlices,
  type ConditionKey,
  condLabel,
  type CustomConditionKey,
  type DataShape,
  isNumericCond,
  numericConds,
  orderConds,
  previewCompare,
  type StandardRow,
  type ThresholdConfig
} from '../../engine'
import { Formula } from '../../ui/controls/Formula'
import { SURFACE_FNS } from '../../ui/controls/formulaModel'
import { StatusNote } from '../../ui/controls/StatusNote'
import { cv, sampleRows, valuesOf } from '../../graph/models/compareModel'
import { Section, SelectorShell } from '../../graph/dialogs/condRows'
import { detectionOf, fitOf, jointWhy } from '../../graph/models/axisFits'
import {
  baselineLine,
  curveModel,
  type CurveState,
  defaultBaseline,
  readCurveState,
  refAxisOf
} from '../../graph/models/curveModel'
import { readAxisValue, surfacePairs } from '../../graph/models/curveSettings'
import { PreviewTable } from '../../graph/dialogs/selectorParts'
import { useGraph } from '../../graph/store'
import { type CompareConfig, thresholdForDetection } from '../../graph/config/compare'
import { styles } from './curve/styles'
import { curveFormulaOf, curveTableOf } from './curve/curvePreview'
import { ModelSection } from './curve/ModelSection'
import { FilterSection } from './curve/FilterSection'
import { BaselineSection } from './curve/BaselineSection'
import { ContextRows } from './curve/ContextRows'

export function CurveDialog({
  id,
  rows,
  active,
  numericConditions,
  shape,
  initial,
  detection: initialDetection,
  onClose
}: {
  id: string
  /** Clean data's rows — gene × sample, or one per sample (only its samples are read) */
  rows: StandardRow[]
  active: ConditionKey[]
  /** Clean data's declared numeric custom conditions (its schema, with dose and time) */
  numericConditions: readonly CustomConditionKey[]
  shape?: DataShape
  initial: Pick<
    CompareConfig,
    | 'num'
    | 'den'
    | 'match'
    | 'curveAxis'
    | 'surface'
    | 'surfaceDescription'
    | 'surfaceIntent'
    | 'responseAxis'
    | 'describeAll'
    | 'interpolation'
    | 'controlBackground'
    | 'detection'
    | 'curveMethod'
    | 'axisScale'
    | 'axisBaseline'
    | 'axisFits'
    | 'surfacePair'
  >
  /** the tile's model, for a fresh window */
  detection: 'spline' | '4pl'
  onClose: () => void
}): ReactNode {
  const update = useGraph((s) => s.updateConfig)
  const samples = useMemo(() => sampleRows(rows, active), [rows, active])
  const numeric = useMemo(() => numericConds(numericConditions), [numericConditions])
  // the surfaces the data can take: each pair of numeric conditions that both vary (dose × time
  // first); a fresh window opens on the first
  const varying = useMemo(
    () =>
      orderConds(active).filter(
        (c) => isNumericCond(c, numeric) && valuesOf(samples, c, numeric).length > 1
      ),
    [active, numeric, samples]
  )
  const pairs = useMemo(() => surfacePairs(varying), [varying])
  const pairOk = (p: readonly ConditionKey[]): boolean => p.every((c) => varying.includes(c))
  const surfaceOk = pairs.length > 0
  const [state, setState] = useState<CurveState>(() =>
    readCurveState(
      {
        ...initial,
        detection: initial.detection ?? initialDetection,
        surfacePair: initial.surfacePair ?? pairs[0]
      },
      samples,
      active,
      {
        detection: initialDetection,
        axis: surfaceOk && (initial.surface ?? true) ? 'surface' : (initial.curveAxis ?? 'dose')
      },
      numeric
    )
  )
  // the method: a preset of the models (Hybrid / 4PL), or custom — picked here, or by picking a
  // model the preset doesn't (as the tile panel's)
  const [custom, setCustom] = useState(initial.curveMethod === 'custom')
  // which genes get a description (unset: the default — see describesAll), and CurveCurator's
  // interpolation
  const [describeAll, setDescribeAll] = useState<boolean | undefined>(initial.describeAll)
  const [interpolation, setInterpolation] = useState(!!initial.interpolation)
  const method = custom ? 'custom' : state.detection === 'spline' ? 'hybrid' : '4pl'
  const edit = (f: (s: CurveState) => void): void =>
    setState((s) => {
      const n: CurveState = {
        ...s,
        filter: { ...s.filter },
        drop: { ...s.drop },
        base: { ...s.base },
        scales: { ...s.scales },
        ...(s.fits ? { fits: { ...s.fits } } : null)
      }
      f(n)
      return n
    })

  const m = useMemo(
    () => curveModel(state, samples, active, numeric),
    [state, samples, active, numeric]
  )
  const input = useMemo<CompareInput>(
    () => ({
      rows: samples,
      num: m.num,
      den: m.den,
      match: m.match,
      activeConditions: active,
      numericConditions,
      curveAxis: m.refAx,
      axisScale: m.surface ? undefined : m.scale,
      axisBaseline: m.surface ? undefined : m.baseline
    }),
    [
      m.num,
      m.den,
      m.match,
      m.refAx,
      m.surface,
      m.scale,
      m.baseline,
      samples,
      active,
      numericConditions
    ]
  )
  const preview = useMemo(() => (m.picked ? previewCompare(input) : null), [m.picked, input])
  // the samples some curve uses: its group spans at least two axis levels above 0
  const used = useMemo(() => {
    const out = new Set<StandardRow>()
    if (!preview || preview.groups === 0) return out
    for (const s of compareSlices(input).slices) {
      const lv = new Set(
        s.grp
          .map((r) => cv(r, m.refAx))
          .filter((v) =>
            m.scale === 'log' || m.surface ? Number(v) > 0 : v !== '' && Number(v) !== 0
          )
      )
      if (lv.size > 1 && s.denSlice.length) for (const r of s.grp) out.add(r)
    }
    return out
  }, [preview, input, m.refAx, m.scale, m.surface])
  const baseRows = useMemo(() => m.rows.filter(m.isBase), [m])
  // the joint description needs a shape along every axis
  const jointBad =
    m.surface && state.intent === 'shape'
      ? jointWhy(
          m.axisConds.map(
            (_, i) =>
              fitOf(custom ? state.fits : undefined, m.axisConds, i, state.detection).describe
          ),
          m.axisConds
        )
      : null
  // testing changes runs only along an axis the user picked
  const axisMissing =
    m.surface &&
    state.intent === 'changes' &&
    !(state.responseAxis && m.axisConds.includes(state.responseAxis))
      ? 'Pick which curves to fit.'
      : null
  const warnings = [
    ...m.warnings,
    ...(preview?.warnings ?? []),
    ...(jointBad ? [jointBad] : []),
    ...(axisMissing ? [axisMissing] : [])
  ]
  const canApply = m.picked && warnings.length === 0

  const apply = (): void => {
    const cur = (
      useGraph.getState().nodes.find((n) => n.id === id)?.data.config as
        { threshold?: ThresholdConfig } | undefined
    )?.threshold
    // what the axes' detectors amount to (the run's path and its calls)
    const detection = custom
      ? detectionOf(state.fits, m.axisConds, state.detection)
      : state.detection
    const next = cur ? thresholdForDetection(detection, cur, m.surface) : null
    update(id, {
      analysis: 'curve_fit',
      num: m.num,
      den: m.den,
      match: m.match,
      curveAxis: m.refAx,
      surface: surfaceOk ? m.surface : undefined,
      surfacePair: m.surface ? (m.axisConds as [ConditionKey, ConditionKey]) : undefined,
      detection,
      curveMethod: custom ? 'custom' : undefined,
      describeAll,
      interpolation: interpolation || undefined,
      // a custom method's per-axis models; a preset's are its own
      axisFits: custom && state.fits && Object.keys(state.fits).length ? state.fits : undefined,
      // a surface: what it's for (the description follows), and — testing changes — the axis its
      // curves run along when set against the default
      ...(m.surface
        ? {
            surfaceIntent: state.intent,
            responseAxis: state.intent === 'changes' ? (response ?? undefined) : undefined,
            surfaceDescription: undefined
          }
        : {}),
      // only the scales the user set against the detection: the rest follow the data
      axisScale: Object.keys(state.scales ?? {}).length ? state.scales : undefined,
      // what the baseline is to each axis: as the Baseline pick makes it (baselinesOfPick) — kept
      // for the run, never set apart from the pick
      axisBaseline: m.baselines,
      // any baseline the user picks runs (a treated one too): no confirmation to store
      controlBackground: undefined,
      ...(next ? { threshold: next } : {})
    })
    onClose()
  }

  const pickAxis = (v: string): void =>
    edit((s) => {
      const p = readAxisValue(v)
      s.axis = 'pair' in p ? 'surface' : p.axis
      if ('pair' in p) s.pair = p.pair
      Object.assign(s, defaultBaseline(samples, refAxisOf(s.axis, s.pair), numeric))
    })

  // a warning when the baseline isn't at the lowest level (e.g. the top dose: an inverse fit)
  const notLowest = (Object.keys(m.pin) as ConditionKey[]).some(
    (c) => m.pin[c]![0] !== valuesOf(m.rows, c, numeric)[0]
  )
  const fitLine =
    m.picked && preview ? (
      <div style={{ gridColumn: '1 / -1', paddingTop: 6 }}>
        <StatusNote kind={notLowest ? 'warn' : 'info'}>
          <b>Fit:</b> {baselineLine(m, baseRows, preview.matched)}
        </StatusNote>
      </div>
    ) : null
  const pooledOrNone = !m.picked
  // The preview table, alike in every mode: a row per curve (or surface) — its conditions, the
  // levels it spans, and where it starts.
  const curveTable = useMemo(
    () => curveTableOf(preview, input, m, used, numeric),
    [preview, input, m, used, numeric]
  )
  // a surface spans every time: one per combination of the other conditions (compound, cell, …)
  // its points cover; a curve per preview group otherwise (each time its own curve on a dose axis)
  const nCurves = m.surface
    ? new Set([...used].map((r) => m.ctxConds.map((c) => cv(r, c) ?? '').join('\u0001'))).size
    : (preview?.groups ?? 0)
  // testing changes: the axis the curves run along — the user's pick (none until then)
  const pairAxes = m.axisConds as [ConditionKey, ConditionKey]
  const response =
    m.surface && state.responseAxis && pairAxes.includes(state.responseAxis)
      ? state.responseAxis
      : null
  const across = response ? pairAxes.find((a) => a !== response)! : null
  // what runs, in one line: each axis's detector shape over its own x
  const { formula, detects } = curveFormulaOf(m, state, custom, numeric)
  return (
    <SelectorShell
      title="Configure curve fit"
      canApply={canApply}
      onApply={apply}
      onClose={onClose}
    >
      <ModelSection
        m={m}
        state={state}
        edit={edit}
        custom={custom}
        onCustom={setCustom}
        method={method}
        shape={shape}
        active={active}
        pairOk={pairOk}
        onAxis={pickAxis}
        pairAxes={pairAxes}
        response={response}
        describeAll={describeAll}
        onDescribeAll={setDescribeAll}
        interpolation={interpolation}
        onInterpolation={setInterpolation}
        jointBad={jointBad}
      />

      {/* Filter (a quarter) beside Baseline (three quarters) */}
      <div style={styles.split}>
        <FilterSection m={m} samples={samples} numeric={numeric} state={state} edit={edit} />
        <BaselineSection m={m} used={used} numeric={numeric} edit={edit} />
      </div>

      {m.ctxConds.length > 0 && (
        <Section
          title="Context"
          hint="The other conditions: one curve per combination of their values, each matched to the baseline where it has that value. Click a value to leave its curves out."
        >
          <ContextRows m={m} used={used} numeric={numeric} dropped={state.drop} edit={edit} />
          {fitLine}
        </Section>
      )}
      {m.ctxConds.length === 0 && fitLine && <div style={styles.fitAlone}>{fitLine}</div>}

      <Section
        title={`Preview (${nCurves} ${m.surface ? 'surface' : 'curve'}${nCurves === 1 ? '' : 's'})`}
        hint="What will run."
        grid={false}
        shade
      >
        {!pooledOrNone && (
          <div style={styles.formula}>
            {/* one scale throughout: log₂ ratio to the baseline (4PL fits it as the ratio, CurveCurator's way) */}
            <Formula
              text={formula}
              vars={(m.surface ? m.axisConds : [m.refAx]).map(condLabel)}
              fns={m.surface && detects.includes('4pl') ? SURFACE_FNS : undefined}
            />
            <div style={styles.formulaNote}>
              {!detects.includes('4pl')
                ? 'vs flat, moderated F'
                : m.surface
                  ? 'vs flat, adjusted F'
                  : 'vs flat, recalibrated F (CurveCurator)'}
              {m.surface
                ? state.intent === 'changes'
                  ? response
                    ? `; ${condLabel(response)} curves compared across ${condLabel(across!)}, described by how they differ`
                    : '; pick the axis the curves run along'
                  : '; described by one joint model'
                : ''}
            </div>
          </div>
        )}
        {curveTable && curveTable.rows.length > 0 && (
          <PreviewTable columns={curveTable.columns} rows={curveTable.rows} />
        )}
        {preview?.notes.map((t) => (
          <StatusNote key={t} kind="info">
            {t}
          </StatusNote>
        ))}
        {warnings.map((w) => (
          <StatusNote key={w} kind="warn">
            {w}
          </StatusNote>
        ))}
      </Section>
    </SelectorShell>
  )
}
