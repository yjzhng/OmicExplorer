/** Clean data's Normalisation section: what the samples are aligned on (common genes, all genes,
 *  or reference proteins — picked from the step's input) and how, and what the last run did. */
import { type ReactNode, useMemo } from 'react'
import {
  NORMALIZE_REFERENCE_LABEL,
  type NormalizeReference,
  type ProteinList,
  type RefCombine,
  type RefMissing,
  type StandardizeResult
} from '../../../engine'
import { useGraph } from '../../../graph/store'
import { refProteinsOf, type StandardizeConfig } from '../../../graph/config/standardize'
import { StatusNote } from '../../../ui/controls/StatusNote'
import { OnOffSwitch } from '../../../ui/controls/ToggleSwitch'
import { UI } from '../../../ui/app/theme'
import { ValueMultiSelect } from '../../../ui/controls/ValueMultiSelect'
import { Field, Section, Select } from '../../kit/settings/controls'
import { styles } from '../../kit/settings/styles'

/** The reference proteins: picked from the step's input (previewStdProteins) — none to list until
 *  there's an input to read — with, for several, how they combine, and what a sample missing some
 *  does. Picks no longer in the input are flagged (and listed as such in the menu). */
function RefProteinFields({
  config,
  proteins,
  update
}: {
  config: StandardizeConfig
  /** the step's input's proteins: names and descriptions */
  proteins: ProteinList | undefined
  update: (patch: Partial<StandardizeConfig>) => void
}): ReactNode {
  const refs = refProteinsOf(config)
  const names = proteins?.names
  // every protein, by name
  const ids = useMemo(
    () =>
      names
        ? Object.keys(names).sort((a, b) =>
            (names[a] ?? a).localeCompare(names[b] ?? b, undefined, { numeric: true })
          )
        : [],
    [names]
  )
  const absent = names ? refs.filter((u) => !(u in names)) : []
  const many = refs.length > 1
  // using the measured ones means nothing with one reference: it's measured, or the sample drops
  const missing = config.normalizeMissing ?? 'stop'
  const shownMissing = !many && missing === 'available' ? 'drop' : missing
  return (
    <>
      <Field label="Proteins">
        <ValueMultiSelect
          members
          values={ids}
          selected={refs}
          labelOf={(u) => names?.[u] ?? u}
          // listed and searched by description too, as the gene search does
          descOf={(u) => proteins?.descs[u]}
          noun="protein"
          disabled={!names}
          onChange={(next) => update({ normalizeProteins: [...next], normalizeProtein: undefined })}
        />
        {!names && (
          <div style={{ color: UI.textMuted, fontSize: 11, marginTop: 3 }}>
            Set its input first: the Load&apos;s files, or run the Clean data it reads
          </div>
        )}
        {absent.length > 0 && (
          <div style={{ color: UI.err, fontSize: 11, marginTop: 3 }}>
            not in the data: {absent.join(', ')}
          </div>
        )}
      </Field>
      {many && (
        <Field label="Combine">
          <Select
            value={config.normalizeCombine ?? 'median'}
            onChange={(v) => update({ normalizeCombine: v as RefCombine })}
            options={[
              { value: 'median', label: 'median' },
              { value: 'mean', label: 'geometric mean' }
            ]}
          />
        </Field>
      )}
      <Field label="If missing">
        <Select
          value={shownMissing}
          onChange={(v) => update({ normalizeMissing: v as RefMissing })}
          options={[
            { value: 'stop', label: 'stop: pick another reference' },
            { value: 'drop', label: 'drop the sample' },
            ...(many ? [{ value: 'available', label: 'use the references measured' }] : [])
          ]}
        />
      </Field>
    </>
  )
}

/** Normalisation: on or off, what the samples are aligned on and how (or the reference proteins),
 *  and what the last run did. */
