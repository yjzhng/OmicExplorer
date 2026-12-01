/**
 * Ingest + standardization: raw CSVs → tidy StandardTable.
 *
 * Reimplements the concept of omicViz scripts/ingest/{readers,standardize}.py
 * (format detection, well/sample alignment, samplesheet metadata merge, optional
 * ID mapping) — see [[omicviz-conceptual-reuse]]. Not a code port.
 */
import { applyCleanup, type CleanupRule, cleanupRuleFromInput } from './cleanup'
import {
  type ConditionKey,
  condsIn,
  customCond,
  customSlug,
  isCustomCond,
  type SampleConds,
  type StandardizeInput,
  type StandardizeResult,
  type StandardRow,
  VALID_CONDITIONS,
  validCondName
} from '../types'
import { groupMembers, pairsOf } from './accession'
import { condPresent, condValue } from '../compare/compare'
import { filterActive, keptBy, narrowedConds, samplePasses } from './subset'
import { imputeMissing, sampleKey } from './impute'
import { normalizeSamples, type NormalizeSummary } from './normalize'
import { type BatchSpec, correctBatches, resolveBatches } from './batch'
import { detectScale, histogram, outputScale, sampleValues, toLinear } from './scale'
import { arrivedValues, detectFormat, measured, num, parseCsv, type Row } from './ingestCsv'
import {
  detectCustomConditions,
  readSamplesheet,
  samplesheetIssues,
  sheetConds,
  sheetIssueLines
} from './samplesheet'
import { buildDbIndex, type DbIndex, dbRowsFor, detectIdColumn, featureLabels } from './ingestDb'

/**
 * Full standardization pipeline. Produces the tidy long table and a display map.
 */
/** The result's clean-up summary: the rule as applied (its groups those the data carries), what it
 *  removed, and — for older readers — its percentage (0 when it's a count) and groups. */
export function cleanupSummary(
  rule: CleanupRule | undefined,
  by: ConditionKey[],
  kept: { droppedGenes: number; removedValues: number }
): Omit<StandardizeResult['cleanup'], 'sampleCount'> {
  return {
    droppedGenes: kept.droppedGenes,
    minSamplePct: rule?.threshold.unit === 'pct' ? rule.threshold.value : 0,
    ...(by.length ? { by } : {}),
    ...(rule ? { rule: { ...rule, by } } : {}),
    ...(kept.removedValues ? { removedValues: kept.removedValues } : {})
  }
}

/** Reference proteins a sample didn't (all) measure leave nothing to divide that sample by: under
 *  'stop', Clean data stops and says which samples (rather than mix divided and undivided ones).
 *  None picked, or none measured anywhere, is the run's to say (summary.refused). */
export function refuseMissingReference(summary: NormalizeSummary): void {
  const n = summary.missingSamples ?? 0
  if (summary.used !== 'protein' || summary.refused || n === 0) return
  const refs = summary.proteins ?? (summary.protein ? [summary.protein] : [])
  const one = refs.length === 1
  const names = (summary.missingLabels ?? []).join(', ')
  throw new Error(
    `${one ? `The reference protein ${refs[0]} wasn't` : "The reference proteins weren't all"} ` +
      `measured in ${n} sample${n === 1 ? '' : 's'}` +
      `${names ? ` (${names}${n > (summary.missingLabels?.length ?? 0) ? ', …' : ''})` : ''}. ` +
      `Pick ${one ? 'a protein' : 'proteins'} measured in every sample, or set Missing to drop ` +
      `those samples${one ? '' : ' or use the references they measured'}.`
  )
}

/** A sample list less the samples a normalisation dropped (those with no rows left). */
export function keptSamples(samples: SampleConds[], rows: StandardRow[]): SampleConds[] {
  const keep = new Set(rows.map(sampleKey))
  return samples.filter((s) => keep.has(sampleKey(s as unknown as StandardRow)))
}

