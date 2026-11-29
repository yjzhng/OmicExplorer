/**
 * The comparison window's live preview, beneath the condition rows: the model being fitted (in
 * formula notation), the comparisons / curves / contrasts / interactions that will run, notes and
 * warnings — and, for a curve whose control is itself treated, the background-treatment switch.
 */
import type { ReactNode } from 'react'

import { type ConditionKey, condLabel, type previewFactorAnova } from '../../../engine'
import {
  SURFACE_FIT_OPTIONS,
  surfaceFitShown,
  type CurveModel,
  type SurfaceFit
} from '../../../graph/models/curveSettings'
import { OnOffSwitch } from '../../../ui/controls/ToggleSwitch'
import { Formula } from '../../../ui/controls/Formula'
import { DOSE_TIME_4PL } from '../../../ui/controls/formulaModel'
import { StatusNote } from '../../../ui/controls/StatusNote'
import { PreviewTable } from '../../../graph/dialogs/selectorParts'
import type { Preview } from './model'
import { styles } from './styles'

/** Two-way ANOVA: the interaction's formula, one row per context combination, and its warnings. */
export function TwoWayPreview({
  axis,
  twoWayView,
  warnings
}: {
  axis: ConditionKey[]
  twoWayView: ReturnType<typeof previewFactorAnova> | null
  /** the factor check's warnings */
  warnings: string[]
}): ReactNode {
  return (
    <div style={styles.preview}>
      <div style={styles.previewHead}>
        Interaction (2-way ANOVA)
        {twoWayView ? ` · ${twoWayView.groups} in total` : ''}
      </div>
      {/* The linear model whose interaction term is tested, in formula notation. */}
      {axis.length === 2 && (
        <div style={styles.previewItem}>
          <div>
            <Formula
              text={`log₂ abundance ~ μ + ${condLabel(axis[0])} + ${condLabel(axis[1])} + ${condLabel(axis[0])} × ${condLabel(axis[1])}`}
              vars={axis.map(condLabel)}
            />
          </div>
          <div style={styles.previewItemNote}>
            Welch t-test on the {condLabel(axis[0])} × {condLabel(axis[1])} interaction
            {twoWayView && twoWayView.context.length
              ? `, for each ${twoWayView.context.map(condLabel).join(' × ')}`
              : ''}
          </div>
        </div>
      )}
      {/* One X×Y interaction per combination of the non-factor (context) conditions. */}
      {twoWayView && twoWayView.rows.length > 0 && (
        <PreviewTable columns={twoWayView.columns} rows={twoWayView.rows} />
      )}
      {[...warnings, ...(twoWayView?.warnings ?? [])].map((w) => (
        <StatusNote key={w} kind="warn">
          {w}
        </StatusNote>
      ))}
    </div>
  )
}

/** A t-test, curve fit or contrast: its model, the comparisons that will run, notes, warnings. */
export function ComparisonPreview({
  preview,
  axis,
  contrast,
  curve,
  curveAxis,
  detection,
  surface,
  surfaceFit,
  controlTreated,
  background,
  onBackground
}: {
  preview: Preview
  axis: ConditionKey[]
  contrast: boolean
  curve: boolean
  curveAxis: ConditionKey | undefined
  detection: CurveModel
  surface: boolean
  surfaceFit: SurfaceFit
  controlTreated: boolean
  background: boolean
  onBackground: (on: boolean) => void
}): ReactNode {
  return (
    <div style={styles.preview}>
      <div style={styles.previewHead}>
        {surface
          ? 'Surfaces'
          : `${contrast ? 'Contrast' : curve ? 'Curves' : 'Comparisons'} (${preview.groups} in total)`}
      </div>
      {curve && axis.length === 1 && curveAxis && detection === '4pl' && !surface && (
        <div style={styles.previewItem}>
          <div>
            <Formula
              text={`ratio to control ~ log-logistic(log₁₀ ${condLabel(curveAxis)})`}
              vars={[condLabel(curveAxis)]}
            />
          </div>
          <div style={styles.previewItemNote}>
            4-parameter curve vs a flat line, recalibrated F-test (CurveCurator), per gene
            {preview.matched.length
              ? `, for each ${preview.matched.map(condLabel).join(' × ')}`
              : ''}
          </div>
        </div>
      )}
      {curve && axis.length === 1 && curveAxis && (detection === 'spline' || surface) && (
        <div style={styles.previewItem}>
          <div>
            <Formula
              text={
                !surface
                  ? `log₂ effect vs control ~ spline(${condLabel(curveAxis)})`
                  : detection === 'spline'
                    ? 'log₂ effect vs control ~ spline surface(log₁₀ dose, log time)'
                    : 'log₂ effect vs control ~ 4PL(log₁₀ dose), top and midpoint over log time'
              }
              vars={surface ? ['dose', 'time'] : [condLabel(curveAxis)]}
              fns={surface ? DOSE_TIME_4PL : undefined}
            />
          </div>
          <div style={styles.previewItemNote}>
            {!surface
              ? 'smooth curve vs a flat line, moderated F (Hybrid model), per gene'
              : detection === 'spline'
                ? 'one dose × time surface per gene × compound vs a flat surface, moderated F (Hybrid model)'
                : 'one 4PL surface per gene × compound vs a flat surface, adjusted F (simulated null)'}
            {!surface && preview.matched.length
              ? `, for each ${preview.matched.map(condLabel).join(' × ')}`
              : ''}
          </div>
          {/* How each surface is then described — the fit picked above. */}
          {surface &&
            (() => {
              const fit = SURFACE_FIT_OPTIONS.find((o) => o.value === surfaceFitShown(surfaceFit))
              return fit ? (
                <div style={styles.previewItemNote}>
                  described by {fit.label}: {fit.title.charAt(0).toLowerCase()}
                  {fit.title.slice(1)}
                </div>
              ) : null
            })()}
        </div>
      )}
      {!contrast && !curve && axis.length === 1 && (
        <div style={styles.previewItem}>
          <div>
            <Formula
              text={`log₂ abundance ~ μ + ${condLabel(axis[0])}`}
              vars={[condLabel(axis[0])]}
            />
          </div>
          <div style={styles.previewItemNote}>
            Welch t-test
            {preview.matched.length
              ? `, for each ${preview.matched.map(condLabel).join(' × ')}`
              : ''}
          </div>
        </div>
      )}
      {/* One row per context combination actually compared. */}
      {preview.rows.length > 0 && !surface && (
        <PreviewTable columns={preview.columns} rows={preview.rows} />
      )}
      {'notes' in preview &&
        preview.notes.map((n) => (
          <div key={n} style={styles.note}>
            {n}
          </div>
        ))}
      {preview.warnings.map((w) => (
        <StatusNote key={w} kind="warn">
          {w}
        </StatusNote>
      ))}
      {controlTreated && (
        <div style={styles.backgroundRow}>
          <OnOffSwitch
            on={background}
            onChange={onBackground}
            label="Control is a background treatment"
            title="On: the treatments are titrated on top of the control (e.g. drug A added to drug B), so the control alone is the curve's starting point"
          />
          <span>Control is a background treatment — the treatments are added on top of it</span>
        </div>
      )}
      {controlTreated && !background && (
        <StatusNote kind="warn">
          The control is a treated sample, not the vehicle. A curve starts from its control, so this
          is only valid as a background treatment — confirm above, or pick the vehicle.
        </StatusNote>
      )}
    </div>
  )
}
