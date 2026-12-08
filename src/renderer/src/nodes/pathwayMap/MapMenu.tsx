/** The pathway map's map picker: ‹ › step through the relevant maps (the enriched ones, else those
 *  holding a called gene); the button opens the source's whole catalogue, category › group › map
 *  as the gene menu groups pathways, filtered to all / measured / called / enriched, each level
 *  tallied — so the relevant maps read among the rest. */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { PALETTES, UI, type Palette } from '../../ui/app/theme'
import { useUiTheme } from '../../ui/app/useUiTheme'
import { Chevron } from '../../ui/controls/Chevron'
import { PagerTrigger } from '../../ui/controls/PagerTrigger'
import { placeMenu } from '../../ui/controls/placeMenu'
import { ToggleSwitch } from '../../ui/controls/ToggleSwitch'
import { IconSearch } from '../../ui/genes/GeneSelectMenu'
import { GENE_LIST_STYLES } from '../../ui/genes/geneListStyles'
import { VirtualList } from '../../ui/table/VirtualRows'
import type { CatalogueMap, MapList } from './maps'
import {
  filterCounts,
  fmtFdr,
  levelsOf,
  MAP_FILTERS,
  menuRows,
  type MapFilter,
  type MenuRow,
  type Tally
} from './mapMenuModel'

const MENU_W = 440
const MENU_H = 480

export function MapMenu({
  list,
  mapId,
  onPick,
  label,
  byNames
}: {
  list: MapList
  /** the map shown */
  mapId: string | undefined
  onPick: (id: string) => void
  /** what the arrows step through */
  label: string
  /** the catalogue ordered by name (Reactome), not as listed (KEGG) */
  byNames: boolean
}): ReactNode {
  const p = PALETTES[useUiTheme((s) => s.mode)]
  const [rect, setRect] = useState<DOMRect | null>(null)
  const [filter, setFilter] = useState<MapFilter>('all')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<Set<string>>(new Set())
  const btnRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const shown = rect != null

  const current: CatalogueMap | undefined = list.catalogue.find((m) => m.id === mapId)
  const idx = list.picks.findIndex((m) => m.id === mapId)
  const pick = list.picks[idx]
  const step = (d: -1 | 1): void => {
    const n = list.picks.length
    if (!n) return
    const next = idx < 0 ? (d > 0 ? 0 : n - 1) : (((idx + d) % n) + n) % n
    onPick(list.picks[next].id)
  }
  const toggle = (): void => {
    if (shown) return setRect(null)
    if (btnRef.current) setRect(btnRef.current.getBoundingClientRect())
    setQ('')
    // opened on the map shown: its category and group open
    setOpen(new Set(levelsOf(current)))
  }

  useEffect(() => {
    if (!shown) return
    const onDown = (e: MouseEvent): void => {
      const t = e.target as Node
      if (!menuRef.current?.contains(t) && !btnRef.current?.contains(t)) setRect(null)
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setRect(null)
    }
    const onResize = (): void => setRect(null)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onResize)
    }
  }, [shown])

  const counts = useMemo(() => filterCounts(list.catalogue), [list.catalogue])
  const rows = useMemo(
    () => (shown ? menuRows(list.catalogue, { filter, open, query: q, byNames }) : []),
    [shown, list.catalogue, filter, open, q, byNames]
  )
  const flip = (key: string): void =>
    setOpen((s) => {
      const n = new Set(s)
      if (!n.delete(key)) n.add(key)
      return n
    })
  const choose = (id: string): void => {
    onPick(id)
    setRect(null)
  }

  const name = current?.name ?? pick?.name ?? '—'
  const note =
    pick?.fdr != null
      ? ` · FDR ${fmtFdr(pick.fdr)}`
      : pick
        ? ` · ${pick.genes} gene${pick.genes === 1 ? '' : 's'}`
        : ''
  const place = rect ? placeMenu(rect, MENU_W, MENU_H) : null
  const L = GENE_LIST_STYLES
  return (
    <div style={styles.bar}>
      <span style={styles.barLabel}>{label}</span>
      <PagerTrigger
        name={`${name}${note}`}
        pos={{ index: idx, total: list.picks.length }}
        open={shown}
        onToggle={toggle}
        btnRef={btnRef}
        onStep={step}
        canStep={list.picks.length > 1 || (idx < 0 && list.picks.length > 0)}
        noun="map"
        title={`Pick a map: every one of the source's ${list.catalogue.length}, by category`}
        fontSize={11}
      />
      {place &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              ...L.menu,
              ...place,
              width: MENU_W,
              zIndex: 5000,
              background: p.panel,
              border: `1px solid ${p.border}`
            }}
          >
            <div style={L.searchWrap}>
              <span style={{ ...L.searchIcon, color: p.textMuted }}>
                <IconSearch />
              </span>
              <input
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => {
                  const first = e.key === 'Enter' ? rows.find((r) => r.t === 'map') : undefined
                  if (first?.t === 'map') choose(first.m.id)
                }}
                placeholder={`Search ${list.catalogue.length} maps…`}
                style={{
                  ...L.search,
                  paddingLeft: 26,
                  background: p.panelAlt,
                  color: p.text,
                  border: `1px solid ${p.border}`
                }}
              />
            </div>
            <ToggleSwitch
              size="sm"
              fill
              label="maps listed"
              value={filter}
              options={MAP_FILTERS.map((f) => ({ value: f, label: `${f} ${counts[f]}` }))}
              onChange={setFilter}
            />
            <div style={styles.list}>
              {rows.length === 0 ? (
                <div style={{ ...styles.none, color: p.textMuted }}>No map here.</div>
              ) : (
                <VirtualList
                  count={rows.length}
                  style={{ display: 'flex', flexDirection: 'column' }}
                  row={(i) => (
                    <Row
                      key={rows[i].key}
                      r={rows[i]}
                      on={rows[i].t === 'map' && (rows[i] as { m: CatalogueMap }).m.id === mapId}
                      open={open.has(rows[i].key)}
                      onFlip={flip}
                      onChoose={choose}
                      p={p}
                    />
                  )}
                />
              )}
            </div>
            <div style={{ ...styles.foot, color: p.textMuted }}>n/m: called / measured genes</div>
          </div>,
          document.body
        )}
    </div>
  )
}

