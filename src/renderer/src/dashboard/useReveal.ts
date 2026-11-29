/** A tile's place in the global reveal queue (renderQueue), shared by the tile's deferred first
 *  mount and its paced take-up of new selections / results. */
import { useCallback, useEffect, useRef } from 'react'
import type { DrawTracker } from '../ui/plot/tileDraw'
import { enqueueReveal, type Reveal } from './renderQueue'

/** One tile's place in the reveal queue: enqueue `run` (dropped if the caller's deps change
 *  before its turn — return the result as the effect's cleanup). A new enqueue, or the tile
 *  unmounting, cancels the previous one outright, releasing the queue if it was waiting on this
 *  tile's draw. The queue's `done` goes to the tile's draw tracker. */
export function useReveal(draw: DrawTracker): (run: () => void, urgent: boolean) => () => void {
  const last = useRef<Reveal | null>(null)
  useEffect(
    () => () => {
      last.current?.cancel()
      last.current = null
    },
    []
  )
  return useCallback(
    (run, urgent) => {
      last.current?.cancel()
      const r = enqueueReveal((done) => {
        draw.arm(done)
        run()
      }, urgent)
      last.current = r
      return () => r.drop()
    },
    [draw]
  )
}
