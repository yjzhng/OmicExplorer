/** The Axes and lines section every Plotly plot shares: per axis (X | Y) its title, scale, ticks
 *  and lines, then the whole plot's rows (threshold lines, the plot's own) — and the line row and
 *  line-style picker it is built from. */
import { type ReactNode, useState } from 'react'
import type { AxisStyle, LineStyle, PlotAxes, PointStyle } from '../../../graph/config/plotStyle'
import { AXIS_LINE_WIDTH, type AxisDefaults } from '../../../ui/plot/plotAxes'
import { guideLook, UI } from '../../../ui/app/theme'
import { OnOffSwitch } from '../../../ui/controls/ToggleSwitch'
import { EffectLabelInput, Field, NumberInput, Section, Select, SizeBox } from './controls'
import { styles } from './styles'

/** One axis decoration (gridlines, zero line): show it, how it's stroked, how thick. The style
 *  and width only appear while it's shown — they'd configure nothing otherwise. */
export function LineRow({
  label,
  on,
  onShow,
  style,
  onStyle,
  width,
  onWidth,
  locked,
  disabled
}: {
  label: string
  /** the line can't be switched or restyled, only its width set (a cluster's minimal axes) */
  locked?: boolean
  /** the whole row greyed: the plot doesn't draw this line at all */
  disabled?: boolean
  on: boolean
  onShow: (on: boolean) => void
  /** omitted where Plotly offers no dash for that line (the axis line itself) */
  style?: LineStyle
  onStyle?: (v: LineStyle) => void
  width: number
  onWidth: (v: number) => void
}): ReactNode {
  // The style and width controls stay in place when the line is off — greyed rather than gone, so
  // the row keeps its shape and the settings don't appear to come and go with the switch.
  return (
    <Field label={label} top>
      <div style={styles.lineRow}>
        <OnOffSwitch on={on} label={label} onChange={onShow} disabled={locked || disabled} />
        {style && onStyle && (
          <LineStyleChoice value={style} onChange={onStyle} disabled={locked || disabled || !on} />
        )}
        <div style={styles.lineWidth}>
          <SizeBox
            value={width}
            min={0.5}
            max={4}
            step={0.5}
            disabled={disabled || (!locked && !on)}
            title={`${label} width (px)`}
            onChange={onWidth}
          />
        </div>
      </div>
    </Field>
  )
}
/** A sample of the stroke itself — what a line-style option looks like when drawn. */
export function LineSwatch({ dash }: { dash?: string }): ReactNode {
  return (
    <svg width="34" height="10" aria-hidden style={{ display: 'block' }}>
      <line
        x1="1"
        y1="5"
        x2="33"
        y2="5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        {...(dash ? { strokeDasharray: dash } : null)}
      />
    </svg>
  )
}
/** Line-style picker: the app's dropdown, with each option drawn as the line it produces rather
 *  than named — a sample of the stroke reads faster than the word for it. */
export function LineStyleChoice({
  value,
  onChange,
  disabled
}: {
  value: LineStyle
  onChange: (v: LineStyle) => void
  disabled?: boolean
}): ReactNode {
  return (
    <div style={styles.lineChoice}>
      <Select
        value={value}
        disabled={disabled}
        onChange={(v) => onChange(v as LineStyle)}
        options={[
          { value: 'solid', label: 'Solid', render: <LineSwatch /> },
          { value: 'dash', label: 'Dashed', render: <LineSwatch dash="5 3" /> },
          { value: 'dot', label: 'Dotted', render: <LineSwatch dash="1.5 3" /> }
        ]}
      />
    </div>
  )
}
/** Axis settings shared by every Plotly plot: one axis at a time (X | Y tabs) — title, title and
 *  tick font sizes, a fixed range, tick placement and count, gridlines, the axis line's thickness,
 *  a mirrored frame and the zero line. Everything unset falls through to the view's own layout;
 *  Reset drops the shown axis's overrides. Applied in PlotlyChart via PlotAxesContext. */
