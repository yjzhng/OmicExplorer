/** A plot's colour rows (General): the fold-change palette with its up / down / none colours,
 *  the categorical palette picker, the colour-and-fade condition picks, and the palette menu as a
 *  config panel shows it (at the canvas zoom). */
import { useStore } from '@xyflow/react'
import { type ReactNode, useContext } from 'react'
import {
  type ConditionKey,
  condLabel,
  isNumericCond,
  type NumericConds,
  orderConds
} from '../../../engine'
import type { PlotEffectColors } from '../../../graph/config/plotStyle'
import { AUTO } from '../../../ui/color/ColorPicker'
import {
  type CategoricalId,
  categoricalIds,
  type PaletteRef,
  type PaletteRole,
  toCategoricalId,
  toPaletteRef
} from '../../../ui/color/palettes'
import { CategoricalLabel, PaletteSelect } from '../../../ui/color/PaletteSelect'
import { useAppSettings, useRolePalette } from '../../../ui/app/useAppSettings'
import { ValueMultiSelect } from '../../../ui/controls/ValueMultiSelect'
import { ColorChip, Field, Select } from './controls'
import { ScreenScale } from './hooks'
import { autoOf, useEffectColors, useEffectNames } from './plotHooks'
import { styles } from './styles'
import type { PlotPanelProps } from './plotSections'

/** A fold-change plot's colour rows (in General): its palette (Automatic = the global one, Settings → Customisation) —
 *  the continuous scale, and what the up / down / none colours are sampled from — and, where the
 *  plot draws those groups without point styles to carry them (enrichment's bars), the groups'
 *  own colours: Automatic by default (from the palette), or the plot's own. */
export function ColourRows({
  config,
  update,
  edgeNodeId,
  groups = false,
  hint,
  role = 'fcObject',
  paletteLabel = 'FC palette',
  groupsLabel = 'groups',
  noneDrawn = true,
  children
}: PlotPanelProps<{ effectColors?: PlotEffectColors; fcPalette?: PaletteRef }> & {
  /** the plot's other colour settings, under the palette and any group colours (a heatmap's
   *  module palettes, enrichment's categories) */
  children?: ReactNode
  /** offer the up / down / none colours too */
  groups?: boolean
  /** the palette row's name, where it isn't a fold-change scale (enrichment: an effect palette —
   *  its up / down can be an NES's sign) */
  paletteLabel?: string
  /** the up / down / none row's name */
  groupsLabel?: string
  /** false: the plot as set draws no "none" colour — its chip is greyed */
  noneDrawn?: boolean
  /** the palette role Automatic follows (default: fold change on objects) */
  role?: PaletteRole
  /** a line under the palette, when it needs saying what it colours */
  hint?: string
}): ReactNode {
  const names = useEffectNames(edgeNodeId)
  const rolePalette = useRolePalette(role)
  const inherited = useEffectColors(config.fcPalette)
  const own = config.effectColors
  const chip = (k: 'up' | 'down' | 'none'): ReactNode => {
    const c = own?.[k]
    const set = c && c !== AUTO ? c : AUTO
    return (
      <ColorChip
        color={set}
        on
        label={`${names[k]} colour`}
        title={
          set === AUTO
            ? `${names[k]} colour: automatic (${inherited[k]}, from the palette)`
            : `${names[k]} colour`
        }
        onPick={(v) => update({ effectColors: { ...own, [k]: v } })}
        onAuto={() => update({ effectColors: { ...own, [k]: undefined } })}
        autoLabel="Automatic (from the palette)"
        autoColor={inherited[k]}
      />
    )
  }
  return (
    <>
      <Field label={paletteLabel}>
        <PanelPaletteSelect
          value={toPaletteRef(config.fcPalette)}
          onChange={(v) => update({ fcPalette: v })}
          auto={autoOf(rolePalette)}
        />
      </Field>
      {hint && <div style={styles.hint}>{hint}</div>}
      {groups && (
        <Field label={groupsLabel}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={styles.inlineTag}>{names.up}</span>
            {chip('up')}
            <span style={{ ...styles.inlineTag, marginLeft: 6 }}>{names.down}</span>
            {chip('down')}
            <span
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                ...(noneDrawn ? null : { opacity: 0.4, pointerEvents: 'none' })
              }}
            >
              <span style={{ ...styles.inlineTag, marginLeft: 6 }}>{names.none}</span>
              {chip('none')}
            </span>
          </div>
        </Field>
      )}
      {children}
    </>
  )
}
/** A plot's colour rows (in General) with a categorical palette (QC, cluster, bar): what it colours by (the
 *  plot's own fields, as children), then the palette — Automatic = the global one (Settings →
 *  Customisation), or its own. */
