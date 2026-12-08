/** Bubble's settings by role (graph/config/roles.ts): a view of its Compare, so all look — what
 *  ranks the top genes and what size and colour show pick among the Compare's own values. */
import type { BubbleConfig } from '../../graph/config/genePlots'
import type { SettingRoles } from '../../graph/config/roles'

export const bubbleRoles: SettingRoles<BubbleConfig> = {
  fcPalette: 'look',
  topSplit: 'look',
  topUp: 'look',
  topDown: 'look',
  axis: 'look',
  effectColors: 'look',
  capEnabled: 'look',
  topGenes: 'look',
  rank: 'look',
  over: 'look',
  sizeBy: 'look',
  colorBy: 'look',
  sigPalette: 'look',
  outlineBy: 'look',
  outlineColor: 'look',
  asterisk: 'look',
  orient: 'look',
  quick: 'look',
  axes: 'look'
}
