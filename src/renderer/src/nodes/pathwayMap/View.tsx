import type { ReactNode } from 'react'
import { FacetedPlot } from '../../dashboard/FacetedPlot'
import { factsOf, unmetRequirement } from '../../graph/run/requirements'
import type { PathwayMapConfig } from '../../graph/config/enrich'
import { Built, Empty } from '../kit/views/common'
import { type ViewContext } from '../kit/views/context'
import { styles } from '../kit/views/styles'
import { StackBody } from '../kit/views/StackBody'
import { geneReads, mapList } from './maps'
import { PathwayView } from './PathwayView'
import { ReactomeView } from './ReactomeView'
import { columnOf, type MapSource, mapSources } from './spec'

const SOURCE_NAME: Record<MapSource, string> = { kegg: 'KEGG', reactome: 'Reactome' }

/** The pathway map's result body (nodes/views.ts): a map per facet, from the source picked.
 *  Plain render function (no hooks): PathwayView and ReactomeView hold the chart's own. */
export function pathwayMapView(v: ViewContext): ReactNode {
  const { upstream, cfgSource, patchConfig, numeric, facetSel, plotRun, paletteOf } = v
  if (upstream?.kind !== 'compare')
    return <Empty text="Connect a Compare or Curve fit tile and run it." />
  const cfg = cfgSource as PathwayMapConfig
  const ann = upstream.annotationMap ?? {}
  const body = (inner: ReactNode): ReactNode => (
    <div style={styles.chart}>
      <div style={styles.stack}>
        <StackBody>{inner}</StackBody>
      </div>
    </div>
  )
  const unmet = unmetRequirement('pathwayMap', cfg, factsOf(upstream))
  if (unmet) return body(<Empty text={unmet} />)
  const run = plotRun?.kind === 'enrich' ? plotRun : undefined
  if (!run) return body(<Empty text="No maps yet — re-run the plot." />)
  const carried = mapSources(ann)
  const source: MapSource =
    cfg.source && carried.includes(cfg.source) ? cfg.source : (carried[0] ?? 'kegg')
  const maps = source === 'kegg' ? run.kegg?.maps : run.reactome?.maps
  const error = source === 'kegg' ? run.keggError : run.reactomeError
  const sourcePick = {
    value: source,
    options: carried,
    label: (o: string) => SOURCE_NAME[o as MapSource],
    onChange: (s: string) =>
      patchConfig({ source: s as MapSource, map: undefined, process: undefined })
  }
  if (!maps)
    return body(
      // main's messages stand alone, the same for either source
      <Empty text={error ?? 'No maps yet — re-run the plot.'} />
    )
  const palette = paletteOf(cfg, 'fcObject')
  return body(
    <FacetedPlot numeric={numeric} rows={{ of: upstream.cmp }} facetSel={facetSel}>
      {(rows, facetKey) => (
        <Built
          name="pathwayMap"
          build={() => {
            const reads = geneReads(rows)
            return {
              reads,
              list: mapList({
                enrich: run.facets[facetKey]?.[`ora|${source}`],
                maps,
                reads,
                ann,
                column: columnOf(source),
                rollUp: source === 'reactome'
              })
            }
          }}
          deps={[rows, run, facetKey, maps, ann, source]}
        >
          {({ reads, list }) => {
            if (!list.picks.length)
              return <Empty text={`No ${SOURCE_NAME[source]} map holds a called gene here.`} />
            const props = {
              list,
              mapId: cfg.map,
              onPick: (id: string) => patchConfig({ map: id, process: undefined }),
              process: cfg.process,
              onProcess: (id: string) => patchConfig({ process: id }),
              source: sourcePick,
              // (a pick from the methods tried before ELK was kept: ELK's)
              layout:
                cfg.layout && cfg.layout !== 'source' ? ('auto' as const) : ('source' as const),
              onLayout: (l: 'source' | 'auto') => patchConfig({ layout: l }),
              reads,
              displayMap: upstream.displayMap,
              palette
            }
            return source === 'kegg' && run.kegg ? (
              <PathwayView org={run.kegg.org} {...props} />
            ) : (
              <ReactomeView {...props} />
            )
          }}
        </Built>
      )}
    </FacetedPlot>
  )
}
