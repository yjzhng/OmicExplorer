/**
 * The Curve fit window's Filter section: each condition's values kept for the fit (the rest are
 * left out of the baseline grid, the curves and the preview), with its variable type — and a
 * numeric condition's scale — beside its name.
 */
import type { ReactNode } from 'react'

import { condLabel, type NumericConds, type StandardRow } from '../../../engine'
import { Field } from '../../../ui/controls/Field'
import { ValueMultiSelect } from '../../../ui/controls/ValueMultiSelect'
import { valuesOf } from '../../../graph/models/compareModel'
import { Section } from '../../../graph/dialogs/condRows'
import type { CurveModelOut, CurveState } from '../../../graph/models/curveModel'
import { TypeChip } from './TypeChip'
import { styles } from './styles'

export function FilterSection({
  m,
  samples,
  numeric,
  state,
  edit
}: {
  m: CurveModelOut
  /** the window's sample rows (before the filter) */
  samples: StandardRow[]
  numeric: NumericConds
  state: CurveState
  edit: (f: (s: CurveState) => void) => void
}): ReactNode {
  return (
    <Section
      style={styles.noRule}
      title="Filter"
      hint="The values to fit. Filtered-out values are left out of the baseline grid, the curves and the preview."
    >
      {m.conds.map((c) => {
        const vs = valuesOf(samples, c, numeric)
        const out = new Set(state.filter[c] ?? [])
        return (
          <Field layout="grid" key={c} label={condLabel(c)}>
            <TypeChip
              numeric={numeric}
              cond={c}
              levels={valuesOf(m.rows, c, numeric)}
              set={state.scales?.[c]}
              surface={m.surface}
              onSet={(v) =>
                edit((s) => {
                  const sc = (s.scales ??= {})
                  if (v) sc[c] = v
                  else delete sc[c]
                })
              }
            />
            {vs.length < 2 ? (
              <span style={styles.single}>{vs[0]}</span>
            ) : (
              <ValueMultiSelect
                values={vs}
                selected={out.size ? vs.filter((v) => !out.has(v)) : []}
                noun={condLabel(c)}
                onChange={(kept) =>
                  edit(
                    (s) =>
                      void (s.filter[c] = kept.length ? vs.filter((v) => !kept.includes(v)) : [])
                  )
                }
              />
            )}
          </Field>
        )
      })}
    </Section>
  )
}
