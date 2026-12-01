/** The area under a plot's switches (styles.stack): it fills the rest of the tile, and the plot in
 *  it scrolls there — with the short fade on each cut-off edge — where it needs more room than
 *  the tile has, so the switches above never scroll away (ui/plot/PlotScroll). */
import type { ReactNode } from 'react'

import { PlotScroll } from '../../../ui/plot/PlotScroll'
import { styles } from './styles'

export function StackBody({ children }: { children: ReactNode }): ReactNode {
  return <PlotScroll style={styles.stackBody}>{children}</PlotScroll>
}
