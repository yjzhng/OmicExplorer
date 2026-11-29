/**
 * Canvas frames (Group) as React Flow nodes: each drawn behind its tiles, sized to wrap their boxes
 * (a nested frame's with its padding and label strip), in its group's layer, and shown selected
 * when its tiles are — or, during a drag-select, as soon as it or a tile in it is touched.
 */
import type { Node } from '@xyflow/react'
import type { FrameEdit } from '../graph/canvas/frameEdit'
import { FRAME_LABEL_H, FRAME_PAD, type FrameData } from '../graph/canvas/FrameNode'
import { outermostFrame, topFullFrames } from '../graph/canvas/frames'
import type { CanvasFrame, GraphNode } from '../graph/types'

/** The frames' nodes, from the LOCAL tile positions (so a frame follows its tiles live during a
 *  drag). `touchedFrames` is the drag-select's touched frames while one is under way, else null;
 *  `frameEdit` the group being edited, if any; `frameZ` each group's layer (frameLayers). */
export function buildFrameNodes(
  nodes: GraphNode[],
  frames: CanvasFrame[],
  touchedFrames: string[] | null,
  frameEdit: FrameEdit | null,
  frameZ: Map<string, number>
): Node<FrameData>[] {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const fById = new Map(frames.map((f) => [f.id, f]))
  // Selection is kept on tiles: a frame shows as selected when all its tiles are (outermost only).
  // During a drag-select, a group lights up as soon as it — or any tile in it — is touched:
  // the outermost group is what the drag will select.
  const shownSel = new Set(
    touchedFrames
      ? [...nodes.filter((n) => n.selected).map((n) => n.id), ...touchedFrames].flatMap(
          (id) => outermostFrame(frames, id) ?? (frames.some((f) => f.id === id) ? [id] : [])
        )
      : topFullFrames(frames, (id) => !!byId.get(id)?.selected)
  )
  type Box = { x0: number; y0: number; x1: number; y1: number }
  // A frame's box wraps its members' boxes — a tile's own, a nested frame's (with its padding
  // and label strip) — so frames nest visibly.
  const boxes = new Map<string, Box | null>()
  const boxOf = (id: string, seen: Set<string>): Box | null => {
    const f = fById.get(id)
    if (!f) {
      const n = byId.get(id)
      if (!n) return null
      return {
        x0: n.position.x,
        y0: n.position.y,
        x1: n.position.x + (n.measured?.width ?? 230),
        y1: n.position.y + (n.measured?.height ?? 120)
      }
    }
    if (boxes.has(id)) return boxes.get(id)!
    if (seen.has(id)) return null
    seen.add(id)
    const inner = f.members.map((m) => boxOf(m, seen)).filter((b): b is Box => !!b)
    const box = inner.length
      ? {
          x0: Math.min(...inner.map((b) => b.x0)) - FRAME_PAD,
          y0: Math.min(...inner.map((b) => b.y0)) - FRAME_PAD - FRAME_LABEL_H,
          x1: Math.max(...inner.map((b) => b.x1)) + FRAME_PAD,
          y1: Math.max(...inner.map((b) => b.y1)) + FRAME_PAD
        }
      : null
    boxes.set(id, box)
    return box
  }
  return frames.flatMap((f) => {
    const b = boxOf(f.id, new Set())
    if (!b) return []
    const width = b.x1 - b.x0
    const height = b.y1 - b.y0
    return [
      {
        id: f.id,
        type: 'frame',
        position: { x: b.x0, y: b.y0 },
        data: {
          label: f.label,
          width,
          height,
          edit: !frameEdit ? 'idle' : frameEdit.id === f.id ? 'editing' : 'other'
        },
        width,
        height,
        // Its size as measured, too: a node rebuilt without `measured` loses its handle bounds
        // until React Flow measures it again — and until then counts as inside every
        // drag-select, so each frame (rebuilt as the selection changes) was "touched" by all.
        measured: { width, height },
        // its group's layer (frameLayers): under its own tiles, a nested frame above its holder
        zIndex: frameZ.get(f.id),
        selected: shownSel.has(f.id),
        deletable: false
      }
    ]
  })
}
