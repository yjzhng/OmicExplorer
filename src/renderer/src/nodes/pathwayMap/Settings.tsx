import type { ReactNode } from 'react'
import type { PathwayMapConfig } from '../../graph/config/enrich'
import { ColourRows } from '../kit/settings/colourSections'
import { PlotSections } from '../kit/settings/plotSections'
import { type PlotSettingsProps } from '../settings'

/** Its settings panel (nodes/settings.ts): the fold-change palette the boxes are coloured on. */
export function Settings({ config, ...props }: PlotSettingsProps): ReactNode {
  return <PlotSections colours={<ColourRows config={config as PathwayMapConfig} {...props} />} />
}