export function standardize(input: StandardizeInput): StandardizeResult {
  const parsed = parseCsv(input.dataText)
  const fmt = detectFormat(input.dataFilename, parsed.fields)
  let fields = parsed.fields
  let dataRows = parsed.rows
  // The values as they arrived — what the data scale is judged from (the same set previewScale
  // reads, so the settings' preview and the run agree).
  const arrived = arrivedValues(fmt, fields, dataRows)

  // ── wide → long melt ─────────────────────────────────────────────────────────
  if (fmt === 'wide') {
    const idCol = fields[0]
    const sampleCols = fields.slice(1)
    const melted: Row[] = []
    for (const r of dataRows) {
      for (const sc of sampleCols) melted.push({ [idCol]: r[idCol], sample: sc, value: r[sc] })
    }
    dataRows = melted
    fields = [idCol, 'sample', 'value']
  } else if (!fields.includes('sample')) {
    throw new Error("Data file: a long file needs a 'sample' column naming each sample.")
  }

  // ── samplesheet: sample → conditions + rep ──────────────────────────────────
  const ss = readSamplesheet(input.samplesheetText)
  // Custom condition columns: what the caller declared (the interactive import knows exactly what
  // the user defined), else auto-detected from the sheet. readSamplesheet lowercases headers, so
  // declared names are matched in lower case too.
  const customConds = (
    input.customConditions?.map((n) => n.trim().toLowerCase()).filter(validCondName) ??
    detectCustomConditions(ss)
  ).filter((n) => ss.some((r) => String(r[n] ?? '').trim() !== ''))
  // Of those, the ones declared numeric: checked as numbers below, and listed on the result.
  const declared = new Set((input.numericConditions ?? []).map((n) => n.trim().toLowerCase()))
  const numericCustoms = customConds.filter((n) => declared.has(n))
  const ssBySample = new Map<string, Row>()
  // A Subset before Clean data (input.subsets): the samples it drops aren't read at all — by
  // condition here; by replicate and by name once replicates are numbered (below), so leaving one
  // out never renumbers the rest of its condition.
  const subsets = (input.subsets ?? []).filter(filterActive)
  const condPass = subsets.map((f) => keptBy(f.keep ?? {}))
  const dropped = new Set(subsets.flatMap((f) => f.drop ?? []))
  for (const r of ss)
    if (r.sample != null && condPass.every((pass) => pass(sheetConds(r, customConds))))
      ssBySample.set(String(r.sample), r)
  const validSamples = new Set(ssBySample.keys())
  // The samplesheet must be complete for the samples the data carries: every condition in use
  // filled, dose and time numbers — else the import stops here, with what to fix.
  const inDataSamples = new Set(dataRows.map((r) => String(r.sample ?? '')))
  {
    const issues = samplesheetIssues(
      ss
        .filter((r) => r.sample != null && inDataSamples.has(String(r.sample)))
        .filter((r) => ssBySample.has(String(r.sample)) && !dropped.has(String(r.sample)))
        .map((r) => ({ ...r, sample: String(r.sample) })),
      customConds,
      numericCustoms
    )
    if (issues.length) throw new Error(`Samplesheet: ${sheetIssueLines(issues).join(' · ')}.`)
  }

  // ── filter to samplesheet samples, then attach metadata ─────────────────────
  const idColData = fields.find((f) => f !== 'sample' && f !== 'value') ?? fields[0]
  interface Merged {
    id: string
    sample: string
    value: number | null
    cell: string
    cmpd: string
    dose: number | null
    time: number | null
    rep: number | null
    /** custom condition slug → value, for the columns resolved above */
    extra: Record<string, string>
    peptides: number | null
  }
  let merged: Merged[] = []
  for (const r of dataRows) {
    const sample = String(r.sample ?? '')
    if (!validSamples.has(sample)) continue
    const meta = ssBySample.get(sample)!
    merged.push({
      id: String(r[idColData] ?? '').trim(),
      sample,
      value: measured(r.value),
      cell: meta.cell ?? '',
      cmpd: meta.cmpd ?? '',
      dose: num(meta.dose),
      time: num(meta.time),
      rep: num(meta.rep),
      extra: Object.fromEntries(customConds.map((c) => [c, String(meta[c] ?? '').trim()])),
      peptides: num(r.peptides)
    })
  }

  // ── replicate numbering ─────────────────────────────────────────────────────
  // Replicates are distinguished downstream (cluster/heatmap pivots) by (condition, rep). When
  // the samplesheet doesn't carry a `rep`, two replicate samples of one condition are otherwise
  // indistinguishable and collapse into one point/column. So auto-number distinct samples within
  // each condition by first appearance; an explicit rep is always kept.
  const repOf = new Map<string, number>()
  {
    const perCond = new Map<string, number>()
    const seen = new Set<string>()
    for (const m of merged) {
      if (seen.has(m.sample)) continue
      seen.add(m.sample)
      // Custom conditions join the key: two samples differing only in one are distinct
      // conditions, not replicates of a single one.
      const condKey = [
        m.cell,
        m.cmpd,
        m.dose ?? '',
        m.time ?? '',
        ...customConds.map((c) => m.extra[c])
      ].join('')
      const n = (perCond.get(condKey) ?? 0) + 1
      perCond.set(condKey, n)
      repOf.set(m.sample, m.rep != null ? m.rep : n)
    }
  }
  // …and the Subsets' replicates and samples left out, now each sample has its replicate
  if (subsets.length) {
    const passes = subsets.map(samplePasses)
    merged = merged.filter((m) =>
      passes.every((pass) => pass({ ...m, rep: repOf.get(m.sample) ?? m.rep }))
    )
  }

  // ── optional ID mapping (feature ID → uniqID) ───────────────────────────────
  // Each data feature keeps its own ID — a protein group stays ONE feature, as it was measured. A
  // single-protein feature takes its DB row's uniqID instead (a UniProtID-keyed data file mapped
  // to locus-tag uniqIDs), as long as that uniqID is its own: two features folding to one entry
  // (separate isoform groups) stay apart rather than merging two measurements into one gene.
  let dbIndex: DbIndex | null = null
  if (input.dbText) {
    const db = parseCsv(input.dbText)
    const idCol = detectIdColumn([idColData], db.fields, customConds)
    if (idCol) dbIndex = buildDbIndex(db.rows, db.fields, idCol)
  }
  const dbRowsByFeature = new Map<string, Row[]>()
  const uniqOf = new Map<string, string>()
  if (dbIndex) {
    const index = dbIndex
    const matched = new Map<string, Row[]>()
    const claims = new Map<string, number>()
    const proposed = new Map<string, string>()
    for (const id of new Set(merged.map((m) => m.id))) {
      let rows = dbRowsFor(index, id)
      // A single protein the DB lists under several uniqIDs (one accession, two loci) takes the
      // last, as the ID lookup always has (and omicViz does).
      const single = groupMembers(id).length <= 1
      const uid = single && rows.length ? (rows[rows.length - 1].uniqID ?? '').trim() : id
      if (uid !== id) rows = rows.filter((r) => (r.uniqID ?? '').trim() === uid)
      matched.set(id, rows)
      proposed.set(id, uid)
      claims.set(uid, (claims.get(uid) ?? 0) + 1)
    }
    for (const [id, uid] of proposed) {
      const own = uid === id || claims.get(uid) === 1 ? uid : id
      uniqOf.set(id, own)
      const prev = dbRowsByFeature.get(own)
      const rows = matched.get(id) ?? []
      dbRowsByFeature.set(own, prev ? [...new Set([...prev, ...rows])] : rows)
    }
  }

  let rows: StandardRow[] = []
  // Per-gene presence: the distinct samples in which a uniqID has a non-null value.
  // Used by the optional low-coverage clean-up below.
  const presence = new Map<string, Set<string>>()
  const allSamples = new Set<string>()
  // sample → its clean-up group (the tuple of the rule's `by` conditions), so within-group
  // coverage can be computed from `presence` in the clean-up below. '' when pooling everything.
  const knownConds = new Set<ConditionKey>([...VALID_CONDITIONS, ...customConds.map(customCond)])
  const rule = cleanupRuleFromInput(input)
  const groupBy = (rule?.check === 'group' ? rule.by : []).filter((c) => knownConds.has(c))
  const groupOf = (m: Merged): string =>
    groupBy
      .map((c) =>
        isCustomCond(c)
          ? m.extra[customSlug(c)]
          : String((m as unknown as Record<string, unknown>)[c] ?? '')
      )
      .join('¦')
  const sampleGroup = new Map<string, string>()
  const samples: SampleConds[] = []
  for (const m of merged) {
    if (!allSamples.has(m.sample))
      samples.push({
        sample: m.sample,
        cell: m.cell,
        cmpd: m.cmpd,
        dose: m.dose,
        time: m.time,
        rep: repOf.get(m.sample) ?? m.rep,
        ...(customConds.length ? { extra: m.extra } : null)
      })
    allSamples.add(m.sample)
    if (!sampleGroup.has(m.sample)) sampleGroup.set(m.sample, groupOf(m))
    const uniqID = uniqOf.get(m.id) ?? m.id
    if (m.value != null) {
      let s = presence.get(uniqID)
      if (!s) presence.set(uniqID, (s = new Set()))
      s.add(m.sample)
    }
    rows.push({
      uniqID,
      cell: m.cell,
      cmpd: m.cmpd,
      dose: m.dose,
      time: m.time,
      rep: repOf.get(m.sample) ?? m.rep,
      ...(customConds.length ? { extra: m.extra } : null),
      value: m.value,
      peptides: m.peptides
    })
  }

  // ── data scale: detect what the values arrived on and convert them to linear ─────────────
  // Everything after this (clean-up, imputation, every downstream step) works on linear values, so
  // already-logged input is analysed correctly; the chosen log-transform only sets the scale the
  // result is presented on (see scale.ts / presentStd).
  const { scale: inputScale, evidence: scaleEvidence } = detectScale(arrived)
  const inputHistogram = histogram(sampleValues(arrived))
  if (inputScale !== 'linear')
    rows = rows.map((r) => (r.value == null ? r : { ...r, value: toLinear(r.value, inputScale) }))

  // ── clean-up: drop low-coverage genes (identified in < minSamplePct of samples) ──
  // Pooled mode (no grouping conditions) measures coverage over every sample and drops the gene
  // when it's below threshold. Grouped mode measures coverage WITHIN each group — samples sharing
  // the chosen conditions' values (e.g. per cell, or per cell × dose) — and drops the gene only
  // when it falls short in EVERY group. A gene that clears the bar in any one group is kept whole,
  // values in the other groups included: absent there may just mean below the detection limit
  // (a real biological difference), not a bad identification.
  const sampleCount = allSamples.size
  const kept = applyCleanup(
    rows,
    presence,
    sampleGroup,
    (r) => groupBy.map((c) => String(condValue(r, c) ?? '')).join('¦'),
    rule && { ...rule, by: groupBy }
  )
  rows = kept.rows

  // ── normalisation: median-centre the samples (and their spread), on the kept genes ──
  // Before imputation, which draws each gap from its sample's distribution — so that draws from
  // an under-loaded sample aren't pushed further down than the normalised values beside them.
  let normalization: StandardizeResult['normalization']
  if (input.normalize) {
    const res = normalizeSamples(rows, input.normalize)
    refuseMissingReference(res.summary)
    rows = res.rows
    normalization = res.summary
    // samples left out for want of reference proteins: out of the sample list too
    if (res.summary.droppedSamples) samples.splice(0, samples.length, ...keptSamples(samples, rows))
  }

  // ── batch correction: each batch's shift removed, every condition protected (batch.ts) ──
  // After normalisation (a sample's loading is its own, not its batch's) and before imputation,
  // which draws each gap from its sample's — corrected — distribution.
  let batchCorrection: StandardizeResult['batchCorrection']
  let batch: BatchSpec | undefined
  if (input.batch) {
    const conds = (input.activeConditions ?? condsIn(rows)).filter((c) => condPresent(rows, c))
    batch = resolveBatches(input.batch, rows)
    const res = correctBatches(rows, batch, conds)
    rows = res.rows
    batchCorrection = res.summary
  }

  // ── imputation: fill what's still missing after clean-up ─────────────────────
  let imputation: StandardizeResult['imputation']
  if (input.impute) {
    const res = imputeMissing(rows, input.impute)
    rows = res.rows
    imputation = res.summary
  }

  // ── which conditions are active (present with any non-empty value) ──────────
  // (not the one an older project's batches were filled from: it's the batch there)
  const requested = (input.activeConditions ?? condsIn(rows)).filter(
    (c) => c !== input.batch?.condition
  )
  // …less those a Subset before Clean data narrowed to one value (narrowedConds), over the
  // samplesheet's samples in the data
  const narrowed = subsets.length
    ? narrowedConds(
        ss
          .filter((r) => r.sample != null && inDataSamples.has(String(r.sample)))
          .map((r) => sheetConds(r, customConds)),
        samples,
        requested
      )
    : new Set<ConditionKey>()
  const activeConditions = requested.filter((c) => !narrowed.has(c) && condPresent(rows, c))
  const numericConditions = numericCustoms
    .map(customCond)
    .filter((c) => activeConditions.includes(c))

  const compounds = [...new Set(rows.map((r) => r.cmpd).filter((c) => c !== ''))].sort()

  const { displayMap, annotationMap } = featureLabels(
    new Set(rows.map((r) => r.uniqID)),
    (uid) => dbRowsByFeature.get(uid) ?? [],
    dbIndex?.annCols ?? []
  )

  return {
    rows,
    samples,
    displayMap,
    annotationMap,
    // Pathway → pathway category: from the data's own aligned KEGG / KEGG_cat columns, over any
    // map an older import handed over.
    keggCategories: { ...input.keggCategories, ...pairsOf(annotationMap, 'KEGG', 'KEGG_cat') },
    activeConditions,
    ...(numericConditions.length ? { numericConditions } : {}),
    compounds,
    cleanup: {
      ...cleanupSummary(rule, groupBy, kept),
      sampleCount
    },
    ...(normalization ? { normalization } : {}),
    ...(batch
      ? {
          batches: batch.of,
          batchCorrection,
          ...(batch.condition ? { batchCondition: batch.condition } : null),
          ...(batch.by?.length ? { batchBy: batch.by } : null)
        }
      : {}),
    ...(imputation ? { imputation } : {}),
    scale: outputScale(input.logTransform, inputScale),
    ...(input.logDisplay ? { logDisplay: input.logDisplay } : {}),
    inputScale,
    scaleEvidence,
    inputHistogram
  }
}
