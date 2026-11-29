/** What Settings › Database reads about the reference cache: the main process's summary and
 *  browse shapes, the status a cached version shows against the live one (the workflow tiles'
 *  colours), what each delete says in its confirm, the remembered folds, and one update step. */
import type { StatusInfo } from '../../../graph/canvas/StatusDot'
import { UI } from '../theme'

export type Summary = Awaited<ReturnType<Window['api']['refCacheSummary']>>
export type BrowseQuery = Parameters<Window['api']['browseRefCache']>[0]
export type BrowseResult = Awaited<ReturnType<Window['api']['browseRefCache']>>
export type BrowseRow = BrowseResult['rows'][number]
export type Target = Parameters<Window['api']['clearRefCache']>[0]

export const date = (ms: number): string => (ms ? new Date(ms).toLocaleDateString() : '—')
export const count = (n: number): string => n.toLocaleString()

// The workflow tiles' status colours (graph/canvas/StatusDot), so a dot means the same thing everywhere.
export const GREEN = '#3fae5a'
export const AMBER = '#e2b93b'
export const RED = '#e5484d'

export const RUNNING: StatusInfo = { color: AMBER, label: 'Updating…', pulse: true }

/** A cached version against the live one (null = not checked yet, '' = couldn't check). */
export function versionStatus(have: string, live: string | null): StatusInfo {
  if (!have) return { color: UI.textMuted, label: 'Version unknown', pulse: false }
  if (live === null)
    return {
      color: UI.textMuted,
      label: 'Not checked — use Check for newer versions',
      pulse: false
    }
  if (!live)
    return { color: UI.textMuted, label: "Couldn't reach the source to check", pulse: false }
  if (live === have) return { color: GREEN, label: 'Current', pulse: false }
  return { color: AMBER, label: `${live} available`, pulse: false }
}

/** Which sections are folded, remembered across visits to Settings. */
export const FOLD_KEY = 'omicexplorer-annotation-folds'
export function loadFolded(): Set<string> {
  try {
    const v = JSON.parse(localStorage.getItem(FOLD_KEY) ?? '[]') as unknown
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
  } catch {
    return new Set()
  }
}

/** What a delete removes, in its confirm's words. */
export function confirmText(t: Target): { title: string; detail: string } {
  const kept = 'Annotations already in your projects are kept.'
  switch (t.kind) {
    case 'uniprot':
      return {
        title: 'Clear the UniProt annotation cache?',
        detail: `Every protein is fetched from UniProt again the next time an import asks for annotations. ${kept}`
      }
    case 'uniprot-taxon':
      return {
        title: t.taxon
          ? `Delete the UniProt annotations for taxon ${t.taxon}?`
          : 'Delete the UniProt annotations with no taxon recorded?',
        detail: `These proteins are fetched from UniProt again the next time an import asks for them. ${kept}`
      }
    case 'string':
      return {
        title: `Delete the STRING network for taxon ${t.taxon}?`,
        detail:
          'Its network plots show nothing until the organism is downloaded again — with Update here, or in an import.'
      }
    case 'string-old':
      return {
        title: 'Remove older STRING versions?',
        detail:
          'Deletes files left from earlier STRING versions and unfinished downloads. The versions networks are read from are kept.'
      }
  }
}

/** One update: the row it marks as running, its label, and the work. */
export interface Step {
  key: string
  label: string
  job: () => Promise<{ text: string; error?: string }>
}