export function AxesSection({
  config,
  update,
  defaults,
  minimal = false,
  guides,
  plotRows
}: {
  config: { axes?: PlotAxes }
  update: (patch: Record<string, unknown>) => void
  /** the plot's own whole-plot rows (an axis scale, a reference line), in the Whole plot group */
  plotRows?: ReactNode
  /** the plot draws threshold / reference guide lines (spec `guides`): their look (`style`'s
   *  guideShow / guideStyle / guideWidth) and how to change it — a row like every other line's,
   *  but in a group of its own below the X | Y ones, since the lines (cutoffs, curves) belong to
   *  the plot, not to one axis */
  guides?: { style: PointStyle | undefined; set: (patch: Partial<PointStyle>) => void }
  /** a cluster's minimal axes: only the title size and the axis line's width apply, so every other
   *  field is greyed (its value kept for when the axes go back to standard) */
  minimal?: boolean
  /** the live plot's own title/range per axis — shown as each field's placeholder, so "unset"
   *  reads as the value actually in use rather than a blank or the word "auto". */
  defaults?: AxisDefaults
}): ReactNode {
  const [which, setWhich] = useState<'x' | 'y'>('x')
  const st: AxisStyle = config.axes?.[which] ?? {}
  const def = defaults?.[which] ?? {}
  // Ranges read long by default (−3.0179…) — a placeholder is a hint, so round it.
  const round = (v: number | undefined): string | undefined =>
    v == null ? undefined : String(Math.round(v * 100) / 100)
  const set = (patch: Partial<AxisStyle>): void => {
    const next: AxisStyle = { ...st, ...patch }
    for (const k of Object.keys(next) as (keyof AxisStyle)[])
      if (next[k] === undefined) delete next[k]
    update({ axes: { ...config.axes, [which]: Object.keys(next).length ? next : undefined } })
  }
  const hasAny = Object.keys(st).length > 0
  return (
    <Section
      title="Axes and lines"
      subtitle={
        hasAny ? (
          <button
            style={styles.resetBtn}
            onClick={() => update({ axes: { ...config.axes, [which]: undefined } })}
            title={`Restore the ${which} axis defaults`}
          >
            Reset
          </button>
        ) : null
      }
      // Which axis the settings below belong to — in line with the heading, since it switches the
      // whole section rather than setting anything itself. A dot marks a customised axis.
      action={
        <div style={styles.axisPill} role="radiogroup" aria-label="Axis">
          {(['x', 'y'] as const).map((k) => {
            const on = which === k
            const dirty = Object.keys(config.axes?.[k] ?? {}).length > 0
            return (
              <button
                key={k}
                role="radio"
                aria-checked={on}
                onClick={() => setWhich(k)}
                title={dirty ? `${k} axis (customised)` : `${k} axis`}
                style={{
                  ...styles.axisPillBtn,
                  background: on ? UI.accent : 'transparent',
                  color: on ? UI.accentText : dirty ? UI.text : UI.textMuted
                }}
              >
                {k.toUpperCase()}
                {dirty ? ' •' : ''}
              </button>
            )
          })}
        </div>
      }
    >
      <div style={styles.sideTag}>Title</div>
      <div style={styles.subGroup}>
        <Field label="Text">
          <EffectLabelInput
            value={st.title ?? ''}
            onCommit={(v) => set({ title: v || undefined })}
            style={{ minWidth: 0, width: '100%' }}
            placeholder={def.title ?? "the plot's own"}
            title="Axis title (blank = the plot's own)"
            disabled={minimal}
          />
        </Field>
        <Field label="Size">
          <div style={styles.cutoffRow}>
            <SizeBox
              value={st.titleSize ?? 12}
              min={8}
              max={18}
              title="Title font size (px)"
              onChange={(v) => set({ titleSize: v })}
            />
          </div>
        </Field>
      </div>

      <div style={{ ...styles.sideTag, marginTop: 10 }}>Scale</div>
      <div style={styles.subGroup}>
        <Field label="Range">
          <div style={styles.cutoffRow}>
            <div style={styles.cutoffBox}>
              <NumberInput
                optional
                value={st.min}
                placeholder={round(def.min) ?? 'auto'}
                title="Lower bound (blank = the plot's own)"
                disabled={minimal}
                onChange={(v) => set({ min: v })}
              />
            </div>
            <span style={styles.inlineTag}>to</span>
            <div style={styles.cutoffBox}>
              <NumberInput
                optional
                value={st.max}
                placeholder={round(def.max) ?? 'auto'}
                title="Upper bound (blank = the plot's own)"
                disabled={minimal}
                onChange={(v) => set({ max: v })}
              />
            </div>
          </div>
        </Field>
        <Field label="Ticks">
          <div style={styles.cutoffRow}>
            <Select
              value={st.ticks ?? 'auto'}
              disabled={minimal}
              onChange={(v) => set({ ticks: v === 'auto' ? undefined : (v as AxisStyle['ticks']) })}
              options={[
                { value: 'auto', label: 'default' },
                { value: 'outside', label: 'outside' },
                { value: 'inside', label: 'inside' },
                { value: 'none', label: 'none' }
              ]}
            />
            <span style={{ ...styles.inlineTag, marginLeft: 6 }}>every</span>
            <div style={styles.pctBox}>
              <NumberInput
                optional
                value={st.interval}
                placeholder="auto"
                title="Tick spacing in the axis's own units (blank = automatic spacing)"
                disabled={minimal}
                onChange={(v) => set({ interval: v && v > 0 ? v : undefined })}
              />
            </div>
          </div>
        </Field>
        <Field label="Labels">
          {/* The size sits with its switch, as in the point plots' label row. */}
          <div style={styles.cutoffRow}>
            <OnOffSwitch
              on={st.tickLabels ?? true}
              label="Tick labels"
              onChange={(on) => set({ tickLabels: on })}
              disabled={minimal}
            />
            {(st.tickLabels ?? true) && (
              <SizeBox
                value={st.tickSize ?? 12}
                min={8}
                max={18}
                title="Tick label font size (px)"
                disabled={minimal}
                onChange={(v) => set({ tickSize: v })}
              />
            )}
          </div>
        </Field>
      </div>

      <div style={{ ...styles.sideTag, marginTop: 10 }}>Lines</div>
      <div style={styles.subGroup}>
        <LineRow
          label="Axis line"
          locked={minimal}
          on={minimal || (st.lineWidth != null ? st.lineWidth > 0 : (def.line ?? true))}
          onShow={(on) => set({ lineWidth: on ? st.lineWidth || AXIS_LINE_WIDTH : 0 })}
          style={st.lineStyle ?? 'solid'}
          onStyle={(v) => set({ lineStyle: v === 'solid' ? undefined : v })}
          // "off" is stored as width 0, so fall back to the default — the greyed box shows the
          // width the line would come back at, not a 0 that sits below the box's own minimum.
          width={st.lineWidth || AXIS_LINE_WIDTH}
          onWidth={(v) => set({ lineWidth: v })}
        />
        <LineRow
          label="Frame"
          disabled={minimal}
          on={st.mirror ?? def.frame ?? true}
          onShow={(on) => set({ mirror: on })}
          style={st.frameStyle ?? 'solid'}
          onStyle={(v) => set({ frameStyle: v === 'solid' ? undefined : v })}
          width={st.frameWidth ?? (st.lineWidth || AXIS_LINE_WIDTH)}
          onWidth={(v) => set({ frameWidth: v })}
        />
        <LineRow
          label="Gridlines"
          disabled={minimal}
          on={st.grid ?? def.grid ?? false}
          onShow={(on) => set({ grid: on })}
          style={st.gridStyle ?? 'solid'}
          onStyle={(v) => set({ gridStyle: v === 'solid' ? undefined : v })}
          width={st.gridWidth ?? AXIS_LINE_WIDTH}
          onWidth={(v) => set({ gridWidth: v })}
        />
        <LineRow
          label="Zero line"
          disabled={minimal}
          on={st.zeroline ?? def.zeroline ?? true}
          onShow={(on) => set({ zeroline: on })}
          style={st.zerolineStyle ?? 'solid'}
          onStyle={(v) => set({ zerolineStyle: v === 'solid' ? undefined : v })}
          width={st.zerolineWidth ?? 1}
          onWidth={(v) => set({ zerolineWidth: v })}
        />
      </div>
      {/* The whole plot's rows — not switched with X | Y: its own (an axis scale, a reference line)
          and the threshold lines (cutoffs and curves across both axes). */}
      {(guides || plotRows) && (
        <>
          <div style={{ ...styles.sideTag, marginTop: 10 }}>Whole plot</div>
          <div style={styles.subGroup}>
            {plotRows}
            {guides && <ThresholdLineRow guides={guides} />}
          </div>
        </>
      )}
    </Section>
  )
}
/** The threshold lines' row: shown / style / width, as every other line (guideLook). */
function ThresholdLineRow({
  guides
}: {
  guides: { style: PointStyle | undefined; set: (patch: Partial<PointStyle>) => void }
}): ReactNode {
  const look = guideLook(guides.style)
  return (
    <LineRow
      label="Threshold lines"
      on={look.show}
      onShow={(on) => guides.set({ guideShow: on ? undefined : false })}
      style={look.dash}
      onStyle={(v) => guides.set({ guideStyle: v === 'dash' ? undefined : v })}
      width={look.width}
      onWidth={(v) => guides.set({ guideWidth: v })}
    />
  )
}
/** Axes and lines for a plot with no axes of its own to set (a 3-D view): only its whole-plot
 *  rows. */
export function PlotRowsSection({ children }: { children: ReactNode }): ReactNode {
  return (
    <Section title="Axes and lines">
      <div style={styles.subGroup}>{children}</div>
    </Section>
  )
}
