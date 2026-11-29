/** A step tile's static face, for the User guide's drawings of workflow steps. */
import type { ReactNode } from 'react'
import { muted } from '../../nodes/kit/tile'
import { accentOf, CATEGORIES, categoryOf, NODE_SPECS } from '../registry'
import { plotStatusInfo, StatusDot } from './StatusDot'
import { nameChip, tileNameText } from './tileNameStyles'
import type { NodeKind } from '../types'
import { body, card, catTag, header, headerRight, titleWrap } from './graphNodeStyles'

/** A step tile's face as the canvas draws it — category, name, a finished status and a line of
 *  description — without the canvas around it (no handles, run control or live state). The User
 *  guide draws workflow steps with it. */
export function TileFace({ kind, text }: { kind: NodeKind; text?: string }): ReactNode {
  const category = categoryOf(kind)
  const accent = accentOf(category)
  return (
    <div style={{ ...card, borderTopColor: accent }}>
      <div style={header}>
        <span style={titleWrap}>
          <span style={{ ...catTag, color: accent }}>{CATEGORIES[category].label}</span>
          <span style={{ ...tileNameText, ...nameChip }}>{NODE_SPECS[kind].label}</span>
        </span>
        <div style={headerRight}>
          <StatusDot {...plotStatusInfo('done', undefined, null)} />
        </div>
      </div>
      {text && (
        <div style={body}>
          <div style={muted}>{text}</div>
        </div>
      )}
    </div>
  )
}
