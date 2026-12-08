/** Recording on a result the run that made it (NodeResult.madeBy), and carrying the record through a
 *  change the result follows live. */
import type { ThresholdConfig } from '../../engine'
import type { NodeConfig, NodeResult } from '../types'
import type { RunStamp } from './types'

const appVersion = (): string | null =>
  typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : null

/** Stamp `r` (just made by a run) with the app, the time and the settings the run read. In place:
 *  the result is the run's own, so its identity (which the undo history keys on) is kept. */
export function stampRun(r: NodeResult | undefined, config: NodeConfig): void {
  if (!r) return
  const ran: RunStamp = { app: appVersion(), at: new Date().toISOString(), config }
  r.madeBy = ran
}

/** A Compare's record after its calls were redone under `threshold` (a dragged cutoff, an undo):
 *  the result now follows those cutoffs, so its record does too. */
export function rethresholded(
  ran: RunStamp | undefined,
  threshold: ThresholdConfig
): RunStamp | undefined {
  return ran && { ...ran, config: { ...ran.config, threshold } as NodeConfig }
}