function Row({
  r,
  on,
  open,
  onFlip,
  onChoose,
  p
}: {
  r: MenuRow
  on: boolean
  open: boolean
  onFlip: (key: string) => void
  onChoose: (id: string) => void
  p: Palette
}): ReactNode {
  if (r.t !== 'map')
    return (
      <button
        onClick={() => onFlip(r.key)}
        style={{
          ...styles.head,
          paddingLeft: r.t === 'cat' ? 4 : 18,
          color: p.text,
          ...(r.t === 'cat' ? styles.catText : null)
        }}
      >
        <Chevron deg={open ? 90 : 0} size={9} color={p.textMuted} />
        <span style={styles.name}>{r.name}</span>
        <TallyChips tally={r.tally} p={p} />
      </button>
    )
  const m = r.m
  return (
    <div
      role="button"
      onClick={() => onChoose(m.id)}
      title={m.measured ? undefined : 'None of its genes measured: drawn uncoloured'}
      style={{
        ...styles.map,
        paddingLeft: [6, 20, 34][r.indent],
        color: p.text,
        ...(m.measured ? null : { opacity: 0.5 }),
        ...(on ? { fontWeight: 700, background: `${p.accent}22` } : null)
      }}
    >
      <span style={styles.name}>{m.name}</span>
      {r.path && <span style={{ ...styles.path, color: p.textMuted }}>{r.path}</span>}
      {m.fdr != null && (
        <span style={{ ...styles.chip, color: p.accent, background: `${p.accent}22` }}>
          FDR {fmtFdr(m.fdr)}
        </span>
      )}
      {m.measured > 0 && (
        <span
          style={{ ...styles.count, color: p.textMuted }}
          title={`${m.called} called of ${m.measured} measured genes`}
        >
          {m.called}/{m.measured}
        </span>
      )}
    </div>
  )
}

/** A level's tally: its enriched maps (accent), and how many of its maps hold a called gene. */
function TallyChips({ tally, p }: { tally: Tally; p: Palette }): ReactNode {
  return (
    <>
      {tally.enriched > 0 && (
        <span style={{ ...styles.chip, color: p.accent, background: `${p.accent}22` }}>
          {tally.enriched} enriched
        </span>
      )}
      <span
        style={{ ...styles.count, color: p.textMuted }}
        title={`${tally.called} of its ${tally.maps} maps hold a called gene`}
      >
        {tally.called}/{tally.maps}
      </span>
    </>
  )
}

const styles: Record<string, CSSProperties> = {
  bar: { display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0, maxWidth: '100%' },
  barLabel: {
    fontSize: 9,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    color: UI.textMuted,
    flex: '0 0 auto'
  },
  list: {
    overflowY: 'auto',
    minHeight: 0,
    flex: '1 1 auto',
    display: 'flex',
    flexDirection: 'column'
  },
  none: { padding: '6px', fontSize: 11 },
  foot: { fontSize: 10, padding: '0 4px' },
  head: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    width: '100%',
    border: 'none',
    background: 'transparent',
    cursor: 'pointer',
    padding: '4px 4px 3px',
    textAlign: 'left',
    fontSize: 11,
    fontWeight: 600
  },
  catText: { fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.3 },
  map: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    padding: '3px 6px',
    borderRadius: 4,
    fontSize: 12,
    cursor: 'pointer'
  },
  name: {
    flex: '1 1 auto',
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap'
  },
  path: {
    flex: '0 1 auto',
    maxWidth: '40%',
    fontSize: 10,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap'
  },
  chip: {
    flex: '0 0 auto',
    padding: '0 5px',
    borderRadius: 7,
    fontSize: 9,
    fontWeight: 700,
    lineHeight: '14px',
    textTransform: 'none',
    letterSpacing: 0
  },
  count: {
    flex: '0 0 auto',
    fontSize: 10,
    fontWeight: 500,
    fontVariantNumeric: 'tabular-nums',
    textTransform: 'none',
    letterSpacing: 0
  }
}
