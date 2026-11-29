/** Clean data's Batch correction section: the batches its samples were measured in, filled from a
 *  condition or the Merge inputs and then edited by hand, and what the last run corrected. */
import { useCallback, useMemo } from 'react'
import {
  type ConditionKey,
  condLabel,
  isCustomCond,
  sampleIndex,
  sampleLabel,
  sampleName,
  type StandardizeResult
} from '../../../engine'
import type { SampleConds } from '../../../engine/types'
import { wiredKindOf } from '../../../graph/registry'
import { useGraph } from '../../../graph/store'
import type { StandardizeConfig } from '../../../graph/config/standardize'
import { isStep } from '../../../graph/types'
import { StatusNote } from '../../../ui/controls/StatusNote'
import { OnOffSwitch } from '../../../ui/controls/ToggleSwitch'
import { ValueMultiSelect } from '../../../ui/controls/ValueMultiSelect'
import { EffectLabelInput, Field, Section, Select } from '../../kit/settings/controls'
import { styles } from '../../kit/settings/styles'
import { batchSourceConds } from '../model'

/** Clean data's batch correction: the batches its samples were measured in, filled in one go from
 *  a condition (a TMT plex column) or from the Merge inputs above — then any sample moved by hand.
 *  Each batch's shift is removed with every condition protected, and a Compare below blocks on
 *  the batches (engine batch.ts). Defined here, explicitly: nested batches (plexes within merged
 *  datasets) are corrected step by step — each dataset's plexes first, then the merged datasets. */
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
  // The samples to sort into batches: the table this step is given when it reads Clean data (a
  // Merge, a Subset of one) — else, off Load data, its own last run's.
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
  const labels = useMemo(() => [...new Set(samples.map((m) => sampleLabel(m)))], [samples])
  // A batch's samples are saved by their key (sampleLabel); shown by their name (" · ").
  const nameOfLabel = useMemo(() => {
    const names = new Map(samples.map((m) => [sampleLabel(m), sampleName(m)]))
    return (l: string): string => names.get(l) ?? l
  }, [samples])
  const sources = input?.sources
  // Fed straight by a Merge whose result doesn't say where its samples came from: it ran before
  // Merge recorded that — a re-run of it does.
  const fedByMerge = useGraph((s) => {
    const up = s.upstreamId(id)
    const n = up ? s.nodes.find((x) => x.id === up) : undefined
    return !!n && isStep(n) && n.data.kind === 'merge'
  })
  const mergeUnrecorded = fedByMerge && !sources
  const fromConds = useMemo(() => batchSourceConds(samples), [samples])
  // The batches a condition's values, or the Merge inputs, make: one per value, every sample placed.
  const groupsFrom = useCallback(
    (from: string): Array<{ name: string; samples: string[]; value: string }> => {
      const groups = new Map<string, string[]>()
      for (const m of samples) {
        const l = sampleLabel(m)
        const v =
          from === 'source'
            ? (sources?.[l] ?? '')
            : String(
                (isCustomCond(from as ConditionKey)
                  ? m.extra?.[from.slice(1)]
                  : m[from as 'cell']) ?? ''
              )
        if (!v) continue
        const g = groups.get(v) ?? []
        if (!g.includes(l)) g.push(l)
        groups.set(v, g)
      }
      return [...groups].map(([value, ls]) => ({ name: value, samples: ls, value }))
    },
    [samples, sources]
  )
  // Filled and not moved by hand since: the batches follow the data as it is now (and are worked
  // out the same way on each run — batchSpecOf's live), each value keeping the name given here.
  const liveFrom = config.batchEdited ? undefined : config.batchFrom
  const batches = useMemo(() => {
    if (!liveFrom) return config.batches ?? []
    const names = new Map((config.batches ?? []).map((b) => [b.value, b.name]))
    return groupsFrom(liveFrom).map((g) => ({ ...g, name: names.get(g.value) ?? g.name }))
  }, [liveFrom, config.batches, groupsFrom])
  const batchOf = useMemo(() => {
    const m = new Map<string, number>()
    batches.forEach((b, i) => b.samples.forEach((l) => m.set(l, i)))
    return m
  }, [batches])
  // `edited`: a sample moved, or a batch added or removed, by hand — the batches are these lists
  // from then on (a rename keeps them following the data).
  const set = (
    next: Array<{ name: string; samples: string[]; value?: string }>,
    edited = !!config.batchEdited
  ): void => update(id, { batches: next, batchFrom: config.batchFrom, batchEdited: edited })
  // Fill from a condition's values, or the Merge inputs: one batch per value, every sample placed.
  const fill = (from: string): void => {
    if (!from) return
    update(id, {
      batches: groupsFrom(from),
      batchFrom: from as StandardizeConfig['batchFrom'],
      batchEdited: false
    })
  }
  // Batch `to`'s samples set to `next` — a sample ticked here leaves any other batch (one each).
  const assign = (to: number, next: string[]): void => {
    const now = new Set(next)
    set(
      batches.map((b, i) =>
        i === to ? { ...b, samples: next } : { ...b, samples: b.samples.filter((l) => !now.has(l)) }
      ),
      true
    )
  }
  const used = batches.filter((b) => b.samples.length > 0).length
  const summary = std?.batchCorrection
  return (
    <Section
      title="Batch correction"
      info={
        <>
          Remove differences between the batches samples were measured in (merged datasets, TMT
          plexes) while keeping every condition&apos;s effect. Fill the batches from a condition or
          the Merge inputs, then move any sample by hand. A Compare below also tests within batches.
          <br />
          <br />
          Batches have to share a condition (a common control) to be told apart from it. For plexes
          within merged datasets, correct each dataset&apos;s plexes first, then the merged datasets
          in a Clean data after the Merge.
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
              ? 'Run the step this one reads from to list its samples.'
              : 'Run this step once to list its samples.'}
          </div>
        ) : (
          <>
            <Field label="Fill from">
              <Select
                value=""
                placeholder={
                  config.batchFrom === 'source'
                    ? 'Merge inputs'
                    : config.batchFrom
                      ? condLabel(config.batchFrom)
                      : 'Choose…'
                }
                onChange={fill}
                options={[
                  ...(sources ? [{ value: 'source', label: 'Merge inputs' }] : []),
                  ...fromConds.map((c) => ({ value: c, label: condLabel(c) }))
                ]}
              />
            </Field>
            {mergeUnrecorded && (
              <div style={styles.hint}>
                Re-run the Merge above to fill the batches from its inputs.
              </div>
            )}
            {config.batchFrom && config.batchFrom !== 'source' && (
              <div style={styles.hint}>
                {condLabel(config.batchFrom)} is the batch now, not a condition downstream.
              </div>
            )}
            {/* Each batch: its name, then its samples (one batch each — ticking a sample here
                            moves it from the batch it's in, which the list notes). */}
            <Field label="Batches">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, width: '100%' }}>
                {batches.map((b, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <EffectLabelInput
                      value={b.name}
                      title="This batch's name"
                      style={{ flex: '0 0 96px', width: 96 }}
                      onCommit={(v) =>
                        v && set(batches.map((x, k) => (k === i ? { ...x, name: v } : x)))
                      }
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <ValueMultiSelect
                        members
                        values={labels}
                        selected={b.samples}
                        labelOf={nameOfLabel}
                        noun="sample"
                        noteOf={(l) => {
                          const k = batchOf.get(l)
                          return k != null && k !== i ? `in ${batches[k].name}` : undefined
                        }}
                        onChange={(next) => assign(i, next)}
                      />
                    </div>
                    <button
                      type="button"
                      style={styles.iconBtnSm}
                      title="Remove this batch (its samples go uncorrected)"
                      onClick={() =>
                        set(
                          batches.filter((_, k) => k !== i),
                          true
                        )
                      }
                    >
                      ×
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  style={{ ...styles.resetBtn, alignSelf: 'flex-start', padding: 0 }}
                  onClick={() =>
                    set([...batches, { name: `Batch ${batches.length + 1}`, samples: [] }], true)
                  }
                >
                  + batch
                </button>
              </div>
            </Field>
            {used < 2 ? (
              <StatusNote kind="info">Put samples in at least two batches to correct.</StatusNote>
            ) : (
              summary && (
                <StatusNote
                  kind={summary.skipped ? 'warn' : 'ok'}
                  style={summary.skipped ? undefined : styles.doneNote}
                >
                  {`Corrected ${summary.genes.toLocaleString()} genes across ${summary.batches} batches`}
                  {summary.skipped
                    ? ` · ${summary.skipped.toLocaleString()} left as they were (their measured samples don't share a condition across batches)`
                    : ''}
                </StatusNote>
              )
            )}
          </>
        ))}
    </Section>
  )
}
