/** Clean data's Imputation section: missing values filled from each sample's own distribution,
 *  shifted down and narrowed (Perseus) — enabled once clean-up is on — and what the last run filled. */
import type { ReactNode } from 'react'

import { IMPUTE_DEFAULTS, type StandardizeResult } from '../../../engine'
import { useGraph } from '../../../graph/store'
import { cleanupOn, imputeOn, type StandardizeConfig } from '../../../graph/config/standardize'
import { StatusNote } from '../../../ui/controls/StatusNote'
import { OnOffSwitch } from '../../../ui/controls/ToggleSwitch'
import { Field, NumberInput, Section } from '../../kit/settings/controls'
import { styles } from '../../kit/settings/styles'

export function ImputationSection({
  id,
  config,
  std
}: {
  id: string
  config: StandardizeConfig
  std: StandardizeResult | null
}): ReactNode {
  const update = useGraph((s) => s.updateConfig)
  const r2 = (v: number): number => Math.round(v * 100) / 100
  return (
    <Section
      title="Imputation"
      info={
        <>
          Fill missing values assuming limits of detection for each sample (Perseus): each gap is
          drawn from a normal distribution with SD of {config.imputeWidth ?? IMPUTE_DEFAULTS.width}{' '}
          × sample SD, centred at {config.imputeShift ?? IMPUTE_DEFAULTS.shift} × sample SD below
          the sample mean. Needs clean-up, so a gene seen once isn&apos;t mostly imputed.
        </>
      }
      subtitle={
        cleanupOn(config) ? undefined : (
          <StatusNote kind="info" inline>
            enabled upon clean-up
          </StatusNote>
        )
      }
      action={
        <OnOffSwitch
          on={imputeOn(config)}
          label="Imputation"
          disabled={!cleanupOn(config)}
          onChange={(on) => update(id, { imputeEnabled: on })}
        />
      }
    >
      {imputeOn(config) && (
        <>
          {/* Perseus draws each gap from a normal distribution shifted below (and narrower than)
                      the sample's own log-intensity distribution — the "below detection" model. */}
          <Field label="downshift">
            <div style={styles.cutoffRow}>
              <div style={styles.cutoffBox}>
                <NumberInput
                  value={config.imputeShift ?? IMPUTE_DEFAULTS.shift}
                  step={0.1}
                  min={0}
                  onChange={(v) => update(id, { imputeShift: Math.max(0, r2(v)) })}
                />
              </div>
              <span style={styles.inlineTag}>× sample SD</span>
            </div>
          </Field>
          <Field label="width">
            <div style={styles.cutoffRow}>
              <div style={styles.cutoffBox}>
                <NumberInput
                  value={config.imputeWidth ?? IMPUTE_DEFAULTS.width}
                  step={0.05}
                  min={0.01}
                  onChange={(v) => update(id, { imputeWidth: Math.max(0.01, r2(v)) })}
                />
              </div>
              <span style={styles.inlineTag}>× sample SD</span>
            </div>
          </Field>
        </>
      )}
      {imputeOn(config) && std?.imputation && (
        <StatusNote kind="ok" style={styles.doneNote}>
          Imputed {std.imputation.imputed.toLocaleString()} of{' '}
          {std.imputation.total.toLocaleString()} values
        </StatusNote>
      )}
    </Section>
  )
}
