/** The interactive import's styles: one table, merged from its sections (styling/) — the window's
 *  frame, then each step's own. */
import type { CSSProperties } from 'react'
import { frameStyles } from './styling/frame'
import { conditionStyles } from './styling/conditions'
import { filterStyles } from './styling/filtering'
import { columnStyles } from './styling/columns'
import { metadataStyles } from './styling/metadata'
import { tableStyles } from './styling/tables'

export const styles: Record<string, CSSProperties> = {
  ...frameStyles,
  ...conditionStyles,
  ...filterStyles,
  ...columnStyles,
  ...metadataStyles,
  ...tableStyles
}
