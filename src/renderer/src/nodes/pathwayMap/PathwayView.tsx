/** One facet's KEGG map: KEGG's topology only, laid out and drawn afresh (figure.ts), under the
 *  switch row (Pickers). Hovering a box lists its genes and processes; a click selects them, in
 *  every plot. The map and its processes are fetched when first shown (main/keggMap), then
 *  cached. */
import { type ReactNode, useMemo } from 'react'

import { useElementSize } from '../../dashboard/useElementSize'
import { useUiTheme } from '../../ui/app/useUiTheme'
import type { PaletteRef } from '../../ui/color/palettes'
import { pathFigure, type PathProcess } from './figure'
import { placeKegg } from './placed'
import { buildGraph } from './graph'
import { parseKgml } from './kgml'
import { boxStripes, type GeneRead, type MapList, type Stripe } from './maps'
import { ALL, Pickers } from './Pickers'
import { fcEnd, keggMapOf, keggProcessesOf, useFetched } from './fetched'
import { MapChart } from './MapChart'
import { NO_COMPOUNDS, useAutoLayout } from './autoLayout'
import { useMapZoom } from './zoom'

export interface MapViewProps {
  list: MapList
  /** the map asked for; not among the list's = its first */
  mapId: string | undefined
  onPick: (id: string) => void
  /** the process lit, by its id; ALL = none; unset = the source's default (none, or the pathway
   *  asked for where it's drawn inside another's diagram) */
  process: string | undefined
  onProcess: (id: string) => void
  source?: Parameters<typeof Pickers>[0]['source']
  /** on the source's own coordinates ('source', unset) or laid out afresh ('auto') */
  layout?: 'source' | 'auto'
  onLayout?: (v: 'source' | 'auto') => void
  reads: Map<string, GeneRead>
  displayMap?: Record<string, string>
  palette: PaletteRef
}

export function PathwayView({
  org,
  list,
  mapId,
  onPick,
  process,
  onProcess,
  source,
  layout = 'source',
  onLayout,
  reads,
  displayMap,
  palette
}: MapViewProps & { org: string }): ReactNode {
  const mode = useUiTheme((s) => s.mode)
  // the map asked for (any of the catalogue's), else the first relevant one
  const id = (list.catalogue.find((m) => m.id === mapId) ?? list.picks[0])?.id
  const reply = useFetched(id ? `kegg|${org}|${id}` : null, () => keggMapOf(org, id!), list)
  const procs = useFetched(id ? `keggp|${org}|${id}` : null, () => keggProcessesOf(org, id!), list)
  const kgml = useMemo(() => (reply?.kgml ? parseKgml(reply.kgml) : null), [reply])
  // the width the map's fitted to (or, laid out afresh, its parts packed into rows of), in 20px
  // steps
  const { ref, width: boxW } = useElementSize<HTMLDivElement>()
  const W = boxW > 0 ? Math.floor(boxW / 20) * 20 : 0
  // KEGG's coordinates: the graph and its places together; laid out afresh: its graph (each
  // molecule once), then the layout
  const placed = useMemo(
    () => (kgml && W && layout === 'source' ? placeKegg(kgml, reply?.compounds ?? {}, W) : null),
    [kgml, reply, W, layout]
  )
  const fresh = layout !== 'source'
  const merged = useMemo(() => (kgml && fresh ? buildGraph(kgml) : null), [kgml, fresh])
  const graph = placed?.graph ?? merged
  const stripes = useMemo(
    () =>
      graph && reply?.uniprot
        ? boxStripes(graph.nodes, reply.uniprot, reads, displayMap)
        : new Map<string, Stripe[]>(),
    [graph, reply, reads, displayMap]
  )
  const end = useMemo(() => fcEnd(reads), [reads])
  const { layout: auto, error: layoutError } = useAutoLayout(
    merged,
    reply?.compounds ?? NO_COMPOUNDS,
    W
  )
  const laidOut = placed?.layout ?? auto
  const [zoom, setZoom] = useMapZoom(id ? `${id}|${layout}` : null)
  // the processes with a gene drawn here, and the one lit
  const shown = useMemo((): (PathProcess & { id: string })[] => {
    const drawn = new Set(graph?.nodes.flatMap((n) => n.names) ?? [])
    return (procs?.processes ?? [])
      .map((pr) => ({ id: pr.id, name: pr.name, genes: new Set(pr.genes) }))
      .filter((pr) => [...pr.genes].some((g) => drawn.has(g)))
  }, [procs, graph])
  const focus = process && process !== ALL ? (shown.find((pr) => pr.id === process) ?? null) : null
  const fig = useMemo(
    () =>
      graph && laidOut
        ? pathFigure({
            graph,
            layout: laidOut,
            stripes,
            compounds: reply?.compounds ?? {},
            palette,
            end,
            mode,
            processes: shown,
            focus
          })
        : null,
    [graph, laidOut, stripes, reply, palette, end, mode, shown, focus]
  )
  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: '100%', height: '100%' }}>
      <Pickers
        source={source}
        list={list}
        mapId={id}
        onPick={onPick}
        processes={shown}
        process={focus?.id ?? null}
        onProcess={onProcess}
        layout={onLayout ? { value: layout, own: 'KEGG', onChange: onLayout } : undefined}
      />
      <div ref={ref} style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <MapChart
          fig={fig}
          zoom={zoom}
          onZoom={setZoom}
          waiting={
            !reply
              ? 'Fetching the map from KEGG…'
              : graph && W && !laidOut && !layoutError
                ? 'Laying out…'
                : undefined
          }
          error={reply?.error}
          empty={
            graph && !graph.nodes.length
              ? 'Nothing drawn on this map.'
              : layoutError
                ? `Couldn’t lay out the map: ${layoutError}`
                : undefined
          }
        />
      </div>
    </div>
  )
}
