/**
 * A curve fit's own settings in the comparison window, above its condition rows: the model, the
 * axis (a numeric condition, or the dose × time surface) and, for a surface, how it's described.
 */
import type { ReactNode } from 'react'

import type { ConditionKey, DataShape } from '../../../engine'
import {
  CURVE_MODEL_OPTIONS,
  SURFACE_FIT_OPTIONS,
  surfaceFitShown,
  curveAxisOptions,
  type CurveModel,
  type SurfaceFit
} from '../../../graph/models/curveSettings'
import { ToggleSwitch } from '../../../ui/controls/ToggleSwitch'
import { SURFACE } from './model'
import { styles } from './styles'

export function CurveSettingsRows({
  detection,
  onDetection,
  axisSel,
  onAxis,
  shape,
  numericConds,
  surfaceOk,
  surface,
  surfaceFit,
  onSurfaceFit
}: {
  detection: CurveModel
  onDetection: (d: CurveModel) => void
  /** the axis switch's value: a condition key, or SURFACE */
  axisSel: string
  onAxis: (a: string) => void
  shape?: DataShape
  /** the numeric conditions the wired data carry */
  numericConds: ConditionKey[]
  /** the data have both dose and time (a surface is possible) */
  surfaceOk: boolean
  surface: boolean
  surfaceFit: SurfaceFit
  onSurfaceFit: (v: SurfaceFit) => void
}): ReactNode {
  const head = (name: string): ReactNode => (
    <div style={styles.condHead}>
      <span style={{ ...styles.condName, ...styles.condNameOn }}>{name}</span>
    </div>
  )
  return (
    <>
      <div style={{ ...styles.condRow, borderTop: 'none' }}>
        {head('model')}
        <ToggleSwitch
          label="Model"
          value={detection}
          options={CURVE_MODEL_OPTIONS}
          onChange={onDetection}
        />
      </div>
      <div style={styles.condRow}>
        {head('axis')}
        <ToggleSwitch
          label="Axis"
          value={axisSel === SURFACE ? 'surface' : axisSel}
          // (this window runs dose × time surfaces only; any pair is the Curve fit window's)
          options={curveAxisOptions(shape, detection)
            .filter((o) => !o.value.startsWith('surface:') || o.value === 'surface:dose|time')
            .map((o) => ({ ...o, value: o.value.startsWith('surface:') ? 'surface' : o.value }))
            .map((o) => {
              // Also greyed: an axis the wired data doesn't carry at all.
              const absent =
                o.value === 'surface' ? !surfaceOk : !numericConds.includes(o.value as ConditionKey)
              return {
                ...o,
                value: o.value as string,
                disabled: o.disabled || absent,
                title: absent && !o.disabled ? `No ${o.label} in the data` : o.title
              }
            })}
          onChange={(a) => onAxis(a === 'surface' ? SURFACE : a)}
        />
      </div>
      {surface && (
        <div style={styles.condRow}>
          {head('fit')}
          <ToggleSwitch
            label="Fit"
            value={surfaceFitShown(surfaceFit)}
            options={SURFACE_FIT_OPTIONS}
            onChange={(v) => v !== surfaceFitShown(surfaceFit) && onSurfaceFit(v)}
          />
        </div>
      )}
    </>
  )
}
