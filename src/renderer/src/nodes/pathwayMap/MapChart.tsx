/** The pathway map's chart (KEGG's or Reactome's), in its scrolling box; pinch to zoom (zoom.ts),
 *  hover a box to light it and what it's joined to (hoverDim.ts). */
import { type ReactNode, useCallback, useState } from 'react'

import { PlotlyChart } from '../../ui/plot/PlotlyChart'
import { PlotScroll } from '../../ui/plot/PlotScroll'
import { Empty } from '../kit/views/common'
import type { PathFigure } from './figure'
import { useHoverDim } from './hoverDim'
import { usePinchZoom, useTooltipsUnscaled, zoomBoxes } from './zoom'

/** The scaled map's room in the scroll box: the box's size at least (a smaller map centred in it),
 *  the map's past it (scrolling). The scroll box is the map's offset parent (zoom.ts reads it). */
const CENTRED = {
  width: 'max-content',
  height: 'max-content',
  minWidth: '100%',
  minHeight: '100%',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center'
} as const

/** The map's chart, scrolling past its size; or why there's none. */
export function MapChart({
  fig,
  zoom = 1,
  onZoom,
  waiting,
  error,
  empty
}: {
  fig: PathFigure | null
  /** the zoom the map's shown at (a scale of its drawing), and where a pinch asks for another */
  zoom?: number
  onZoom?: (z: number) => void
  /** what's said while the map's being fetched; unset = it's here */
  waiting?: string
  error?: string
  empty?: string
}): ReactNode {
  const pinIdsOf = useCallback((k: string) => fig?.genesOf.get(k) ?? null, [fig])
  // the scroll box (PlotScroll's inner one), once it's mounted
  const [outer, setOuter] = useState<HTMLDivElement | null>(null)
  const w = fig?.width ?? 0
  const h = fig?.height ?? 0
  const boxRef = usePinchZoom(outer?.firstElementChild as HTMLElement | null, w, h, zoom, onZoom)
  useTooltipsUnscaled(boxRef, zoom, fig)
  useHoverDim(boxRef, fig)
  const boxes = zoomBoxes(w, h, zoom)
  if (waiting) return <Empty text={waiting} />
  // main's messages say what went wrong and what to do (offline, timed out, server down)
  if (error) return <Empty text={error} />
  if (empty) return <Empty text={empty} />
  return (
    <PlotScroll ref={setOuter} style={{ flex: 1 }}>
      {fig && (
        <div style={CENTRED}>
          <div ref={boxRef} style={{ ...boxes.outer, flex: 'none' }}>
            <div style={boxes.inner}>
              <PlotlyChart
                data={fig.data}
                layout={fig.layout}
                emptyNote={false}
                pinIdsOf={pinIdsOf}
                controls="none"
              />
            </div>
          </div>
        </div>
      )}
    </PlotScroll>
  )
}
