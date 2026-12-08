/** The project's methods summary: the settings that change what a step computes (thresholds,
 *  statistics, normalisation, clean-up…), never its look (colours, highlighted genes…), written
 *  for a methods section to cite. */
import type { NodeConfig } from '../types'

/** One setting as a methods section states it: under its section, by name, the value it takes —
 *  a default it was left at included, spelled out. */
export interface MethodRow {
  section: string
  parameter: string
  value: string
}

/** One of a step's wired inputs, as the methods summary names it (in wiring order — the order a
 *  step that picks among its inputs, such as a Contrast, falls back to). */
export interface MethodsInput {
  id: string
  name: string
}

/** The run behind a result: the app version, when it ran, and the settings it ran under (a live
 *  change the result follows, such as a Compare's cutoffs, updates them). */
export interface RunStamp {
  app: string | null
  /** ISO time */
  at: string
  config: NodeConfig
}
