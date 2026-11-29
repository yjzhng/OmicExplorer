/** Clean data's Clean-up section: drop low-coverage proteins — overall, or judged within the groups
 *  some conditions make — at a % or count threshold, the rule as chosen, and what the last run
 *  dropped. */
import type { ReactNode } from 'react'

import {
  type CleanupMode,
  type ConditionKey,
  condLabel,
  type StandardizeResult
} from '../../../engine'
import { useGraph } from '../../../graph/store'
import {
  cleanupModeOfConfig,
  cleanupOn,
  type StandardizeConfig
} from '../../../graph/config/standardize'
import { StatusNote } from '../../../ui/controls/StatusNote'
import { UI } from '../../../ui/app/theme'
import { OnOffSwitch, ToggleSwitch } from '../../../ui/controls/ToggleSwitch'
import { FitOneLine } from '../../../ui/controls/FitOneLine'
import { ValueMultiSelect } from '../../../ui/controls/ValueMultiSelect'
import { Field, NumberInput, Section, Select } from '../../kit/settings/controls'
import { styles } from '../../kit/settings/styles'

export function CleanupSection({
  id,
  config,
  conds,
  std,
  geneTotal
}: {
  id: string
  config: StandardizeConfig
  /** the conditions the data carries, to group by */
  conds: ConditionKey[]
  std: StandardizeResult | null
  /** the genes the last run kept */
  geneTotal: number
}): ReactNode {
  const update = useGraph((s) => s.updateConfig)
  // The clean-up rule as chosen, shown under its controls. Only the conditions on offer: one the
  // data doesn't carry groups nothing.
  const cleanupBy = (config.minSamplePctBy ?? []).filter((c) => conds.includes(c))
  // the picks kept in the conditions' own order, whatever order they were ticked in
  const setCleanupBy = (next: readonly string[]): void =>
    update(id, { minSamplePctBy: conds.filter((k) => next.includes(k)) })
  const cleanupMode = cleanupModeOfConfig(config)
  const grouped = cleanupMode !== 'overall'
  const byCount = config.minSampleUnit === 'count'
  const cleanupRule = (() => {
    const n = config.minSampleCount ?? 2
    const min = byCount
      ? `${n} sample${n === 1 ? '' : 's'}`
      : `${config.minSamplePct ?? 0}% of samples`
    if (!grouped) return `Removing proteins detected in fewer than ${min} overall.`
    if (cleanupBy.length === 0) return 'Pick the conditions that make the groups.'
    const group = `${cleanupBy.map(condLabel).join(' × ')} group`
    if (cleanupMode === 'withinGroup')
      return `Removing a protein's values in each ${group} where it's detected in fewer than ${min}.`
    if (cleanupMode === 'everyGroup')
      return `Keeping proteins detected in at least ${min} in every ${group}.`
    return `Keeping proteins detected in at least ${min} in at least one ${group}.`
  })()
  return (
    <Section
      title="Clean-up"
      info="Drop low coverage proteins."
      action={
        <OnOffSwitch
          on={cleanupOn(config)}
          label="Clean-up"
          onChange={(on) =>
            // First switch-on with no threshold yet → a sensible starting point.
            update(id, {
              cleanupEnabled: on,
              ...(on && !(config.minSamplePct > 0) ? { minSamplePct: 50 } : null)
            })
          }
        />
      }
    >
      {cleanupOn(config) && (
        <>
          {/* the removal mode first, then the groups it's judged in, then the bar */}
          <Field label="mode">
            <Select
              value={cleanupMode}
              onChange={(v) => update(id, { cleanupMode: v as CleanupMode })}
              options={[
                {
                  value: 'anyGroup',
                  label: 'keep proteins above threshold in at least one group'
                },
                { value: 'everyGroup', label: 'keep proteins above threshold in every group' },
                { value: 'overall', label: 'remove proteins below threshold overall' },
                {
                  value: 'withinGroup',
                  label: 'remove values of proteins below threshold within each condition group'
                }
              ]}
            />
          </Field>
          {grouped && (
            <>
              {/* a checkbox per condition while they fit on one line; past that, a
                  multi-select dropdown (as the cluster plot's colour conditions) */}
              <Field label="groups by">
                <FitOneLine
                  row={
                    <div style={{ display: 'flex', gap: 12 }}>
                      {conds.map((c) => (
                        <label
                          key={c}
                          style={{ ...styles.checkRow, marginBottom: 0, whiteSpace: 'nowrap' }}
                        >
                          <input
                            type="checkbox"
                            checked={cleanupBy.includes(c)}
                            onChange={(e) =>
                              setCleanupBy(
                                e.target.checked
                                  ? [...cleanupBy, c]
                                  : cleanupBy.filter((k) => k !== c)
                              )
                            }
                          />
                          {condLabel(c)}
                        </label>
                      ))}
                    </div>
                  }
                  fallback={
                    <ValueMultiSelect
                      members
                      values={conds}
                      selected={cleanupBy}
                      labelOf={(c) => condLabel(c as ConditionKey)}
                      noun="condition"
                      onChange={setCleanupBy}
                    />
                  }
                />
              </Field>
            </>
          )}
          <Field label="threshold">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              <div style={{ width: 60, flex: '0 0 auto' }}>
                {byCount ? (
                  <NumberInput
                    value={config.minSampleCount ?? 2}
                    step={1}
                    min={1}
                    onChange={(v) => update(id, { minSampleCount: Math.max(1, Math.round(v)) })}
                  />
                ) : (
                  <NumberInput
                    value={config.minSamplePct ?? 0}
                    step={5}
                    min={0}
                    max={100}
                    onChange={(v) =>
                      update(id, { minSamplePct: Math.min(100, Math.max(0, Math.round(v))) })
                    }
                  />
                )}
              </div>
              {/* the unit, then what it counts: "50 · % · of samples", "2 · # · samples" — within
                  group in the grouped modes. The switch never shrinks (its pills would stack);
                  the words wrap instead. */}
              <div style={{ flex: '0 0 auto' }}>
                <ToggleSwitch
                  label="Threshold unit"
                  value={byCount ? 'count' : 'pct'}
                  options={[
                    { value: 'pct', label: '%' },
                    { value: 'count', label: '#' }
                  ]}
                  onChange={(v) => update(id, { minSampleUnit: v })}
                />
              </div>
              <span style={{ color: UI.textMuted, fontSize: 12, minWidth: 0, lineHeight: 1.3 }}>
                {byCount ? 'samples' : 'of samples'}
                {grouped ? ' within group' : ''}
              </span>
            </div>
          </Field>
          <StatusNote kind="warn">{cleanupRule}</StatusNote>
        </>
      )}
      {cleanupOn(config) &&
        std &&
        ((std.cleanup?.droppedGenes ?? 0) > 0 || (std.cleanup?.removedValues ?? 0) > 0) && (
          <StatusNote kind="ok" style={styles.doneNote}>
            Dropped {std.cleanup.droppedGenes.toLocaleString()} of{' '}
            {(std.cleanup.droppedGenes + geneTotal).toLocaleString()} proteins
            {(std.cleanup.removedValues ?? 0) > 0 &&
              `; removed ${std.cleanup.removedValues!.toLocaleString()} values`}
          </StatusNote>
        )}
    </Section>
  )
}
