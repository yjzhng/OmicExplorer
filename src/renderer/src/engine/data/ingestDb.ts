/**
 * Matching an import's features to its annotation DB: which DB column the feature IDs match,
 * the DB indexed by canonical accession, the rows a feature (or protein group) finds, and the
 * display labels and merged annotations built from them.
 */
import { RESERVED_COND_NAMES } from '../types'
import { COLUMN_ALIASES, groupMembers, matchKey, unionRecords } from './accession'
import type { Row } from './ingestCsv'

/** The DB column the data's feature IDs are matched against: one of the same name as a data
 *  column, else the DB's `uniqID` — so a data file's `UniProtIDs` (a search engine's IDs, groups
 *  and all) matches a DB keyed one protein per row by `uniqID`. */
export function detectIdColumn(
  fields: string[],
  dbFields: string[],
  customConds: string[] = []
): string | null {
  const nonId = new Set([...RESERVED_COND_NAMES, 'gene_label', ...customConds])
  const dbSet = new Set(dbFields)
  const shared = fields.find((c) => !nonId.has(c) && dbSet.has(c))
  return shared ?? (dbSet.has('uniqID') ? 'uniqID' : null)
}

/** The DB, indexed for matching data feature IDs: `matchKey` of each row's ID-column value → the
 *  rows carrying it. Matching is always on canonical accessions (see accession.ts), so a data ID
 *  `Q9ULV3-5` finds a DB keyed `Q9ULV3`, and a protein group finds each of its members' rows
 *  (an import DB has one row per protein). */
export interface DbIndex {
  byKey: Map<string, Row[]>
  /** non-structural DB columns carried through as per-feature annotation (GO, KEGG, …): each
   *  DB column (`from`) and the name it's carried as (`as` — a COLUMN_ALIASES rename, else itself) */
  annCols: { from: string; as: string }[]
}

export function buildDbIndex(dbRows: Row[], dbFields: string[], idColumn: string): DbIndex {
  const byKey = new Map<string, Row[]>()
  for (const raw of dbRows) {
    // uniqID is optional: a DB without it (or a blank cell) uses the ID column's own value.
    const own = (raw.uniqID ?? '').trim()
    const r = own ? raw : { ...raw, uniqID: (raw[idColumn] ?? '').trim() }
    if (r.uniqID === '') continue
    const key = matchKey(r[idColumn] ?? '')
    if (!key) continue
    const arr = byKey.get(key)
    if (arr) arr.push(r)
    else byKey.set(key, [r])
  }
  // uniqID and the ID column are structural; gene/locus drive the display label (`locus_tag` is
  // the older name of `locus`).
  const skip = new Set([idColumn, 'uniqID', 'gene', 'locus', 'locus_tag'])
  const fields = new Set(dbFields)
  const annCols = dbFields
    .filter((f) => !skip.has(f))
    .map((from) => ({ from, as: COLUMN_ALIASES[from] ?? from }))
    // an alias gives way to a real column of the new name, and to an earlier alias of it
    .filter((c, i, all) =>
      c.as === c.from ? true : !fields.has(c.as) && all.findIndex((d) => d.as === c.as) === i
    )
  return { byKey, annCols }
}

/** The DB rows a data feature ID matches: the whole ID (a group written the same way), and each of
 *  its member proteins on its own (a DB keyed per accession). */
export function dbRowsFor(index: DbIndex, id: string): Row[] {
  const out = new Set<Row>()
  for (const k of new Set([matchKey(id), ...groupMembers(id)]))
    for (const r of index.byKey.get(k) ?? []) out.add(r)
  return [...out]
}

/**
 * Display labels and annotations for the features that made it through Clean data — and only those:
 * the gene selector lists exactly what was measured. A feature's label is its DB rows' distinct gene
 * names joined by "/" (a protein group reads `HDAC1/HDAC2`), else its locus (systematic name), else
 * its ID. Its annotation is the UNION of its rows' (see accession.ts): a group belongs to every
 * pathway, term and class any of its members does.
 */
export function featureLabels(
  featureIds: Iterable<string>,
  rowsOf: (uid: string) => Row[],
  annCols: { from: string; as: string }[]
): { displayMap: Record<string, string>; annotationMap: Record<string, Record<string, string>> } {
  const displayMap: Record<string, string> = {}
  const annotationMap: Record<string, Record<string, string>> = {}
  const distinct = (rows: Row[], col: string): string[] => [
    ...new Set(
      rows.flatMap((r) =>
        (r[col] ?? '')
          .split(';')
          .map((s) => s.trim())
          .filter(Boolean)
      )
    )
  ]
  for (const uid of featureIds) {
    const rows = rowsOf(uid)
    const genes = distinct(rows, 'gene')
    const loci = distinct(rows, 'locus').length
      ? distinct(rows, 'locus')
      : distinct(rows, 'locus_tag')
    displayMap[uid] = genes.length ? genes.join('/') : loci.length ? loci.join('/') : uid
    if (annCols.length) {
      const rec = unionRecords(
        rows.map((r) => Object.fromEntries(annCols.map((c) => [c.as, (r[c.from] ?? '').trim()])))
      )
      if (rec) annotationMap[uid] = rec
    }
  }
  // Disambiguate duplicate labels: when two features map to the SAME display name, append their
  // uniqID so every plot's gene label stays distinguishable (unique names are left untouched).
  const nameCount = new Map<string, number>()
  for (const uid in displayMap)
    nameCount.set(displayMap[uid], (nameCount.get(displayMap[uid]) ?? 0) + 1)
  for (const uid in displayMap) {
    if (displayMap[uid] !== uid && (nameCount.get(displayMap[uid]) ?? 0) > 1)
      displayMap[uid] = `${displayMap[uid]} (${uid})`
  }
  return { displayMap, annotationMap }
}
