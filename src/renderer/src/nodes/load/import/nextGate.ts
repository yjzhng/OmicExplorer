/**
 * Whether the interactive import's Next button can go on, and why not: an ID and a Sample column
 * marked (Columns); on Conditions, the samplesheet confirmed with no blocking issue (as the run
 * would refuse it — samplesheetIssues) and every numeric condition in use given a unit.
 */
import { type InteractiveSampleCond, samplesheetIssues } from '../../../engine'
import { condOf, type Field } from './fields'
import type { CondCard } from './ConditionsStage'
import type { Stage } from './stages'

export function nextGateOf({
  stage,
  condCard,
  confirmedSheet,
  idCol,
  sampleCols,
  samples,
  fields,
  hidden,
  customConditions,
  numericConditions,
  units
}: {
  stage: Stage
  condCard: CondCard
  confirmedSheet: boolean
  idCol: string | null
  sampleCols: string[]
  samples: InteractiveSampleCond[]
  fields: Field[]
  /** the conditions switched off */
  hidden: Set<Field>
  customConditions: string[]
  numericConditions: string[]
  units: Record<string, string | undefined> | undefined
}): {
  canNext: boolean
  /** why Next is blocked ('' when it isn't) */
  nextBlock: string
  sheetIssues: ReturnType<typeof samplesheetIssues>
} {
  // The numeric conditions carrying values with no unit picked yet — the Conditions and Samplesheet
  // steps ask for one (a.u. counts) before going on, so every dose / time reaches the analyses with
  // its unit. (The chips on both steps pick it.)
  const unitsMissing = (['dose', 'time', ...numericConditions] as string[]).filter(
    (f) =>
      !hidden.has(f) &&
      !units?.[f === 'dose' || f === 'time' ? f : `@${f}`] &&
      samples.some((s) => {
        const v = condOf(s, f).trim()
        return s.include !== false && v !== '' && Number.isFinite(Number(v))
      })
  )
  // What blocks the samplesheet (as the run would refuse it — samplesheetIssues): a condition in
  // use left empty for an included sample, or a dose / time that isn't a number. A condition
  // switched off isn't written, so isn't checked.
  // (one pass over the samples — cheap, so not memoised)
  const sheetIssues = samplesheetIssues(
    samples
      .filter((s) => s.include !== false)
      .map((s) => ({
        sample: s.sample,
        ...Object.fromEntries(fields.filter((f) => !hidden.has(f)).map((f) => [f, condOf(s, f)]))
      })),
    customConditions.filter((n) => !hidden.has(n)),
    numericConditions.filter((n) => !hidden.has(n))
  )
  const canNext =
    stage === 1
      ? !!idCol && sampleCols.length > 0
      : stage === 3
        ? condCard === 0 ||
          (confirmedSheet && unitsMissing.length === 0 && sheetIssues.length === 0)
        : true
  // Why Next is blocked (shown next to the button), so it's clear what's still needed.
  const nextBlock =
    canNext || stage >= 5
      ? ''
      : stage === 1
        ? !idCol && sampleCols.length === 0
          ? 'Mark an ID column and at least one Sample column'
          : !idCol
            ? 'Mark an ID column'
            : 'Mark at least one Sample column'
        : stage === 3 && condCard === 1 && sheetIssues.length
          ? `Fix the samplesheet first (${sheetIssues.length} issue${sheetIssues.length === 1 ? '' : 's'})`
          : unitsMissing.length
            ? `Pick a unit for ${unitsMissing.join(' and ')}`
            : stage === 3
              ? 'Tick “Everything is correct” to continue'
              : ''
  return { canNext, nextBlock, sheetIssues }
}
