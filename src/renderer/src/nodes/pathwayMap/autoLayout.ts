/** A pathway map laid out afresh, by ELK (elk.ts) — asynchronous, so held in state until its
 *  promise settles. */
import { useEffect, useState } from 'react'

import { elkLayout } from './elk'
import { finishLayout, LAYOUT_GAPS, layoutRoom, type PathLayout, prepareLayout } from './figure'
import type { PathGraph } from './graph'

/** No compound names (Reactome's graph carries its own), one object so a layout isn't redone. */
export const NO_COMPOUNDS: Record<string, string> = {}

export async function layoutAuto(
  graph: PathGraph,
  compounds: Record<string, string>,
  boxW: number
): Promise<PathLayout> {
  const prep = prepareLayout(graph, compounds)
  const laid = await elkLayout(prep.nodes, prep.edges, {
    ...LAYOUT_GAPS,
    rowWidth: layoutRoom(boxW)
  })
  return finishLayout(prep, laid, boxW)
}

/** The layout of `graph` (null while there's no graph or width, or it's coming), or why it
 *  failed. */
export function useAutoLayout(
  graph: PathGraph | null,
  compounds: Record<string, string>,
  boxW: number
): { layout: PathLayout | null; error?: string } {
  const [done, setDone] = useState<{
    graph: PathGraph
    boxW: number
    layout: PathLayout | null
    error?: string
  } | null>(null)
  useEffect(() => {
    if (!graph || !boxW) return
    let live = true
    void layoutAuto(graph, compounds, boxW).then(
      (layout) => live && setDone({ graph, boxW, layout }),
      (e: unknown) =>
        live &&
        setDone({ graph, boxW, layout: null, error: e instanceof Error ? e.message : String(e) })
    )
    return () => {
      live = false
    }
  }, [graph, compounds, boxW])
  return done && done.graph === graph && done.boxW === boxW
    ? { layout: done.layout, error: done.error }
    : { layout: null }
}
