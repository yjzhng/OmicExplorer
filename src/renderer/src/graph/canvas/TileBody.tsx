/** A tile's body — a plot group's cards, or a step's summary (its kind's Tile, else its hint) —
 *  with its error or note. Shared by the canvas tile and the form's plot step. */
import { useMemo } from 'react'
import { rowView } from '../../engine'
import { muted } from '../../nodes/kit/tile'
import { TILES } from '../../nodes/tiles'
import { StatusNote } from '../../ui/controls/StatusNote'
import { NODE_SPECS } from '../registry'
import { useGraph } from '../store'
import type { NodeData, NodeKind, PlotGroupConfig } from '../types'
import { body } from './graphNodeStyles'
import { GroupBody } from './GroupBody'

/** A tile's body: a group's add-plots menu and subcard stack, or any other step's summary, plus
 *  its error. Exported for the form workflow, whose plot step shows this same tile body. */
export function TileBody({
  id,
  data,
  accent,
  activeChild,
  foldable,
  hint
}: {
  id: string
  data: NodeData
  accent: string
  /** see GroupBody */
  activeChild?: string
  /** see GroupBody */
  foldable?: boolean
  /** shown in place of the step's description (the canvas's hover prompt); a group keeps its
   *  plot list */
  hint?: string
}) {
  const result = useGraph((s) => s.results[id])
  return (
    <div style={body}>
      {data.kind === 'plotGroup' ? (
        <GroupBody
          id={id}
          config={data.config as PlotGroupConfig}
          accent={accent}
          activeChild={activeChild}
          foldable={foldable}
        />
      ) : (
        // The hint overlays the description rather than replacing it, so the tile keeps its
        // height and nothing around it shifts on hover.
        <div style={{ position: 'relative' }}>
          <div style={hint ? { visibility: 'hidden' } : undefined}>
            <NodeSummary kind={data.kind} id={id} result={result} config={data.config} />
          </div>
          {hint && (
            // Over the hidden description (left-aligned, vertically centred), in the blue tip style.
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-start'
              }}
            >
              <StatusNote kind="info" inline>
                {hint}
              </StatusNote>
            </div>
          )}
        </div>
      )}
      {data.error && (
        <StatusNote kind="error" style={{ fontSize: 10, marginTop: 4 }}>
          {data.error}
        </StatusNote>
      )}
      {!data.error && data.note && (
        <StatusNote kind="warn" style={{ fontSize: 10, marginTop: 4 }}>
          {data.note}
        </StatusNote>
      )}
    </div>
  )
}

/** A Compare's / Contrast's significant-row count and a Contrast's value-row count, counted once per
 *  result (they're O(rows)) — remembered across the tile's mounts too: returning to the canvas
 *  would otherwise rebuild every large table (engine/columns/lazyRows.ts) just to count it again. */
const countsByResult = new WeakMap<object, { signfCount: number; valueRows: number }>()
function summaryCounts(
  result: ReturnType<typeof useGraph.getState>['results'][string] | undefined
): { signfCount: number; valueRows: number } {
  if (result?.kind !== 'compare' && result?.kind !== 'contrast')
    return { signfCount: 0, valueRows: 0 }
  const hit = countsByResult.get(result)
  if (hit) return hit
  let out: { signfCount: number; valueRows: number }
  // (read off the columns: no row built)
  if (result.kind === 'compare') {
    // (the 2×2s' calls — a two-way ANOVA's term rows would count each gene again per term)
    const v = rowView(result.cmp)
    const term = v.col('term')
    const sig = v.col('signf')
    let signf = 0
    for (let i = 0; i < v.n; i++) if (term(i) == null && sig(i)) signf++
    out = { signfCount: signf, valueRows: 0 }
  } else {
    // the sides' own value only — the other features are further views of the same genes
    const v = rowView(result.ctr)
    const feature = v.col('featureId')
    const sig = v.col('signf')
    let signf = 0
    let value = 0
    for (let i = 0; i < v.n; i++)
      if ((feature(i) ?? 'value') === 'value') {
        value++
        if (sig(i)) signf++
      }
    out = { signfCount: signf, valueRows: value }
  }
  countsByResult.set(result, out)
  return out
}

function NodeSummary({
  kind,
  id,
  result,
  config
}: {
  kind: NodeKind
  id: string
  result: ReturnType<typeof useGraph.getState>['results'][string] | undefined
  config: NodeData['config']
}) {
  // Significant-row count is O(rows); memoize on the result so it isn't recomputed on every
  // re-render of the tile (e.g. a hover toggle) — that stalled on large comparison tables.
  // (A Contrast's row count likewise: its value rows, counted once.)
  const { signfCount, valueRows } = useMemo(() => summaryCounts(result), [result])
  // a Load tile's files against what was converted / read (the store's checkLoad)
  const check = useGraph((s) => (kind === 'load' ? s.loadChecks[id] : undefined))
  // The kind's own summary (nodes/<kind>/Tile.tsx), else its spec's one-line hint.
  const tile = TILES[kind]
  if (tile) return tile({ kind, id, result, config, check, signfCount, valueRows })
  const hint = NODE_SPECS[kind].plot?.tileHint
  const text = typeof hint === 'function' ? hint(config) : hint
  return <div style={muted}>{text ?? 'Genes × samples. Select to view.'}</div>
}
