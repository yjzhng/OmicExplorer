/**
 * Clean data's settings panel: its sections in run order — Log-transform, Clean-up, Normalisation,
 * Batch correction, Imputation (each in settings/) — fed what they share: the conditions the data
 * carries, the genes the last run kept, and the proteins its input holds.
 */
import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { type ConditionKey, customCond, orderConds, type ProteinList } from '../../engine'
import { loadAbove } from '../../graph/registry'
import { useGraph } from '../../graph/store'
import type { LoadConfig } from '../../graph/config/load'
import type { StandardizeConfig } from '../../graph/config/standardize'
import { isStep } from '../../graph/types'
import { previewStdProteins, proteinListOf } from './proteinPreview'
import { CONDS } from '../kit/settings/hooks'
import type { StepSettingsProps } from '../settings'
import { DataScaleSection } from './settings/DataScaleSection'
import { CleanupSection } from './settings/CleanupSection'
import { NormalisationSection } from './settings/NormalisationSection'
import { BatchSection } from './settings/BatchSection'
import { ImputationSection } from './settings/ImputationSection'

export function StandardizePanel({ id, config }: { id: string; config: StandardizeConfig }) {
  // The proteins its input holds, for the reference-protein picker — read from the input itself
  // (the Load's import, or the Clean data feeding it), so one can be picked before this step has
  // ever run. Re-read when the input changes: the Load's files or Subsets, or the upstream result.
  const pickingProtein = !!config.normalizeEnabled && config.normalizeReference === 'protein'
  const inputKey = useGraph((s) => {
    const a = loadAbove(s, id)
    const l = a?.load.data.config as LoadConfig | undefined
    return l ? JSON.stringify([s.dataDir, l.data, l.samplesheet, l.db, a!.keep]) : ''
  })
  const upResult = useGraph((s) => {
    const up = s.edges.find((e) => e.target === id)?.source
    return up ? s.results[up] : undefined
  })
  const [inputProteins, setInputProteins] = useState<ProteinList | null>(null)
  useEffect(() => {
    if (!pickingProtein) return
    let live = true
    void previewStdProteins(useGraph.getState(), id).then((list) => {
      if (live) setInputProteins(list)
    })
    return () => {
      live = false
    }
  }, [id, pickingProtein, inputKey, upResult])
  const std = useGraph((s) => {
    const r = s.results[id]
    return r?.kind === 'standardize' ? r.std : null
  })
  // its own last result's, until the input has been read
  const ownProteins = useMemo(
    () => (pickingProtein && std ? proteinListOf(std.displayMap, std.annotationMap) : null),
    [pickingProtein, std]
  )
  // The conditions the imported data actually carries, for "Coverage per": read off the upstream
  // interactive import's sample conditions (any included sample with a value), so they're right
  // before this tile has ever run. Joined into a string so the selector returns a stable value.
  // null = nothing to read there (a manual import) — then this tile's last run says, else every
  // preset is offered.
  const importConds = useGraph((s) => {
    const upId = s.edges.find((e) => e.target === id)?.source
    const up = upId ? s.nodes.find((n) => n.id === upId) : undefined
    const ia = up && isStep(up) ? (up.data.config as LoadConfig).interactive : undefined
    if (!ia) return null
    const samples = Object.values(ia.conditions ?? {}).filter((c) => c.include !== false)
    const has = (v: string | undefined): boolean => !!v && v.trim() !== ''
    // A condition switched off in the import isn't written, whatever values it keeps.
    const hidden = new Set(ia.hiddenConditions ?? [])
    const keys: string[] = (['cell', 'cmpd', 'dose', 'time'] as const).filter(
      (f) => !hidden.has(f) && samples.some((c) => has(c[f]))
    )
    for (const name of ia.customConditions ?? [])
      if (!hidden.has(name) && samples.some((c) => has(c.extra?.[name])))
        keys.push(customCond(name))
    return keys.join('\u0001')
  })
  // Fed by Clean data (a second clean-up): the conditions of the table it's given, before this
  // step has run itself.
  const inputConds = useGraph((s) => {
    const upId = s.edges.find((e) => e.target === id)?.source
    const r = upId ? s.results[upId] : undefined
    return r?.kind === 'standardize' ? r.std.activeConditions.join('\u0001') : null
  })
  const conds = useMemo(() => {
    if (importConds != null)
      return orderConds(importConds ? (importConds.split('\u0001') as ConditionKey[]) : [])
    if (std) return orderConds(std.activeConditions)
    if (inputConds != null)
      return orderConds(inputConds ? (inputConds.split('\u0001') as ConditionKey[]) : [])
    return orderConds([...CONDS])
  }, [std, importConds, inputConds])
  const geneTotal = useMemo(() => (std ? new Set(std.rows.map((r) => r.uniqID)).size : 0), [std])
  return (
    <>
      <DataScaleSection id={id} config={config} std={std} />
      <CleanupSection id={id} config={config} conds={conds} std={std} geneTotal={geneTotal} />
      {/* Normalisation runs after clean-up and before imputation, whose draws follow each
                sample's own distribution — so they're drawn from the normalised one. */}
      <NormalisationSection
        id={id}
        config={config}
        std={std}
        geneTotal={geneTotal}
        proteins={inputProteins ?? ownProteins ?? undefined}
      />
      {/* Batch correction runs after normalisation and before imputation (see engine batch.ts). */}
      <BatchSection id={id} config={config} std={std} />
      {/* Imputation runs after clean-up, so it fills only the gaps in genes that were kept. */}
      <ImputationSection id={id} config={config} std={std} />
    </>
  )
}

/** Its settings panel (nodes/settings.ts). */
export function Settings({ id, config }: StepSettingsProps): ReactNode {
  return <StandardizePanel id={id} config={config as StandardizeConfig} />
}
