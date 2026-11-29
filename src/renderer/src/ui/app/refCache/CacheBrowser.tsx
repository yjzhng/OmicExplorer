/** Settings › Database's protein browser: one species and one source at a time, searched and
 *  paged from the cache by the main process, each row opening to its values in full. */
import { type ReactNode, useEffect, useState } from 'react'
import { Chevron } from '../../controls/Chevron'
import { ScrollFade } from '../../table/ScrollFade'
import { TABLE } from '../../table/tableStyles'
import { Select } from '../../controls/Select'
import { TableSearch } from '../../table/TableSearch'
import { VirtualTbody } from '../../table/VirtualRows'
import {
  AMBER,
  type BrowseQuery,
  type BrowseResult,
  type BrowseRow,
  count,
  RED,
  type Summary
} from './cacheInfo'
import { styles } from './styles'

/** Proteins the browser reads from the cache at a time — the next chunk as the view nears the
 *  end (ui/table/useVirtualRows' onEnd). */
const BROWSE_PAGE = 100

/** The sources a species' proteins were looked up for. */
const sourcesOf = (sp: NonNullable<Summary['uniprot']>['species'][number] | undefined): string[] =>
  (sp?.sources ?? []).filter((s) => s.count + s.outdated > 0).map((s) => s.field)

/** Browse the cache one species and one source at a time: pick both, then search and page
 *  through that slice — its proteins with their gene name and the source's values. A row opens to
 *  its values in full. `uni.updated` re-runs the search when the cache changes under it. */
