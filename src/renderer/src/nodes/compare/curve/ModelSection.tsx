/**
 * The Curve fit window's Model section: the method (a preset of the detector and descriptor models,
 * or custom), the axis (one numeric condition, or a surface over a pair), a surface's curve (one
 * joint surface, or curves along one axis compared across the other), each axis's models, which
 * genes get a description, and CurveCurator's interpolation.
 */
import type { ReactNode } from 'react'

import { type ConditionKey, condLabel, type DataShape, DESCRIBE_Q } from '../../../engine'
import { Field } from '../../../ui/controls/Field'
import { StatusNote } from '../../../ui/controls/StatusNote'
import { OnOffSwitch, ToggleSwitch } from '../../../ui/controls/ToggleSwitch'
import { Section } from '../../../graph/dialogs/condRows'
import { AxisModelRows } from '../../../graph/dialogs/AxisModelRows'
import { setFit } from '../../../graph/models/axisFits'
import type { CurveModelOut, CurveState } from '../../../graph/models/curveModel'
import {
  CURVE_METHOD_OPTIONS,
  INTENT_OPTIONS,
  curveAxisOptions,
  readAxisValue,
  surfaceValue
} from '../../../graph/models/curveSettings'
import { describesAll } from '../../../graph/config/compare'

/** The curve choice's joint curve (its other options are the axes' condition keys). */
const JOINT = '\u0000joint'

/** What each intent tests, for the curve choice's hovers. */
const INTENT_TITLE = Object.fromEntries(INTENT_OPTIONS.map((o) => [o.value, o.title])) as Record<
  (typeof INTENT_OPTIONS)[number]['value'],
  string
>

export function ModelSection({
  m,
  state,
  edit,
  custom,
  onCustom,
  method,
  shape,
  active,
  pairOk,
  onAxis,
  pairAxes,
  response,
  describeAll,
  onDescribeAll,
  interpolation,
  onInterpolation,
  jointBad
}: {
  m: CurveModelOut
  state: CurveState
  edit: (f: (s: CurveState) => void) => void
  /** the method is custom (the axes' models picked one by one) */
  custom: boolean
  onCustom: (on: boolean) => void
  method: 'custom' | 'hybrid' | '4pl'
  shape?: DataShape
  active: ConditionKey[]
  /** both conditions of a surface pair vary in the data */
  pairOk: (p: readonly ConditionKey[]) => boolean
  onAxis: (v: string) => void
  /** a surface's two axes */
  pairAxes: [ConditionKey, ConditionKey]
  /** testing changes: the axis the curves run along (null until picked) */
  response: ConditionKey | null
  describeAll: boolean | undefined
  onDescribeAll: (all: boolean) => void
  interpolation: boolean
  onInterpolation: (on: boolean) => void
  /** why a joint description can't run, if it can't */
  jointBad: string | null
}): ReactNode {
  return (
    <Section
      title="Model"
      hint="The method (a preset of the detector and descriptor models, or custom), what each curve runs over (dose × time, or one numeric condition), and what its baseline is to it."
    >
      <Field layout="grid" label="method">
        <ToggleSwitch
          size="sm"
          label="Method"
          value={method}
          options={CURVE_METHOD_OPTIONS}
          onChange={(v) => {
            onCustom(v === 'custom')
            if (v !== 'custom') edit((s) => void (s.detection = v === 'hybrid' ? 'spline' : '4pl'))
          }}
        />
      </Field>
      <Field layout="grid" label="axis">
        <ToggleSwitch
          size="sm"
          label="Axis"
          value={m.surface ? surfaceValue(m.axisConds as [ConditionKey, ConditionKey]) : m.refAx}
          // the surfaces first, as the tile panel orders them
          options={[...curveAxisOptions(shape, state.detection)]
            .sort(
              (a, b) =>
                Number(b.value.startsWith('surface:')) - Number(a.value.startsWith('surface:'))
            )
            .map((o) => {
              const p = readAxisValue(o.value)
              const absent = 'pair' in p ? !pairOk(p.pair) : !active.includes(p.axis)
              return {
                ...o,
                disabled: o.disabled || absent,
                title: absent && !o.disabled ? `No ${o.label} in the data` : o.title
              }
            })}
          onChange={onAxis}
        />
      </Field>
      {/* A surface's curve: one joint surface over both axes (capture shape), or curves along one
          axis at each level of the other, compared across them (test changes). */}
      {m.surface && (
        <Field layout="grid" label="curve">
          <ToggleSwitch
            size="sm"
            label="Curve"
            value={state.intent === 'shape' ? JOINT : (response ?? '')}
            options={[
              {
                value: JOINT,
                label: `joint ${pairAxes.map(condLabel).join(' × ')} surface`,
                title: INTENT_TITLE.shape
              },
              ...pairAxes.map((a) => ({
                value: a,
                label: `${condLabel(a)} curves at each ${condLabel(pairAxes.find((b) => b !== a)!)}`,
                title: INTENT_TITLE.changes
              }))
            ]}
            onChange={(v) =>
              edit((s) => {
                const axis = pairAxes.find((a) => a === v)
                if (axis) {
                  s.intent = 'changes'
                  s.responseAxis = axis
                } else if (v === JOINT) s.intent = 'shape'
              })
            }
          />
        </Field>
      )}
      {/* Each axis's models — detector, descriptor, what its baseline is to it and (a surface)
          its 4PL midpoint's drift: the method preset's, faded, until one is picked (then the
          method is custom). */}
      <Field layout="grid" top label="models">
        <AxisModelRows
          axes={m.axisConds}
          surface={m.surface}
          detection={state.detection}
          fits={custom ? state.fits : undefined}
          baselines={m.baselines}
          pins={m.pin}
          locked={!custom}
          joint={m.surface && state.intent === 'shape'}
          onFit={(i, field, value) => {
            onCustom(true)
            edit((s) => {
              // under a preset the axes' models were its own: they start from there
              s.fits = setFit(
                custom ? s.fits : undefined,
                m.axisConds,
                i,
                field,
                value,
                s.detection,
                m.baselines
              )
            })
          }}
        />
      </Field>
      {/* Which genes get a description (EC50, top): every one, or the responders only. */}
      <Field layout="grid" label="description for">
        <ToggleSwitch
          size="sm"
          label="Description for"
          value={
            describesAll({ describeAll, detection: state.detection }, m.surface)
              ? 'all'
              : 'responders'
          }
          options={[
            {
              value: 'all',
              label: 'every gene',
              title:
                'Every gene gets an EC50 (e.g. to contrast pEC50) — slower with a separate descriptor, and a flat curve’s EC50 means little'
            },
            {
              value: 'responders',
              label: 'responders only',
              title: `The genes within q ≤ ${DESCRIBE_Q}: their EC50s describe real curves; the rest are drawn flat`
            }
          ]}
          onChange={(v) => onDescribeAll(v === 'all')}
        />
      </Field>
      {/* CurveCurator's interpolation, for every model and axis. */}
      <Field layout="grid" label="interpolation">
        <span title="Adapted from CurveCurator: a data point midway between adjacent levels (a grid cell's centre on a surface), a straight line across the gap, to steer 4PL fits smooth. Tests and R² use the measured data only.">
          <OnOffSwitch on={interpolation} label="Interpolation" onChange={onInterpolation} />
        </span>
      </Field>
      {jointBad && (
        <div style={{ gridColumn: '1 / -1' }}>
          <StatusNote kind="warn">{jointBad}</StatusNote>
        </div>
      )}
    </Section>
  )
}
