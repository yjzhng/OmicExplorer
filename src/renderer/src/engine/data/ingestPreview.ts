/**
 * What Clean data shows before it has run: a data file's scale (judged from the same values the
 * run judges from), the proteins an import holds (for the reference-protein picker), and the
 * scale of a Clean data result a following step reads.
 */
import type { StandardizeInput, StandardizeResult } from '../types'
import { proteinDescs } from './proteinDesc'
import { sampleIndex } from './sampleIndex'
import { detectScale, fromLinear, sampleValues, type ScaleEvidence, type ValueScale } from './scale'
import { arrivedValues, detectFormat, parseCsv } from './ingestCsv'
import { standardize } from './ingest'

/** The data scale of a data file, before any run: the scale its values look to be on, what that
 *  was judged from, and a sample of the values for a preview histogram. Reads the same values
 *  Clean data's run judges from (arrivedValues), so the two always agree. */
export interface ScalePreview {
  inputScale: ValueScale
  evidence: ScaleEvidence
  sample: number[]
}
export function previewScale(dataText: string, dataFilename: string): ScalePreview {
  const parsed = parseCsv(dataText)
  const values = arrivedValues(
    detectFormat(dataFilename, parsed.fields),
    parsed.fields,
    parsed.rows
  )
  const { scale, evidence } = detectScale(values)
  return { inputScale: scale, evidence, sample: sampleValues(values) }
}

/** The proteins an import holds, as Clean data reads them (its ID mapping and labels) — uniqID →
 *  name, and → description (proteinDescs) — before any clean-up, normalisation or imputation: what
 *  its reference-protein picker offers, and searches, before the step has run. */
export function previewProteins(input: StandardizeInput): ProteinList {
  const std = standardize({
    ...input,
    minSamplePct: undefined,
    minSamplePctBy: undefined,
    cleanupRule: undefined,
    normalize: undefined,
    batch: undefined,
    impute: undefined
  })
  return { names: std.displayMap, descs: proteinDescs(std.annotationMap) }
}

/** A set of proteins by uniqID: their names, and the descriptions they have. */
export interface ProteinList {
  names: Record<string, string>
  descs: Record<string, string>
}

/** The data scale of a Clean data result, as a Clean data step fed by it (through a Merge or a
 *  Subset) previews it: its values on the scale it presents them on (its rows are linear) — what
 *  it passes on, already log-transformed if it was — and that scale, the one the result carries,
 *  not one guessed again from values a clean-up may have changed. */
export function previewOfResult(std: StandardizeResult): ScalePreview {
  const inputScale = std.scale ?? std.inputScale ?? 'linear'
  const linear = sampleIndex(std).value
  const values: number[] = []
  for (const v of linear) {
    const x = Number.isNaN(v) ? null : fromLinear(v, inputScale)
    if (x != null) values.push(x)
  }
  const sample = sampleValues(values)
  return { inputScale, evidence: detectScale(sample).evidence, sample }
}