export function CacheBrowser({ uni }: { uni: NonNullable<Summary['uniprot']> }): ReactNode {
  const [taxon, setTaxon] = useState(() => uni.species[0]?.taxon ?? 0)
  const species = uni.species.find((sp) => sp.taxon === taxon) ?? uni.species[0]
  const available = sourcesOf(species)
  const [pickedField, setField] = useState('')
  // A source the species wasn't looked up for falls back to its first one.
  const field = available.includes(pickedField) ? pickedField : (available[0] ?? '')
  const [query, setQuery] = useState('')
  const [emptyOnly, setEmptyOnly] = useState(false)
  const [page, setPage] = useState<{ cols: string[]; total: number; rows: BrowseRow[] }>({
    cols: [],
    total: 0,
    rows: []
  })
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const [openAcc, setOpenAcc] = useState<Set<string>>(new Set())
  const spTaxon = species?.taxon ?? 0
  // One page from the main process; a failure is shown rather than left as a search that never
  // ends. (The browser's handler lives in the main process and preload, which an open app picks up
  // only on restart.)
  const search = async (q: BrowseQuery): Promise<BrowseResult | null> => {
    try {
      if (typeof window.api.browseRefCache !== 'function')
        throw new Error('restart the app to load the cache browser')
      const r = await window.api.browseRefCache(q)
      setFailed(null)
      return r
    } catch (e) {
      setFailed(e instanceof Error ? e.message : String(e))
      return null
    }
  }

  // A new slice or search starts from the first page — after a short pause in typing, and only
  // its own reply lands (a slower, older one is dropped).
  useEffect(() => {
    if (!field) return
    let live = true
    const t = setTimeout(() => {
      setLoading(true)
      void search({ taxon: spTaxon, field, query, emptyOnly, offset: 0, limit: BROWSE_PAGE })
        .then((r) => {
          if (!live || !r) return
          setPage(r)
          setOpenAcc(new Set())
        })
        .finally(() => live && setLoading(false))
    }, 200)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [spTaxon, field, query, emptyOnly, uni.updated])
  const more = (): void => {
    setLoading(true)
    void search({
      taxon: spTaxon,
      field,
      query,
      emptyOnly,
      offset: page.rows.length,
      limit: BROWSE_PAGE
    })
      .then((r) => r && setPage((prev) => ({ ...r, rows: [...prev.rows, ...r.rows] })))
      .finally(() => setLoading(false))
  }
  const flip = (acc: string): void =>
    setOpenAcc((prev) => {
      const next = new Set(prev)
      if (!next.delete(acc)) next.add(acc)
      return next
    })

  const label = uni.sources.find((s) => s.field === field)?.label ?? field
  // The gene column, unless the source IS gene names.
  const withGene = !page.cols.includes('geneName')
  const { rows, total, cols } = page

  return (
    <>
      <div style={styles.browseBar}>
        <span style={styles.pick}>
          <span style={styles.muted}>Species</span>
          <Select
            value={String(spTaxon)}
            options={uni.species.map((sp) => ({
              value: String(sp.taxon),
              label: `${sp.taxon || 'not recorded'} · ${count(sp.count)} proteins`
            }))}
            onChange={(v) => setTaxon(Number(v))}
          />
        </span>
        <span style={styles.pick}>
          <span style={styles.muted}>Source</span>
          <Select
            value={field}
            options={uni.sources
              .filter((s) => available.includes(s.field))
              .map((s) => ({ value: s.field, label: s.label }))}
            onChange={setField}
          />
        </span>
      </div>
      <div style={styles.browseBar}>
        <TableSearch
          value={query}
          onChange={setQuery}
          placeholder="Accession, gene, value…"
          title="Every word must appear in the accession, the gene name or one of the values"
        />
        <label
          style={styles.check}
          title={`Proteins looked up for ${label} that UniProt returned nothing for`}
        >
          <input
            type="checkbox"
            checked={emptyOnly}
            onChange={(e) => setEmptyOnly(e.target.checked)}
          />
          No value only
        </label>
        <span style={styles.muted}>
          {failed ? (
            <span style={{ color: RED }}>Couldn&apos;t search the cache: {failed}</span>
          ) : loading && rows.length === 0 ? (
            'Searching…'
          ) : (
            `${count(total)} proteins`
          )}
        </span>
      </div>
      {/* The app's table box: it scrolls on its own (header pinned, edges fading), not down the
          whole Settings page. */}
      {rows.length > 0 && (
        <ScrollFade style={styles.browseBox}>
          <table style={{ ...TABLE.grid, tableLayout: 'fixed', width: '100%' }}>
            <colgroup>
              <col style={{ width: 120 }} />
              {withGene && <col style={{ width: 100 }} />}
              {cols.map((c) => (
                <col key={c} />
              ))}
            </colgroup>
            <thead>
              <tr>
                <th style={TABLE.th}>Accession</th>
                {withGene && <th style={TABLE.th}>Gene</th>}
                {cols.map((c) => (
                  <th key={c} style={{ ...TABLE.th, ...styles.clip }}>
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            {/* Windowed (ui/table/VirtualRows); the next chunk is read as the view nears the end. */}
            <VirtualTbody
              count={rows.length}
              span={cols.length + (withGene ? 2 : 1)}
              onEnd={!loading && rows.length < total ? more : undefined}
              row={(k) => {
                const r = rows[k]
                const isOpen = openAcc.has(r.acc)
                const cell = { ...TABLE.td, ...(isOpen ? styles.wrap : styles.clip) }
                const none = r.values.every((v) => !v)
                return (
                  <tr
                    key={r.acc}
                    style={styles.browseRow}
                    onClick={() => flip(r.acc)}
                    title={isOpen ? 'Clip the values to one line' : 'Show the values in full'}
                  >
                    <td style={{ ...TABLE.td, ...styles.clip, verticalAlign: 'top' }}>
                      <span style={styles.dotted}>
                        <Chevron deg={isOpen ? 90 : 0} size={9} />
                        {r.acc}
                      </span>
                    </td>
                    {withGene && (
                      <td style={{ ...cell, verticalAlign: 'top' }}>
                        {r.gene || <span style={styles.muted}>—</span>}
                      </td>
                    )}
                    {r.values.map((v, i) => (
                      <td key={cols[i]} style={{ ...cell, verticalAlign: 'top' }}>
                        {v ||
                          (none && i === 0 ? (
                            <span style={{ ...styles.muted, color: AMBER }}>no value</span>
                          ) : (
                            <span style={styles.muted}>—</span>
                          ))}
                      </td>
                    ))}
                  </tr>
                )
              }}
            />
          </table>
        </ScrollFade>
      )}
      {rows.length < total && (
        <div style={styles.hint}>
          {loading ? 'Loading more…' : `${count(rows.length)} of ${count(total)} — scroll for more`}
        </div>
      )}
    </>
  )
}
