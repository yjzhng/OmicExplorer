/** Settings › Database's UniProt "By source" table: proteins per annotation source — all of them
 *  and, with several species, each species' own — with what needs refreshing and an Update each. */
import type { ReactNode } from 'react'
import type { StatusInfo } from '../../../graph/canvas/StatusDot'
import { AMBER, count, GREEN, RUNNING, type Summary } from './cacheInfo'
import { styles } from './styles'
import { Btn, Dotted } from './CacheControls'

/** Most species the source table gives a column of their own (the rest are in "All"). */
const MAX_TAXON_COLS = 4

/** Proteins per source: all of them, and — with more than one species — each species' own. */
export function SourceTable({
  uni,
  busy,
  onUpdate
}: {
  uni: NonNullable<Summary['uniprot']>
  /** the running update's key (`src:<field>` / `org:<taxon>`), or null */
  busy: string | null
  onUpdate: (field: string, label: string) => void
}): ReactNode {
  const cols = [
    { key: 'all', head: 'All', sources: uni.sources },
    ...(uni.species.length > 1
      ? uni.species.slice(0, MAX_TAXON_COLS).map((sp) => ({
          key: String(sp.taxon),
          head: sp.taxon ? String(sp.taxon) : 'no taxon',
          sources: sp.sources
        }))
      : [])
  ]
  return (
    <>
      <table style={styles.table}>
        <thead>
          <tr>
            <th style={styles.colHead}>Source</th>
            {cols.map((c) => (
              <th key={c.key} style={{ ...styles.colHead, ...styles.num }}>
                {c.head}
              </th>
            ))}
            <th style={styles.colHead} />
          </tr>
        </thead>
        <tbody>
          {uni.sources.map((s, i) => {
            const status: StatusInfo =
              busy === `src:${s.field}`
                ? RUNNING
                : s.outdated > 0
                  ? { color: AMBER, label: `${count(s.outdated)} to refresh`, pulse: false }
                  : { color: GREEN, label: 'Read by this version of the app', pulse: false }
            return (
              <tr key={s.label}>
                <td style={styles.td}>
                  <Dotted status={status}>{s.label}</Dotted>
                </td>
                {cols.map((c) => {
                  const cell = c.sources[i]
                  return (
                    <td key={c.key} style={{ ...styles.td, ...styles.num }}>
                      {cell.count ? count(cell.count) : <span style={styles.muted}>—</span>}
                      {cell.outdated > 0 && (
                        <div style={{ ...styles.tag, color: AMBER }}>
                          {count(cell.outdated)} to refresh
                        </div>
                      )}
                    </td>
                  )
                })}
                <td style={styles.actions}>
                  <Btn
                    update
                    disabled={!!busy}
                    onClick={() => onUpdate(s.field, s.label)}
                    title={`Fetch ${s.label} again for the ${count(s.count + s.outdated)} cached proteins that have it`}
                  >
                    Update
                  </Btn>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {uni.species.length > MAX_TAXON_COLS + 1 && (
        <div style={styles.hint}>
          Columns for the {MAX_TAXON_COLS} species with the most proteins; All counts every one.
        </div>
      )}
    </>
  )
}
