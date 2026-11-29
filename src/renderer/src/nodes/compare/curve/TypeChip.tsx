/** The Filter's variable-type chip beside each condition's name: categorical, or a numeric
 *  condition's scale (log / lin) with a menu to override the detected one. */
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  type AxisScale,
  type ConditionKey,
  isNumericCond,
  type NumericConds
} from '../../../engine'
import { UI } from '../../../ui/app/theme'
import { POPOVER_PROPS, usePopover } from '../../../ui/controls/usePopover'
import { scaleOf } from '../../../graph/models/curveModel'
import { styles } from './styles'

/** A condition's variable type, beside its name in the Filter: "cat" (categorical — fixed, set at
 *  import) or, for a numeric one, its scale — "log" / "lin" — detected from its kept
 *  levels' spacing (scaleOf), and a dropdown to override it. A surface fits log on both axes, so
 *  there the scale is shown but can't be changed. */
export function TypeChip({
  numeric,
  cond,
  levels,
  set,
  surface,
  onSet
}: {
  /** the dataset's numeric conditions (its schema) */
  numeric: NumericConds
  cond: ConditionKey
  levels: string[]
  set: AxisScale | undefined
  surface: boolean
  /** the scale picked (undefined: back to the detected one) */
  onSet: (v: AxisScale | undefined) => void
}): ReactNode {
  const { open, setOpen, toggle, rect, btnRef, menuRef } = usePopover()
  if (!isNumericCond(cond, numeric))
    return (
      <span style={styles.typeChip} title="Categorical: its values are labels, not a scale">
        cat
      </span>
    )
  const { scale, guess } = scaleOf(levels, set)
  const shown: AxisScale = surface ? 'log' : scale
  const label = (v: AxisScale): string => (v === 'log' ? 'log' : 'lin')
  const note = surface
    ? 'A dose × time surface fits log on both axes.'
    : guess.scale
      ? `Detected ${guess.scale}: ${guess.why}.`
      : `Can't tell (${guess.why}): linear unless set.`
  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={toggle}
        disabled={surface}
        title={`Numeric, on a ${shown} scale. ${note}${set ? ' Set here.' : ''}`}
        style={{
          ...styles.typeChip,
          cursor: surface ? 'default' : 'pointer',
          ...(set ? { color: UI.text, borderColor: UI.accent } : null)
        }}
      >
        {label(shown)} ▾
      </button>
      {open &&
        rect &&
        createPortal(
          <div
            ref={menuRef}
            {...POPOVER_PROPS}
            style={{ ...styles.typeMenu, left: rect.left, top: rect.bottom + 4 }}
          >
            {(['log', 'linear'] as const).map((v) => (
              <button
                key={v}
                type="button"
                style={{ ...styles.typeItem, ...(v === scale ? { fontWeight: 700 } : null) }}
                onClick={() => {
                  // back on the detected scale: no override, so it keeps following the data
                  onSet(v === (guess.scale ?? 'linear') ? undefined : v)
                  setOpen(false)
                }}
              >
                {label(v)}
                {v === guess.scale ? ' (detected)' : ''}
              </button>
            ))}
            <div style={styles.typeNote}>{note}</div>
          </div>,
          document.body
        )}
    </>
  )
}
