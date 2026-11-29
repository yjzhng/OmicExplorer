/**
 * The Curve fit window's Context rows: the conditions other than the axes, one row of value chips
 * each — every combination of their values gets its own curve, and clicking a value leaves its
 * curves out. A value with no curve (only in the baseline, or one axis level) is disabled, with why.
 */
import { type ReactNode, useMemo } from 'react'

import { type ConditionKey, condLabel, type NumericConds, type StandardRow } from '../../../engine'
import { Field } from '../../../ui/controls/Field'
import { cv, valuesOf } from '../../../graph/models/compareModel'
import { ValChip } from '../../../graph/dialogs/condRows'
import type { CurveModelOut, CurveState } from '../../../graph/models/curveModel'
import { chipWidth } from './chipWidth'
import { styles } from './styles'

export function ContextRows({
  m,
  used,
  numeric,
  dropped,
  edit
}: {
  m: CurveModelOut
  /** the samples some curve uses */
  used: Set<StandardRow>
  numeric: NumericConds
  /** the values left out, per condition */
  dropped: CurveState['drop']
  edit: (f: (s: CurveState) => void) => void
}): ReactNode {
  // the Context chips' one width, the longest label's measured in the chip font
  const ctxW = useMemo(
    () => chipWidth(m.ctxConds.flatMap((c) => valuesOf(m.rows, c, numeric))),
    [m, numeric]
  )
  const ctxRow = (c: ConditionKey): ReactNode => {
    const vs = valuesOf(m.rows, c, numeric)
    const drop = new Set(dropped[c] ?? [])
    return (
      <Field layout="grid" key={c} label={condLabel(c)}>
        {vs.length < 2 ? (
          <span style={styles.single}>{vs[0]}</span>
        ) : (
          <span style={styles.chips}>
            {vs.map((v) => {
              const mine = m.rows.filter((r) => cv(r, c) === v)
              const why =
                !m.picked || drop.has(v)
                  ? null
                  : mine.every(m.isBase)
                    ? `${v} is only in the baseline: no curve`
                    : !mine.some((r) => used.has(r))
                      ? `${v} has one ${condLabel(m.refAx)} level only here: no curve`
                      : null
              return (
                <ValChip
                  key={v}
                  label={v}
                  // struck through only when left out; a value with no curve is just disabled
                  look={drop.has(v) ? 'out' : why ? 'plain' : 'matched'}
                  width={ctxW}
                  disabled={!!why}
                  title={
                    why ??
                    (drop.has(v)
                      ? 'Left out. Click to include'
                      : 'Matched. Click to leave its curves out')
                  }
                  onClick={
                    why
                      ? undefined
                      : () =>
                          edit(
                            (s) =>
                              void (s.drop[c] = drop.has(v)
                                ? [...drop].filter((x) => x !== v)
                                : [...drop, v])
                          )
                  }
                />
              )
            })}
          </span>
        )}
      </Field>
    )
  }
  return <>{m.ctxConds.map(ctxRow)}</>
}