export function NormalisationSection({
  id,
  config,
  std,
  geneTotal,
  proteins
}: {
  id: string
  config: StandardizeConfig
  std: StandardizeResult | null
  /** the genes the last run kept */
  geneTotal: number
  /** the step's input's proteins, for the reference-protein picker */
  proteins: ProteinList | undefined
}): ReactNode {
  const update = useGraph((s) => s.updateConfig)
  return (
    <Section
      title="Normalisation"
      info={
        <>
          Align samples to remove loading and batch differences. Skip for data already normalised.
          <br />
          <b>Common genes</b>: measured in every sample.
          <br />
          <b>All genes</b>: every value each sample measured.
          <br />
          <b>Reference protein</b>: every value divided by one protein (e.g. a housekeeping protein
          or a spike-in) in its own sample, so that protein reads 1 everywhere and each value is its
          fraction, shown unlogged. It must be measured in every sample.
          <br />
          <b>Median</b>: shift each sample to the same median.
          <br />
          <b>Distribution</b>: median plus spread (Perseus width adjustment); also changes fold
          changes.
        </>
      }
      action={
        <OnOffSwitch
          on={!!config.normalizeEnabled}
          label="Normalisation"
          onChange={(on) => update(id, { normalizeEnabled: on })}
        />
      }
    >
      {config.normalizeEnabled && (
        <>
          <Field label="Applied to">
            <Select
              value={config.normalizeReference ?? 'shared'}
              onChange={(v) => update(id, { normalizeReference: v as NormalizeReference })}
              options={(['shared', 'all', 'protein'] as const).map((v) => ({
                value: v,
                label: NORMALIZE_REFERENCE_LABEL[v]
              }))}
            />
          </Field>
          {config.normalizeReference === 'protein' ? (
            <RefProteinFields
              config={config}
              proteins={proteins}
              update={(patch) => update(id, patch)}
            />
          ) : (
            // (one protein has no spread to equalise: median only)
            <Field label="Method">
              <Select
                value={config.normalizeSpread ? 'distribution' : 'median'}
                onChange={(v) => update(id, { normalizeSpread: v === 'distribution' })}
                options={[
                  { value: 'median', label: 'Median' },
                  { value: 'distribution', label: 'Distribution' }
                ]}
              />
            </Field>
          )}
        </>
      )}
      {config.normalizeEnabled &&
        std?.normalization &&
        (() => {
          const nz = std.normalization
          if (nz.used === 'protein') {
            const refs = (nz.proteins ?? (nz.protein ? [nz.protein] : [])).map(
              (u) => std.displayMap[u] ?? u
            )
            if (!refs.length || nz.samples === 0) return null // (the run stops: its error says why)
            const n = nz.samples
            const by =
              refs.length === 1
                ? refs[0]
                : `the ${nz.combine === 'mean' ? 'geometric mean' : 'median'} of ${refs.join(', ')}`
            const dropped = nz.droppedSamples ?? 0
            return (
              <StatusNote
                kind={dropped ? 'warn' : 'ok'}
                style={dropped ? undefined : styles.doneNote}
              >
                {`Divided ${n.toLocaleString()} sample${n === 1 ? '' : 's'} by ${by}: values are fractions of ${refs.length === 1 ? 'it' : 'them'}`}
                {nz.partialSamples
                  ? `; ${nz.partialSamples.toLocaleString()} by only the references they measured`
                  : ''}
                {dropped
                  ? `. Dropped ${dropped.toLocaleString()} sample${dropped === 1 ? '' : 's'} missing references (${(nz.droppedLabels ?? []).join(', ')}${dropped > (nz.droppedLabels?.length ?? 0) ? ', …' : ''})`
                  : ''}
              </StatusNote>
            )
          }
          const asked = nz.used === nz.reference
          const n = nz.samples
          // The genes the medians were taken on, of every gene kept: common ones, or all.
          const on = nz.used === 'shared' ? nz.sharedGenes : geneTotal
          const what = `sample ${nz.spread ? 'distribution' : 'median'}${n === 1 ? '' : 's'}`
          return (
            <StatusNote kind={asked ? 'ok' : 'warn'} style={asked ? styles.doneNote : undefined}>
              {asked
                ? `Normalised ${n.toLocaleString()} ${what} on ${on.toLocaleString()}/${geneTotal.toLocaleString()} genes`
                : `Too few common genes ${nz.sharedGenes.toLocaleString()}/${geneTotal.toLocaleString()}. Normalised ${n.toLocaleString()} ${what} on all ${geneTotal.toLocaleString()} genes`}
            </StatusNote>
          )
        })()}
    </Section>
  )
}
