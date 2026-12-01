/**
 * Clean data run again on another Clean data step's table rather than an import: its clean-up,
 * normalisation, imputation and presented scale, with everything the import settled carried over.
 */
import { applyCleanup, cleanupRuleFromInput } from './cleanup'
import type { StandardizeInput, StandardizeResult } from '../types'
import { condValue } from '../compare/compare'
import { imputeMissing, sampleKey } from './impute'
import { normalizeSamples } from './normalize'
import { correctBatches, resolveBatches } from './batch'
import { outputScale } from './scale'
import { cleanupSummary, keptSamples, refuseMissingReference } from './ingest'

/** What a Clean data step reading another one's table needs: that table, and its own clean-up,
 *  normalisation, imputation and presented scale. */
export type RecleanInput = Pick<
  StandardizeInput,
  | 'minSamplePct'
  | 'minSamplePctBy'
  | 'cleanupRule'
  | 'normalize'
  | 'batch'
  | 'impute'
  | 'logTransform'
  | 'logDisplay'
> & { std: StandardizeResult }

/**
 * Clean data again, on a Clean data table rather than an import: its clean-up (the coverage
 * filter), normalisation and imputation run on the rows as they arrive — values linear, as every
 * Clean data result keeps them — and everything the import settled (conditions, samples, names,
 * annotations, the scale the data arrived on) carries over. Values the first step imputed count
 * as measured here: they're values now.
 */
export function recleanStandardized(input: RecleanInput): StandardizeResult {
  const prev = input.std
  const fed = prev.scale ?? prev.inputScale ?? 'linear'
  let rows = prev.rows
  // Per-gene presence, and each sample's clean-up group (the tuple of the rule's `by`
  // conditions; '' pooled), as standardize builds them from the import.
  const rule = cleanupRuleFromInput(input)
  const groupBy = (rule?.check === 'group' ? rule.by : []).filter((c) =>
    prev.activeConditions.includes(c)
  )
  const presence = new Map<string, Set<string>>()
  const sampleGroup = new Map<string, string>()
  for (const r of rows) {
    const sk = sampleKey(r)
    if (!sampleGroup.has(sk))
      sampleGroup.set(sk, groupBy.map((c) => String(condValue(r, c) ?? '')).join('¦'))
    if (r.value != null) {
      let s = presence.get(r.uniqID)
      if (!s) presence.set(r.uniqID, (s = new Set()))
      s.add(sk)
    }
  }
  const sampleCount = sampleGroup.size
  const kept = applyCleanup(
    rows,
    presence,
    sampleGroup,
    (r) => groupBy.map((c) => String(condValue(r, c) ?? '')).join('¦'),
    rule && { ...rule, by: groupBy }
  )
  rows = kept.rows

  let normalization: StandardizeResult['normalization']
  if (input.normalize) {
    const res = normalizeSamples(rows, input.normalize)
    refuseMissingReference(res.summary)
    rows = res.rows
    normalization = res.summary
  }
  // ── batch correction: each batch's shift removed, every condition protected (batch.ts) ──
  // After normalisation (a sample's loading is its own, not its batch's) and before imputation,
  // which draws each gap from its sample's — corrected — distribution.
  let batchCorrection: StandardizeResult['batchCorrection']
  // (the Merge inputs live on the result fed in)
  const batch = input.batch && resolveBatches(input.batch, rows, prev.sources)
  if (batch) {
    const res = correctBatches(rows, batch, prev.activeConditions)
    rows = res.rows
    batchCorrection = res.summary
  }
  let imputation: StandardizeResult['imputation']
  if (input.impute) {
    const res = imputeMissing(rows, input.impute)
    rows = res.rows
    imputation = res.summary
  }

  // The genes left: their names and annotations (dropped ones go).
  const genes = new Set(rows.map((r) => r.uniqID))
  const only = <T>(m: Record<string, T>): Record<string, T> =>
    Object.fromEntries(Object.entries(m).filter(([k]) => genes.has(k)))
  // this step's own summaries, not the input's (its batches carry on, unless it defines its own)
  const {
    normalization: _n,
    imputation: _i,
    cleanup: _c,
    batchCorrection: _b,
    batchCondition: _bc, // (these two carried only with the batches they name, below)
    batchBy: _bb,
    ...carried
  } = prev
  void _n
  void _i
  void _c
  void _b
  void _bc
  void _bb
  return {
    ...carried,
    rows,
    displayMap: only(prev.displayMap),
    annotationMap: only(prev.annotationMap),
    cleanup: {
      ...cleanupSummary(rule, groupBy, kept),
      sampleCount
    },
    ...(normalization ? { normalization } : {}),
    // samples left out for want of reference proteins: out of the sample list too
    ...(normalization?.droppedSamples && prev.samples
      ? { samples: keptSamples(prev.samples, rows) }
      : {}),
    ...(batch
      ? {
          batches: batch.of,
          batchCorrection,
          ...(batch.condition ? { batchCondition: batch.condition } : null),
          ...(batch.by?.length ? { batchBy: batch.by } : null),
          // (an older project's batch condition stops being one)
          ...(batch.condition
            ? {
                activeConditions: prev.activeConditions.filter((c) => c !== batch.condition),
                ...(prev.numericConditions
                  ? {
                      numericConditions: prev.numericConditions.filter((c) => c !== batch.condition)
                    }
                  : null)
              }
            : null)
        }
      : // the batches above carry on, and what they're of with them
        {
          ...(prev.batchCondition ? { batchCondition: prev.batchCondition } : null),
          ...(prev.batchBy ? { batchBy: prev.batchBy } : null)
        }),
    ...(imputation ? { imputation } : {}),
    // It arrives on the scale the step above presents it on: logged there, it's logged here
    // without being asked again ('none' keeps it so); a log choice here re-presents it.
    inputScale: fed,
    scale: outputScale(input.logTransform, fed),
    ...(input.logDisplay ? { logDisplay: input.logDisplay } : {})
  }
}
