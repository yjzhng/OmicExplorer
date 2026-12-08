/** The pathway map's switch row: the source (KEGG / Reactome, where both are carried), the map
 *  (MapMenu: stepped through the enriched ones, else those holding a called gene; any from the
 *  catalogue) and the process lit on it (a KEGG network or module, a Reactome subpathway). */
import type { CSSProperties, ReactNode } from 'react'

import { SwitchBar } from '../../dashboard/SwitchBar'
import type { MapList } from './maps'
import { MapMenu } from './MapMenu'

/** The process switch's "none lit" pick. */
export const ALL = '__all'

export function Pickers({
  source,
  list,
  mapId,
  onPick,
  processes,
  process,
  onProcess,
  layout,
  byNames = false
}: {
  source?: {
    value: string
    options: string[]
    label: (o: string) => string
    onChange: (v: string) => void
  }
  list: MapList
  mapId: string | undefined
  onPick: (id: string) => void
  processes: readonly { id: string; name: string }[]
  /** the process lit; null = none */
  process: string | null
  onProcess: (id: string) => void
  /** the map on its source's own coordinates (named `own`: KEGG, Reactome), or laid out afresh */
  layout?: { value: 'source' | 'auto'; own: string; onChange: (v: 'source' | 'auto') => void }
  /** the catalogue by name (Reactome), not in its listed order (KEGG) */
  byNames?: boolean
}): ReactNode {
  return (
    <div className="oe-switch-row" style={{ display: 'flex', flexWrap: 'wrap' }}>
      {source && source.options.length > 1 && (
        <SwitchBar
          label="source"
          value={source.value}
          options={source.options}
          optionLabel={source.label}
          onChange={source.onChange}
        />
      )}
      <div className="oe-switch-strip" style={strip}>
        <MapMenu
          list={list}
          mapId={mapId}
          onPick={onPick}
          label={list.by === 'enriched' ? 'enriched' : 'with called genes'}
          byNames={byNames}
        />
      </div>
      {layout && (
        <SwitchBar
          label="layout"
          value={layout.value}
          options={['source', 'auto']}
          optionLabel={(o) => (o === 'source' ? layout.own : 'auto')}
          onChange={(v) => layout.onChange(v as 'source' | 'auto')}
        />
      )}
      {processes.length > 0 && (
        <SwitchBar
          label="process"
          value={process ?? ALL}
          options={[ALL, ...processes.map((pr) => pr.id)]}
          optionLabel={(o) =>
            o === ALL ? 'all' : (processes.find((pr) => pr.id === o)?.name ?? o)
          }
          onChange={onProcess}
          stepper
        />
      )}
    </div>
  )
}

/** A SwitchBar's strip (its padding), for the map picker beside them. */
const strip: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  padding: '3px 10px',
  minWidth: 0
}
