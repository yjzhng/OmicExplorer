/** Clean data's Batch correction section: which conditions make up the batch, and what the last
 *  run corrected. */
import { useMemo } from 'react'
import {
  type ConditionKey,
  condLabel,
  condValue,
  sampleIndex,
  type StandardizeResult
} from '../../../engine'
import type { SampleConds } from '../../../engine/types'
import { wiredKindOf } from '../../../graph/registry'
import { useGraph } from '../../../graph/store'
import { batchByOf, type StandardizeConfig } from '../../../graph/config/standardize'
import { StatusNote } from '../../../ui/controls/StatusNote'
import { OnOffSwitch } from '../../../ui/controls/ToggleSwitch'
import { ValueMultiSelect } from '../../../ui/controls/ValueMultiSelect'
import { Field, Section } from '../../kit/settings/controls'
import { styles } from '../../kit/settings/styles'
import { batchSourceConds } from '../model'

/** Clean data's batch correction: one or more conditions are picked (a TMT plex, a Merge's
 *  dataset, cmpd × cell) — their combined values are the batches, worked out from the data on each
 *  run. Each batch's shift is removed with every other condition protected, and a Compare below blocks on the
 *  batches (engine batch.ts). Nested batches (plexes within merged datasets) are corrected step
 *  by step — each dataset's plexes first, then the merged datasets.
 *
 *  Batches set by hand, or from the Merge inputs (an older project's), still run as they were
 *  until conditions are picked. */
export function BatchSection({
  id,
  config,
  std
}: {
  id: string
  config: StandardizeConfig
  std: StandardizeResult | null
}) {
  const update = useGraph((s) => s.updateConfig)
  // The samples whose conditions are offered: the table this step is given when it reads Clean
  // data (a Merge, a Subset of one) — else, off Load data, its own last run's.
  const upStd = useGraph((s) => {
    const up = s.upstreamId(id)
    const r = up && wiredKindOf(s, up) === 'standardize' ? s.results[up] : undefined
    return r?.kind === 'standardize' ? r.std : null
  })
  const fedByClean = useGraph((s) => {
    const up = s.upstreamId(id)
    return !!up && wiredKindOf(s, up) === 'standardize'
  })
  const input = fedByClean ? upStd : std
  const samples = useMemo(
    () => (input ? (input.samples ?? sampleIndex(input).reps) : []),
    [input]
  ) as SampleConds[]
  // the conditions that can make up the batch: those with two or more values
  const conds = useMemo(() => batchSourceConds(samples), [samples])
  // the conditions picked (undefined: an older project's batch lists, still run as they were)
  const by = batchByOf(config)
  const legacy = !by
  // each condition's number of values, shown beside it in the picker
  const valueCount = useMemo(() => {
    const m = new Map<ConditionKey, number>()
    for (const c of conds)
      m.set(
        c,
        new Set(samples.map((x) => condValue(x as never, c)).filter((v) => v != null && v !== ''))
          .size
      )
    return m
  }, [conds, samples])
  // the conditions the correction keeps: those with values to tell apart, not picked
  const kept = useMemo(() => conds.filter((c) => !by?.includes(c)), [conds, by])
  // the batches they make: each combination of values and its sample count
  const batches = useMemo(() => {
    if (!by?.length) return []
    const n = new Map<string, number>()
    for (const m of samples) {
      const vs = by.map((c) => condValue(m as never, c)).filter((v) => v != null && v !== '')
      if (vs.length) {
        const k = vs.join(' · ')
        n.set(k, (n.get(k) ?? 0) + 1)
      }
    }
    return [...n]
  }, [by, samples])
  const summary = std?.batchCorrection
  return (
    <Section
      title="Batch correction"
      info={
        <>
          Remove the shift between batches (merged datasets, TMT plexes) while keeping every other
          condition&apos;s effect. A Compare below also tests within batches.
          <br />
          <br />
          Batches have to share a condition (a common control) to be told apart from it.
        </>
      }
      action={
        <OnOffSwitch
          on={!!config.batchEnabled}
          label="Batch correction"
          onChange={(on) => update(id, { batchEnabled: on })}
        />
      }
    >
      {config.batchEnabled &&
        (!input ? (
          <div style={styles.hint}>
            {fedByClean
              ? 'Run the step this one reads from to list its conditions.'
              : 'Run this step once to list its conditions.'}
          </div>
        ) : (
          <>
            <Field label="batch" info="The conditions whose values, combined, are the batches.">
              {/* members: exactly the ticked conditions — every one ticked is every one, not the
                  filter's "all" (which reads as none) */}
              <ValueMultiSelect
                members
                values={conds}
                selected={by ?? []}
                labelOf={(c) => condLabel(c as ConditionKey)}
                countOf={(c) => valueCount.get(c as ConditionKey)}
                noun="condition"
                onChange={(next) =>
                  update(id, {
                    batchBy: next as ConditionKey[],
                    batchFrom: undefined,
                    batches: undefined,
                    batchEdited: undefined
                  })
                }
              />
            </Field>
            {legacy && (
              <div style={styles.hint}>
                {config.batchFrom === 'source'
                  ? 'Batches from the Merge inputs (an older project) — pick conditions to replace them.'
                  : 'Batches set by hand (an older project) — pick conditions to replace them.'}
              </div>
            )}
            {batches.length > 0 && (
              <div style={styles.hint}>{batches.map(([v, k]) => `${v} (${k})`).join(' · ')}</div>
            )}
            {/* what the correction takes out and what it keeps — every condition picked leaves
                nothing kept: each gene's groups all brought to one level */}
            {by?.length ? (
              kept.length ? (
                <StatusNote kind="info">
                  Removes the differences between {by.map(condLabel).join(' × ')}; keeps{' '}
                  {kept.map(condLabel).join(', ')}.
                </StatusNote>
              ) : (
                <StatusNote kind="warn">
                  Every condition is selected: the differences between all of them are removed,
                  leaving no condition&apos;s effect.
                </StatusNote>
              )
            ) : null}
            {!legacy && !conds.length && (
              <StatusNote kind="info">
                No condition has two or more values to make the batches.
              </StatusNote>
            )}
            {summary && (by?.length || legacy) && (
              <StatusNote
                kind={summary.skipped ? 'warn' : 'ok'}
                style={summary.skipped ? undefined : styles.doneNote}
              >
                {`Corrected ${summary.genes.toLocaleString()} genes across ${summary.batches} batches`}
                {summary.skipped
                  ? ` · ${summary.skipped.toLocaleString()} left as they were (their measured samples don't share a condition across batches)`
                  : ''}
              </StatusNote>
            )}
          </>
        ))}
    </Section>
  )
}
