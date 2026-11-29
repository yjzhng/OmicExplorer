/** A canvas tile's accent strip filling with its run's progress. */
import type { ReactNode } from 'react'
import { TILE_STRIP } from '../dialogs/NodeConfigPanel'
import { useGraph } from '../store'

/**
 * A tile's accent strip as its run's progress. Before a run (or out of date) the strip is faded —
 * the tile's own top border; while it runs a full-colour fill grows across it — the engine's
 * fraction where the run reports one (curve fits), else a segment sweeping along it; done, the
 * border itself is full colour, so nothing is drawn.
 */
export function ProgressStrip({
  id,
  accent,
  running,
  complete
}: {
  id: string
  accent: string
  running: boolean
  complete: boolean
}): ReactNode {
  const p = useGraph((s) => (running ? s.progress[id] : undefined))
  if (!running || complete) return null
  const frac = p && p.total > 0 ? Math.min(1, p.done / p.total) : null
  return (
    <div
      aria-hidden
      title={p ? `${p.stage}${frac != null ? ` · ${Math.round(frac * 100)}%` : ''}` : 'Running…'}
      style={{
        position: 'absolute',
        // over the top border (outside the padding box the card positions from)
        top: -TILE_STRIP,
        left: -1,
        right: -1,
        height: TILE_STRIP,
        overflow: 'hidden',
        borderTopLeftRadius: 8,
        borderTopRightRadius: 8,
        pointerEvents: 'none'
      }}
    >
      {frac != null ? (
        <div
          className="oe-strip-fill"
          style={{ width: `${frac * 100}%`, height: '100%', background: accent }}
        />
      ) : (
        <div
          className="oe-strip-sweep"
          style={{ width: '30%', height: '100%', background: accent }}
        />
      )}
    </div>
  )
}
