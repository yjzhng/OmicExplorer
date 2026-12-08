/** What the bar tiles (off Clean data, off a Contrast) share: their look and value ranges. */
import { useMemo } from 'react'
import { numericOf, type StandardizeResult } from '../../engine'
import { barColoring, primaryColorLevels } from '../../graph/config/coloring'
import type { BarConfig } from '../../graph/config/genePlots'
import { useAppSettings, useRolePalette } from '../../ui/app/useAppSettings'
import { colorerArgs } from '../../ui/color/condColor'
import { type ValueRange } from '../../ui/color/colormap'
import { CATEGORICAL_SCHEMES, toCategoricalId } from '../../ui/color/palettes'
import { stdValueRange } from '../kit/views/helpers'
import type { ReplicateLook } from './GeneBarView'

/** A bar tile's look off its config and data: its palettes, the conditions its bars colour by and
 *  the replicate dots. No Clean data (a Contrast's sides): no colour by condition. */
export function useBarLook(config: BarConfig, std: StandardizeResult | undefined) {
  // Its categorical palette: the plot's own, else the global one; colour by value on the
  // data-values role.
  const globalCat = useAppSettings((s) => s.categorical)
  const categorical = CATEGORICAL_SCHEMES[toCategoricalId(config.categorical) ?? globalCat]
  const valuePalette = useRolePalette('data')
  // Colour by condition: the colour conditions (every combination its own colour) and the fade.
  const numeric = numericOf(std)
  const { colorCats, colorNum } = std
    ? colorerArgs(
        barColoring(config, std.activeConditions, primaryColorLevels(std), numeric),
        numeric
      )
    : { colorCats: [], colorNum: undefined }
  const { replicates, repSize, repOpacity, repColor, repJitter } = config
  const look = useMemo(
    (): ReplicateLook => ({
      show: !!replicates,
      size: repSize ?? 6,
      opacity: repOpacity ?? 0.6,
      color: repColor ?? 'auto',
      jitter: repJitter ?? true
    }),
    [replicates, repSize, repOpacity, repColor, repJitter]
  )
  return { categorical, valuePalette, colorCats, colorNum, look }
}

/** A bar tile's value ranges over its Clean data: the colour scale's, and the global axis — from
 *  0, as bars are, with headroom for the error bars — so paging genes keeps one scale. Never a log
 *  axis of its own: the values already are on the scale Clean data presents them on. */
export function useBarRange(std: StandardizeResult): {
  range: ValueRange
  globalRange: [number, number] | undefined
} {
  // (the scan of every value kept by the result: stdValueRange)
  const range = useMemo(() => ({ ...stdValueRange(std), log: false }), [std])
  const globalRange = useMemo((): [number, number] | undefined => {
    const { min, max } = range
    if (!Number.isFinite(min) || !Number.isFinite(max)) return undefined
    const lo = Math.min(0, min)
    const hi = Math.max(0, max)
    const pad = (hi - lo) * 0.08 || 1
    return [lo < 0 ? lo - pad : 0, hi + pad]
  }, [range])
  return { range, globalRange }
}
