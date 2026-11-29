/** A dose-response plot's own settings rows: its pEC50 reference line, and its Lines section —
 *  the line / points / error look (colour, size, opacity), shared with the plots drawn like it. */
import type { CSSProperties, ReactNode } from 'react'
import { type DRConfig, drLook } from '../../../graph/config/dr'
import { AUTO } from '../../../ui/color/ColorPicker'
import { OpacitySlider } from '../../../ui/controls/OpacitySlider'
import { OnOffSwitch } from '../../../ui/controls/ToggleSwitch'
import { ColorChip, Field, NumberInput, Section, Select } from './controls'
import { DR_LOOK_FIELDS, useCategoricalInk, useEffectColors } from './plotHooks'
import { styles } from './styles'

/** A DR's pEC50 reference line (a curve fit's): a line across the plot at each curve's EC50 — one
 *  of the plot's whole-plot rows, in Axes and lines. */
export function Ec50LineField({
  config,
  update
}: {
  config: DRConfig
  update: (patch: Record<string, unknown>) => void
}): ReactNode {
  return (
    <Field label="pEC50 line">
      <OnOffSwitch
        on={drLook(config, true).ec50Line}
        label="pEC50 line"
        title="A dotted line at each curve's EC50 (the 4PL's midpoint), within the tested range"
        onChange={(v) => update({ ec50Line: v })}
      />
    </Field>
  )
}
/** A DR's line / points / error look, one row each: an on/off where the element can be hidden,
 *  then — while shown — its colour, size and opacity (the slider), as the gene bar's replicates.
 *  Points and error are drawn only in the gene-by-gene views (focused, detailed, or from a
 *  Contrast), so they're offered only there. An automatic colour is the gene's effect group
 *  (focused, one comparison), one per comparison (focused, several), per gene (global, detailed),
 *  or per side (from a Contrast). */
export function DRStyleSection({
  config,
  update,
  focused,
  detailed,
  fromContrast,
  curveFit,
  texts
}: {
  config: Partial<DRConfig>
  update: (patch: Record<string, unknown>) => void
  focused: boolean
  /** the detailed view: points and error as focused, colours per gene as global */
  detailed: boolean
  fromContrast: boolean
  curveFit: boolean
  /** another plot with the DR's look (the interaction plot): what its automatic line colour is,
   *  and what its points and error are */
  texts?: { autoLine: string; points: string; error: string }
}): ReactNode {
  const look = drLook(config, curveFit)
  const autoLine =
    texts?.autoLine ??
    (fromContrast
      ? 'one per side'
      : focused
        ? 'by effect group; one per comparison when several'
        : 'one per gene')
  const row: CSSProperties = { display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }
  const custom = DR_LOOK_FIELDS.some((f) => config[f] !== undefined)
  // Automatic is a colour per gene / group / comparison here, so its chip shows the colours it
  // picks from, not one of them: the line palette (General) where the lines take a colour each —
  // a gene, a comparison, a side — or, focused on one gene, its effect group's (the FC palette's
  // down → none → up). Another plot with this look (`texts`) keeps the effect colours.
  const effect = useEffectColors(config.fcPalette)
  const categorical = useCategoricalInk(config)
  const byPalette = !texts && (!focused || detailed || fromContrast)
  const autoInk = byPalette
    ? categorical
    : `linear-gradient(135deg, ${effect.down}, ${effect.none}, ${effect.up})`
  // An opacity slider fades to the colour set; Automatic is a palette here, so neutral (unset).
  const inkOf = (value: string): string | undefined => (value !== AUTO ? value : undefined)
  const color = (field: string, value: string, what: string, auto: string): ReactNode => (
    <ColorChip
      color={value}
      on
      label={`${what} colour`}
      title={value === AUTO ? `${what} colour: automatic (${auto})` : `${what} colour`}
      onPick={(c) => update({ [field]: c })}
      onAuto={() => update({ [field]: AUTO })}
      autoLabel={`Automatic (${auto})`}
      autoColor={autoInk}
    />
  )
  const px = (field: string, value: number, title: string, min: number, max: number): ReactNode => (
    <div style={{ width: 52, flex: '0 0 auto' }}>
      <NumberInput
        value={value}
        step={field === 'lineWidth' ? 0.5 : 1}
        min={min}
        max={max}
        title={title}
        onChange={(v) => update({ [field]: Math.min(max, Math.max(min, Math.round(v * 2) / 2)) })}
      />
    </div>
  )
  const pct = (field: string, value: number, what: string, ink: string): ReactNode => (
    <div style={{ flex: '1 1 auto', minWidth: 0 }}>
      <OpacitySlider
        label={what}
        color={inkOf(ink)}
        value={value}
        onChange={(v) => update({ [field]: v })}
      />
    </div>
  )
  return (
    <Section
      title="Lines"
      subtitle={
        custom ? (
          <button
            style={styles.resetBtn}
            onClick={() => update(Object.fromEntries(DR_LOOK_FIELDS.map((f) => [f, undefined])))}
            title="Restore the default line, point and error look"
          >
            Reset
          </button>
        ) : null
      }
    >
      <Field label="line">
        <div style={row}>
          {color('lineColor', look.lineColor, 'Line', autoLine)}
          {px('lineWidth', look.lineWidth, 'Line width (px)', 0.5, 8)}
          {pct('lineOpacity', look.lineOpacity, 'Line', look.lineColor)}
        </div>
      </Field>
      {(focused || detailed) && (
        <>
          <Field label="points">
            <div style={row}>
              <OnOffSwitch
                on={look.points}
                label="Points"
                title={
                  texts?.points ??
                  (fromContrast
                    ? "Each side's replicates behind its line"
                    : curveFit
                      ? 'The measured points the curve was fitted to'
                      : 'The replicates behind each fold change')
                }
                onChange={(v) => update({ points: v })}
              />
              {look.points && (
                <>
                  {color('pointColor', look.pointColor, 'Point', 'the line colour')}
                  {px('pointSize', look.pointSize, 'Point size (px)', 2, 16)}
                  {pct('pointOpacity', look.pointOpacity, 'Point', look.pointColor)}
                </>
              )}
            </div>
          </Field>
          <Field label="error">
            <div style={row}>
              <OnOffSwitch
                on={look.errors}
                label="Error"
                title={
                  texts?.error ??
                  (fromContrast
                    ? "Each side's standard error (its fold change's, or its abundance's)"
                    : curveFit
                      ? 'The fit’s 95% confidence band: where the true curve plausibly lies'
                      : "The fold change's standard error")
                }
                onChange={(v) => update({ errors: v })}
              />
              {look.errors && (
                <>
                  <div style={{ width: 92, flex: '0 0 auto' }}>
                    <Select
                      value={look.errorStyle}
                      onChange={(v) => update({ errorStyle: v as DRConfig['errorStyle'] })}
                      options={[
                        { value: 'whisker', label: 'whisker' },
                        { value: 'band', label: 'band' }
                      ]}
                    />
                  </div>
                  {color('errorColor', look.errorColor, 'Error', 'the line colour')}
                  {pct('errorOpacity', look.errorOpacity, 'Error', look.errorColor)}
                </>
              )}
            </div>
          </Field>
        </>
      )}
      {!focused && !detailed && (
        <div style={styles.hint}>
          Styles the coloured curves; points and error show in the detailed and focused views.
        </div>
      )}
    </Section>
  )
}
