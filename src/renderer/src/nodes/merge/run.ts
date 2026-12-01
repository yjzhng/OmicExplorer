/** Merge's run: pool every upstream Clean data into one dataset. */
import type { MergeConfig } from '../../graph/types'
import { engine } from '../../engine/client'
import type { StepRunContext } from '../runContext'
import { mergeConditionError, mergeInputs, mergeModeOf } from './inputs'
import { DEFAULT_MERGE_CONDITION } from './spec'

export async function run(ctx: StepRunContext): Promise<void> {
  const { id, node, state, get, set, setStatus } = ctx
  const cfg = node.data.config as MergeConfig
  // Pool every upstream Clean data (or Merge — it emits the same result kind) into one
  // dataset, so downstream tiles see the datasets as a single experiment. Genes are matched
  // across inputs by uniqID.
  const ins = mergeInputs(cfg, state.upstreamIds(id), state.nodes, state.results).filter(
    (x) => x.std
  )
  if (ins.length === 0) {
    setStatus('error', 'Connect and run two or more Clean data tiles upstream.')
    return
  }
  // compile: each input's samples take its value of the named condition; pool: pooled as
  // replicates (the inputs still recorded as `sources`, for an older project's batches)
  const compile = mergeModeOf(cfg) === 'compile'
  const condition = compile ? (cfg.condition ?? DEFAULT_MERGE_CONDITION).trim() : undefined
  if (compile) {
    const err = mergeConditionError(condition!, ins)
    if (err) {
      setStatus('error', err)
      return
    }
  }
  setStatus('running')
  // pooled in the worker (a single input pooled passes straight through)
  const std =
    ins.length === 1 && !condition
      ? ins[0].std!
      : await engine.combine(
          ins.map((x) => x.std!),
          ins.map((x) => x.value),
          condition
        )
  if (get().nodes.find((n) => n.id === id)?.data.status !== 'running') return // cancelled
  set((s) => ({ results: { ...s.results, [id]: { kind: 'standardize', std } } }))
  setStatus('done')
  get().invalidateDownstream(id)
}
