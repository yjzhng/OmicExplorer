/** Merge's settings: one Datasets section — compile or pool in its header; compiled, the condition
 *  that tells the inputs apart and each input's value of it; and a note on what the pooling gave. */
import { type ReactNode, useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import type { StandardizeResult } from '../../engine'
import { useGraph } from '../../graph/store'
import type { MergeConfig } from '../../graph/types'
import { StatusNote } from '../../ui/controls/StatusNote'
import { ToggleSwitch } from '../../ui/controls/ToggleSwitch'
import { EffectLabelInput, Field, Section } from '../kit/settings/controls'
import { type StepSettingsProps } from '../settings'
import { mergeConditionError, mergeInputs, mergeModeOf } from './inputs'
import { DEFAULT_MERGE_CONDITION } from './spec'

/** How far an input's row sits in from the name's. */
const INDENT = 14

/** What the merge gives, as a line: how many inputs and how they're joined (the mode), and — run —
 *  their features per input, in all, and shared by all. Datasets are matched by uniqID, so two that
 *  share few ids merge into a mostly sparse table, and nothing else in the pipeline would tell you. */
function useInputsNote(id: string, mode: 'compile' | 'pool', name: string): string {
  // shallow-select the result refs (stable), then memo the derived numbers
  const stds = useGraph(
    useShallow((s) =>
      s.edges
        .filter((e) => e.target === id)
        .map((e) => s.results[e.source])
        .filter((r) => r?.kind === 'standardize')
        .map((r) => (r as { std: StandardizeResult }).std)
    )
  )
  const inputCount = useGraph((s) => s.edges.filter((e) => e.target === id).length)
  const stats = useMemo(() => {
    if (stds.length < 2) return null
    const idSets = stds.map((d) => new Set(d.rows.map((r) => r.uniqID)))
    const union = new Set<string>()
    for (const set of idSets) for (const u of set) union.add(u)
    const shared = [...union].filter((u) => idSets.every((set) => set.has(u))).length
    return { per: idSets.map((set) => set.size), union: union.size, shared }
  }, [stds])
  if (inputCount === 0) return 'Connect two or more Clean data tiles.'
  if (stds.length < inputCount) return `${stds.length} of ${inputCount} inputs have run.`
  const joined =
    mode === 'compile'
      ? `${inputCount === 1 ? '1 dataset' : `${inputCount} datasets`}, told apart by ${name}`
      : inputCount === 1
        ? '1 dataset — passes through unchanged'
        : `${inputCount} datasets pooled as replicates`
  return stats
    ? `${joined} · ${stats.per.map((n) => n.toLocaleString()).join(' / ')} features per input · ${stats.union.toLocaleString()} in all · ${stats.shared.toLocaleString()} shared by all`
    : `${joined}.`
}

/** Its settings panel (nodes/settings.ts). Compiled, the inputs are kept apart by a named
 *  condition, each input's value of it what tells its tile's name apart unless set here; pooled,
 *  their samples are replicates. */
export function Settings({ id, config: raw }: StepSettingsProps): ReactNode {
  const config = raw as MergeConfig
  const updateConfig = useGraph((s) => s.updateConfig)
  const nodes = useGraph((s) => s.nodes)
  const results = useGraph((s) => s.results)
  const upstream = useGraph(
    useShallow((s) => s.edges.filter((e) => e.target === id).map((e) => e.source))
  )
  const inputs = useMemo(
    () => mergeInputs(config, upstream, nodes, results),
    [config, upstream, nodes, results]
  )
  const mode = mergeModeOf(config)
  const name = config.condition ?? DEFAULT_MERGE_CONDITION
  const note = useInputsNote(id, mode, name)
  const error = mode === 'compile' ? mergeConditionError(name.trim(), inputs) : null
  const setValue = (input: string, v: string): void => {
    const rest = { ...config.values }
    delete rest[input]
    updateConfig(id, { values: v ? { ...rest, [input]: v } : rest })
  }
  return (
    <Section
      title="Datasets"
      info={
        <>
          <b>Compile</b>: tracks the source dataset by recording dataset name under a new condition.
          <br />
          <b>Pool</b>: merge the datasets together as replicates for every matched conditions.
        </>
      }
      action={
        <ToggleSwitch
          label="Merge mode"
          value={mode}
          options={[
            { value: 'compile' as const, label: 'compile' },
            { value: 'pool' as const, label: 'pool' }
          ]}
          onChange={(v) => updateConfig(id, { mode: v })}
        />
      }
    >
      {mode === 'compile' && (
        <>
          {/* a value left as its default shows grey (the placeholder); typing one sets it */}
          <Field label="condition name">
            <EffectLabelInput
              value={config.condition ?? ''}
              placeholder={DEFAULT_MERGE_CONDITION}
              title="The condition's name"
              onCommit={(v) => updateConfig(id, { condition: v || undefined })}
            />
          </Field>
          {/* each input's value, indented under the name (its controls still in the name's column) */}
          {inputs.map((x, i) => (
            <div key={x.id} style={{ paddingLeft: INDENT }} title={x.title}>
              <Field label={`dataset ${i + 1}`} labelWidth={90 - INDENT}>
                <EffectLabelInput
                  value={config.values?.[x.id] ?? ''}
                  placeholder={x.fallback}
                  title={`${x.title}: its value of ${name}`}
                  onCommit={(v) => setValue(x.id, v === x.fallback ? '' : v)}
                />
              </Field>
            </div>
          ))}
          {error && <StatusNote kind="error">{error}</StatusNote>}
        </>
      )}
      <StatusNote kind="info">{note}</StatusNote>
    </Section>
  )
}