export function CategoricalRows({
  config,
  update,
  children
}: Pick<PlotPanelProps<{ categorical?: CategoricalId }>, 'config' | 'update'> & {
  /** the plot's other colour settings (what it colours by, …), above the palette */
  children?: ReactNode
}): ReactNode {
  return (
    <>
      {children}
      <Field label="palette">
        <CategoricalSelect config={config} update={update} />
      </Field>
    </>
  )
}
/** The categorical palette picker itself (the plot's `categorical`, or another `field`):
 *  Automatic = the global one. */
export function CategoricalSelect({
  config,
  update,
  field = 'categorical'
}: Pick<PlotPanelProps<Record<string, unknown>>, 'config' | 'update'> & {
  field?: string
}): ReactNode {
  const global = useAppSettings((s) => s.categorical)
  const own = toCategoricalId(config[field])
  return (
    <Select
      value={own ?? AUTO}
      onChange={(v) => update({ [field]: v === AUTO ? undefined : v })}
      options={[
        {
          value: AUTO,
          label: `auto · ${global}`,
          render: <CategoricalLabel id={global} name={`auto · ${global}`} />
        },
        ...categoricalIds().map((id) => ({
          value: id,
          label: id,
          render: <CategoricalLabel id={id} />
        }))
      ]}
    />
  )
}
/** Colour by condition's picks (gene bar, QC, cluster), indented under the colour-by — the
 *  user's choice as made, nothing inferred from the conditions' types: `colour`, the conditions the
 *  colours stand for (several: every combination its own colour; at least one), and `fade`, one
 *  numeric condition at most shading them light = low → dark = high (an ordered channel, so
 *  numeric only); a condition already on colour is greyed there. In the default condition order. */
export function ColorFadeFields({
  active,
  numeric,
  picks,
  fade,
  onChange
}: {
  /** the conditions the upstream data carries */
  active: readonly ConditionKey[]
  /** of those, the numeric ones (the data's schema): what the fade can take */
  numeric: NumericConds
  picks: ConditionKey[]
  fade: ConditionKey | null
  /** the new picks and fade (a fade now picked for colour comes back as null) */
  onChange: (picks: ConditionKey[], fade: ConditionKey | null) => void
}): ReactNode {
  const conds = orderConds(active)
  const nums = conds.filter((c) => isNumericCond(c, numeric))
  return (
    <div style={styles.subGroup}>
      <Field
        label="colour"
        info="The conditions the colours stand for. Several: every combination of their values is its own colour."
      >
        <ValueMultiSelect
          members
          values={conds}
          selected={picks}
          labelOf={(c) => condLabel(c as ConditionKey)}
          noun="condition"
          onChange={(next) => {
            // at least one: unticking the last keeps it
            if (!next.length) return
            const p = conds.filter((k) => next.includes(k))
            onChange(p, fade && !p.includes(fade) ? fade : null)
          }}
        />
      </Field>
      {nums.length > 0 && (
        <Field
          label="fade"
          info="Shades each colour light → dark along one numeric condition (low → high). A condition already picked for colour can't fade too."
        >
          <Select
            value={fade ?? ''}
            onChange={(v) => onChange(picks, v ? (v as ConditionKey) : null)}
            options={[
              { value: '', label: 'none' },
              ...nums.map((c) => ({ value: c, label: condLabel(c), disabled: picks.includes(c) }))
            ]}
          />
        </Field>
      )}
    </div>
  )
}

/** PaletteSelect on a config panel: its menu at the canvas zoom, closing when the canvas moves
 *  (as Select) — unless `unscaled` (a fixed window such as Settings). */
export function PanelPaletteSelect({
  unscaled,
  ...props
}: Omit<Parameters<typeof PaletteSelect>[0], 'zoom' | 'closeKey'> & {
  unscaled?: boolean
}): ReactNode {
  const tf = useStore((s) => `${s.transform[0]},${s.transform[1]},${s.transform[2]}`)
  const flat = useContext(ScreenScale) || unscaled
  return (
    <PaletteSelect
      {...props}
      zoom={flat ? 1 : Number(tf.split(',')[2]) || 1}
      closeKey={unscaled ? undefined : tf}
    />
  )
}
