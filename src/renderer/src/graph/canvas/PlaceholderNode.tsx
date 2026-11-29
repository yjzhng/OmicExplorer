/** The placeholder tile dropped on the canvas before a step is picked: the step picker itself,
 *  with a guide beside it for a workflow's first step. */
import { Handle, type Node, type NodeProps, Position } from '@xyflow/react'
import { type CSSProperties, useState } from 'react'
import { UI } from '../../ui/app/theme'
import { useGraph } from '../store'
import { TilePicker } from './TilePicker'
import { isStep, type NodeCategory, type PlaceholderData } from '../types'
import { useUpstreamFacts } from '../run/useUpstreamFacts'
import { handleStyle } from './graphNodeStyles'

/** Transient tile shown between drop and op selection — the type picker *is* the tile,
 *  so there is a single surface at the drop point (not a separate floating menu). */
export function PlaceholderNode({ id, data }: NodeProps<Node<PlaceholderData>>) {
  const resolvePlaceholder = useGraph((s) => s.resolvePlaceholder)
  // Gate plot options by what the upstream data actually carries (see requirements.ts), reading
  // through a stale upstream to the Clean data tile's declared conditions.
  const facts = useUpstreamFacts(data.source ?? undefined)
  // The workflow's first step: a guide beside the picker, as the canvas's own prompts guide the
  // data folder and ＋ New step before it — part of the tile, so it goes wherever the tile was put.
  const first = useGraph((s) => !s.nodes.some(isStep))
  const [stage, setStage] = useState<NodeCategory | null>(null)
  return (
    <div style={{ position: 'relative' }}>
      <Handle type="target" position={Position.Left} style={handleStyle} />
      <TilePicker
        ops={data.ops}
        header="New step"
        upstream={data.source ? facts : undefined}
        onPick={(picks) => resolvePlaceholder(id, picks)}
        onStage={setStage}
      />
      {first && (
        <div style={pickHint}>
          <span style={pickHintArrow}>←</span>
          <span>
            <span style={pickHintTitle}>
              {stage ? 'Choose the step' : 'Choose one type of analysis step'}
            </span>
            <span style={pickHintText}>
              {stage
                ? 'Each is described in its row; ‹ goes back to the types.'
                : 'Data brings files in, Processing analyses them, Visualisation plots the results.'}
            </span>
          </span>
        </div>
      )}
    </div>
  )
}

// The first-step guide: to the right of the picker, its arrow at the list's first rows; drawn
// like the canvas's other prompts (bold title, muted line, accent arrow), and not clickable.
const pickHint: CSSProperties = {
  position: 'absolute',
  left: '100%',
  top: 44,
  marginLeft: 14,
  width: 240,
  display: 'flex',
  gap: 8,
  alignItems: 'flex-start',
  pointerEvents: 'none'
}
const pickHintArrow: CSSProperties = {
  fontSize: 20,
  lineHeight: 1,
  color: UI.accent,
  fontWeight: 700
}
const pickHintTitle: CSSProperties = {
  display: 'block',
  fontSize: 15,
  fontWeight: 700,
  color: UI.text,
  marginBottom: 4
}
const pickHintText: CSSProperties = {
  display: 'block',
  fontSize: 12,
  color: UI.textMuted,
  lineHeight: 1.5
}
