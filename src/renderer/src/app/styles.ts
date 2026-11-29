/**
 * The app shell's style table, one object for every importer: the top bar, the home page, the
 * pipeline canvas and the Settings dialog each keep their own section file, merged here.
 */
import type { CSSProperties } from 'react'
import { canvasStyles } from './stylesCanvas'
import { homeStyles } from './stylesHome'
import { settingsStyles } from './stylesSettings'
import { topBarStyles } from './stylesTopBar'

export const styles: Record<string, CSSProperties> = {
  ...topBarStyles,
  ...homeStyles,
  ...canvasStyles,
  ...settingsStyles
}
