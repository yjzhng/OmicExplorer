/** A tile body's first mount, paced through the reveal queue behind a buffering spinner. */
import { type ReactNode, useEffect, useState } from 'react'
import { type DrawTracker, TileDrawContext } from '../ui/plot/tileDraw'
import { Spinner } from '../ui/controls/Spinner'
import { useReveal } from './useReveal'

/** Paint a buffering spinner, then reveal `children` via the global reveal queue (one tile at a
 *  time, the next only once this one has drawn). Building a tile's plot data is synchronous and
 *  can block for a while (clustering, correlation, big pivots); deferring lets the spinner show first, and pacing reveals through
 *  the queue keeps the app responsive when many heavy tiles mount at once (tab/project switch)
 *  instead of freezing while they all build in the same frame. `urgent` (on screen) goes ahead of
 *  the rest, which build in the background after; a waiting tile that comes into view moves to
 *  the front. Remounts show the spinner again. */
export function DeferredMount({
  children,
  urgent,
  draw
}: {
  children: ReactNode
  urgent: boolean
  draw: DrawTracker
}): ReactNode {
  const [show, setShow] = useState(false)
  const reveal = useReveal(draw)
  useEffect(() => {
    if (show) return
    return reveal(() => setShow(true), urgent)
  }, [show, urgent, reveal])
  // Shown: the charts inside have started their first draws (child effects run first).
  useEffect(() => {
    if (show) draw.committed()
  }, [show, draw])
  return show ? (
    <TileDrawContext.Provider value={draw}>{children}</TileDrawContext.Provider>
  ) : (
    <Spinner />
  )
}
