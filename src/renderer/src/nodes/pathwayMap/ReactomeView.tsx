/** One facet's Reactome pathway: Reactome's curated diagram, redrawn in the pathway map's style
 *  (reactomeFigure.ts), or laid out afresh like a KEGG map (reactomeGraph.ts, figure.ts), under the
 *  switch row (Pickers). A pathway without a diagram of its own opens its nearest ancestor's,
 *  itself lit as the process. Fetched ahead by the run, else when shown (main/reactomeMap), then
 *  cached. */
import { type ReactNode, useMemo } from 'react'

import { useElementSize } from '../../dashboard/useElementSize'
import { useUiTheme } from '../../ui/app/useUiTheme'
import { fcEnd, reactomeMapOf, useFetched } from './fetched'
import { pathFigure, type PathProcess } from './figure'
import { NO_COMPOUNDS, useAutoLayout } from './autoLayout'
import { MapChart } from './MapChart'
import { useMapZoom } from './zoom'
import { boxStripes, type Stripe } from './maps'
import type { MapViewProps } from './PathwayView'
import { ALL, Pickers } from './Pickers'
import { reactomeFigure } from './reactomeFigure'
import { reactomeGraph } from './reactomeGraph'

/** A node's stripes, read straight from its accessions. */
function stripesOf(
  nodes: { id: string; names: string[] }[],
  reads: MapViewProps['reads'],
  displayMap: MapViewProps['displayMap']
): Map<string, Stripe[]> {
  const self = Object.fromEntries(nodes.flatMap((n) => n.names).map((a) => [a, [a]]))
  return boxStripes(nodes, self, reads, displayMap)
}

export function ReactomeView({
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
}: MapViewProps): ReactNode {
  const mode = useUiTheme((s) => s.mode)
  // the map asked for (any of the catalogue's), else the first relevant one
  const id = (list.catalogue.find((m) => m.id === mapId) ?? list.picks[0])?.id
  const reply = useFetched(id ? `reactome|${id}` : null, () => reactomeMapOf(id!), list)
  const auto = layout !== 'source'
  const end = useMemo(() => fcEnd(reads), [reads])
  const { ref, width: boxW } = useElementSize<HTMLDivElement>()
  const W = boxW > 0 ? Math.floor(boxW / 20) * 20 : 0
  const processes = useMemo(
    () => (reply?.processes ?? []).filter((pr) => pr.reactions.length),
    [reply]
  )
  // unset: the pathway asked for, where it's drawn inside another's diagram
  const want = process ?? reply?.focus ?? ALL
  const focus = want !== ALL && processes.some((pr) => pr.id === want) ? want : null

  // Reactome's own diagram
  const stripes = useMemo(
    () =>
      reply?.nodes && !auto
        ? stripesOf(
            reply.nodes
              .filter((n) => n.kind === 'gene')
              .map((n) => ({ id: String(n.id), names: n.accs })),
            reads,
            displayMap
          )
        : new Map<string, Stripe[]>(),
    [reply, auto, reads, displayMap]
  )
  // laid out afresh
  const rg = useMemo(() => (reply?.nodes && auto ? reactomeGraph(reply) : null), [reply, auto])
  const { layout: laid, error: layoutError } = useAutoLayout(rg?.graph ?? null, NO_COMPOUNDS, W)
  const autoStripes = useMemo(
    () =>
      rg
        ? stripesOf(
            rg.graph.nodes.filter((n) => n.kind === 'gene'),
            reads,
            displayMap
          )
        : new Map<string, Stripe[]>(),
    [rg, reads, displayMap]
  )
  // each subpathway as the graph's nodes: its reactions and everything in them
  const autoProcesses = useMemo((): (PathProcess & { id: string })[] => {
    if (!rg || !reply?.reactions) return []
    const byRid = new Map(reply.reactions.map((r) => [r.rid, r]))
    return processes.map((pr) => {
      const nodes = new Set<string>()
      for (const rid of pr.reactions) {
        const r = byRid.get(rid)
        if (!r) continue
        nodes.add(`rx:${rid}`)
        for (const n of [
          ...r.inputs,
          ...r.outputs,
          ...r.catalysts,
          ...r.activators,
          ...r.inhibitors
        ]) {
          const g = rg.nodeOf.get(n)
          if (g) nodes.add(g)
        }
      }
      return { id: pr.id, name: pr.name, genes: new Set<string>(), nodes }
    })
  }, [rg, reply, processes])

  const [zoom, setZoom] = useMapZoom(id ? `${id}|${layout}` : null)
  const fig = useMemo(() => {
    if (!reply?.nodes || !W) return null
    if (!auto) return reactomeFigure({ reply, stripes, palette, end, mode, boxW: W, focus })
    if (!rg || !laid) return null
    return pathFigure({
      graph: rg.graph,
      layout: laid,
      stripes: autoStripes,
      compounds: {},
      palette,
      end,
      mode,
      processes: autoProcesses,
      focus: autoProcesses.find((pr) => pr.id === focus) ?? null
    })
  }, [reply, W, auto, stripes, palette, end, mode, focus, rg, laid, autoStripes, autoProcesses])
  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: '100%', height: '100%' }}>
      <Pickers
        source={source}
        list={list}
        mapId={id}
        onPick={onPick}
        processes={processes}
        process={focus}
        onProcess={onProcess}
        layout={onLayout ? { value: layout, own: 'Reactome', onChange: onLayout } : undefined}
        byNames
      />
      <div ref={ref} style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        <MapChart
          fig={fig}
          zoom={zoom}
          onZoom={setZoom}
          waiting={
            !reply
              ? 'Fetching the diagram from Reactome…'
              : rg && W && !laid && !layoutError
                ? 'Laying out…'
                : undefined
          }
          error={reply?.error}
          empty={
            reply?.nodes && !reply.nodes.length
              ? 'Nothing drawn in this diagram.'
              : layoutError
                ? `Couldn’t lay out the diagram: ${layoutError}`
                : undefined
          }
        />
      </div>
    </div>
  )
}
