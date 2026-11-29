/** The point plots' Points section (volcano / MA / scatter …): one column per point group, a
 *  preview of every state up front, then the plain, selected and not-selected looks — only what the
 *  user changes is written to `config.style`. */
import { type CSSProperties, Fragment, type ReactNode } from 'react'
import type {
  EffectColors,
  GroupStyle,
  HighlightStyle,
  PointStyle
} from '../../../graph/config/plotStyle'
import { AUTO, CLEAR } from '../../../ui/color/ColorPicker'
import {
  defaultGroups,
  type PointPlotKind,
  type ResolvedGroup,
  resolveGroup
} from '../../../ui/plot/pointStyle'
import { PALETTES, PLOT_TEXT } from '../../../ui/app/theme'
import { OpacitySlider } from '../../../ui/controls/OpacitySlider'
import { OnOffSwitch } from '../../../ui/controls/ToggleSwitch'
import { useUiTheme } from '../../../ui/app/useUiTheme'
import { ColorChip, EffectLabelInput, MarkerPreview, Section, SizeBox } from './controls'
import { styles } from './styles'

/** The look sections shared by the point plots (volcano / MA / scatter): the legend — one row per
 *  point group (colour, size, opacity, label switch) plus its show/hide switch — and the highlight
 *  look (selected / hovered emphasis and the dim of everything else). Only what the user changes is written to
 *  `config.style`; each section's Reset drops its overrides so the plot's defaults show through. */
export function PointStyleSections({
  kind,
  names,
  colors,
  style,
  update,
  legend = true,
  selection = true
}: {
  kind: PointPlotKind
  names: { up: string; down: string; none?: string }
  /** the upstream's effect colours — what a group's automatic colour follows */
  colors?: EffectColors
  style: PointStyle | undefined
  update: (patch: Record<string, unknown>) => void
  /** the plot's legend is shown (legendShown) — each group's entry switch only works while it is */
  legend?: boolean
  /** the points are genes, so the gene selection applies: the label switch and the selected /
   *  not-selected looks (off for a plot of samples) */
  selection?: boolean
}): ReactNode {
  const mode = useUiTheme((s) => s.mode)
  const ink = PALETTES[mode].text
  const defaults = defaultGroups(kind, names, colors)
  const groups = defaults.map((d) => resolveGroup(style, d))
  // the states the preview shows: plain, and — where the points are genes — selected / not
  const states = selection ? (['plain', 'selected', 'faded'] as const) : (['plain'] as const)
  /** A group's colour as its chip shows it: what the user picked (or cleared), else Automatic. */
  // Where a group's automatic colour comes from: an effect group follows the plot's FC palette
  // (General).
  const autoSource = (key: string): string =>
    key === 'up' || key === 'down' || key === 'none' ? 'from the FC palette' : "the plot's default"
  const chipColor = (key: string): string => {
    const c = style?.groups?.[key]?.color
    return c && c !== AUTO ? c : AUTO
  }
  const labelChip = (key: string): string => {
    const c = style?.groups?.[key]?.labelColor
    return c && c !== AUTO ? c : AUTO
  }
  /** A group's emphasised marker size: the explicit one, else its own size plus the bump. */
  const hlSize = (g: ResolvedGroup): number => g.highlight.size ?? g.size + g.highlight.bump
  // One template for every block below, so their columns line up under the group they belong to.
  const gridCols: CSSProperties = {
    ...styles.groupGrid,
    gridTemplateColumns: `64px repeat(${groups.length}, minmax(72px, 1fr))`
  }
  const setStyle = (patch: Partial<PointStyle>): void => update({ style: { ...style, ...patch } })
  const setGroup = (key: string, patch: GroupStyle): void =>
    setStyle({ groups: { ...style?.groups, [key]: { ...style?.groups?.[key], ...patch } } })
  const setGroupHl = (key: string, patch: HighlightStyle): void =>
    setGroup(key, { highlight: { ...style?.groups?.[key]?.highlight, ...patch } })
  // A section's Reset drops only ITS fields from every group (Points: the look; Legend: the
  // per-group entry switch), leaving the other section's overrides alone.
  const hasGroupField = (fields: (keyof GroupStyle)[]): boolean =>
    Object.values(style?.groups ?? {}).some((g) => fields.some((f) => g?.[f] !== undefined)) ||
    (fields.includes('highlight') && !!style?.highlight)
  const withoutGroupFields = (fields: (keyof GroupStyle)[]): PointStyle['groups'] => {
    const next: Record<string, GroupStyle> = {}
    for (const [key, g] of Object.entries(style?.groups ?? {})) {
      const kept = { ...g }
      for (const f of fields) delete kept[f]
      if (Object.keys(kept).length) next[key] = kept
    }
    return Object.keys(next).length ? next : undefined
  }
  const LOOK_FIELDS: (keyof GroupStyle)[] = [
    'name',
    'size',
    'opacity',
    'color',
    'label',
    'labelColor',
    'labelSize',
    'highlight'
  ]
  const reset = (label: string, onClick: () => void): ReactNode => (
    <button style={styles.resetBtn} onClick={onClick} title={`Restore the default ${label}`}>
      Reset
    </button>
  )
  // Opacity as the app's slider (fading to the group's own colour); pixel sizes as value boxes
  // over a plot-sensible range.
  const opacity = (
    label: string,
    color: string,
    value: number,
    onChange: (v: number) => void
  ): ReactNode => (
    <OpacitySlider compact label={label} color={color} value={value} onChange={onChange} />
  )
  const px = (
    label: string,
    value: number,
    onChange: (v: number) => void,
    min: number,
    max: number,
    /** sharing its cell with a swatch or a switch — take only the room they leave */
    tight = false,
    /** the snap step — whole pixels, or 0.5 for a line width (outlines run thin) */
    step = 1
  ): ReactNode => (
    <SizeBox
      value={value}
      onChange={onChange}
      min={min}
      max={max}
      step={step}
      title={`${label} (px)`}
      tight={tight}
    />
  )
  return (
    <>
      <Section
        title="Points"
        // Reset sits right of the title (the subtitle slot). The plot-wide legend switch is
        // General's; the per-group entries are a column of the table below.
        subtitle={
          hasGroupField(LOOK_FIELDS)
            ? reset('point look', () =>
                setStyle({ groups: withoutGroupFields(LOOK_FIELDS), highlight: undefined })
              )
            : null
        }
      >
        {/* One column per group (they share every setting), one row per setting — so a value is
                compared across groups by reading along its row. Scrolls sideways when a plot has many
                groups (a linear cutoff contrast's eight quadrants). */}
        <div style={styles.groupScroll}>
          {/* Every state up front: the settings below all show up here, so a change is judged
                without hunting for the row that drew it. Indented like a sub-block (without its
                rule) so its group columns line up with theirs. */}
          <div style={styles.previewIndent}>
            <div style={gridCols}>
              {/* The name field heads its own column: editing it here names the group everywhere,
              and the preview underneath says which marker it belongs to. */}
              <span style={{ ...styles.rowLabel, gridRow: 1, gridColumn: 1 }}>name</span>
              {groups.map((g, i) => (
                <EffectLabelInput
                  key={g.key}
                  value={g.name}
                  onCommit={(v) => setGroup(g.key, { name: v || undefined })}
                  style={{ ...styles.styleName, gridRow: 1, gridColumn: i + 2 }}
                  title="Legend name for this group on this plot (blank = the upstream tile's name)"
                />
              ))}
              <span style={{ ...styles.rowLabel, gridRow: 2, gridColumn: 1 }}>colour</span>
              {groups.map((g, i) => (
                <ColorChip
                  key={g.key}
                  color={chipColor(g.key)}
                  on={g.color !== CLEAR}
                  label={`${g.name} colour`}
                  title={
                    chipColor(g.key) === AUTO
                      ? `${g.name} colour: automatic (${autoSource(g.key)})`
                      : `${g.name} colour`
                  }
                  clearLabel="No fill (a hollow marker)"
                  onPick={(c) => setGroup(g.key, { color: c })}
                  onClear={() => setGroup(g.key, { color: CLEAR })}
                  onAuto={() => setGroup(g.key, { color: undefined })}
                  autoLabel={`Automatic (${autoSource(g.key)})`}
                  autoColor={g.color}
                  style={{ gridRow: 2, gridColumn: i + 2, width: '100%', flex: '1 1 auto' }}
                />
              ))}
              {/* The group's legend entry — a setting of the group, in every state (it needs the
                  plot's legend on, in General). */}
              <span style={{ ...styles.rowLabel, gridRow: 3, gridColumn: 1 }}>in legend</span>
              {groups.map((g, i) => (
                <div key={g.key} style={{ ...styles.switchCell, gridRow: 3, gridColumn: i + 2 }}>
                  <OnOffSwitch
                    on={g.legend}
                    disabled={!legend}
                    label={`${g.name} legend entry`}
                    onChange={(on) => setGroup(g.key, { legend: on })}
                  />
                </div>
              ))}
              {/* ONE ground behind every marker: a grid item spanning the three state rows and all
              the group columns. Everything in these rows is placed EXPLICITLY — auto-placement
              treats the ground's cells as taken and would flow the markers below it. */}
              <div style={{ ...styles.previewBox, gridRow: `4 / span ${states.length}` }} />
              {states.map((state, r) => (
                <Fragment key={state}>
                  <span style={{ ...styles.rowLabel, gridRow: r + 4, gridColumn: 1 }}>
                    {state === 'faded' ? 'not selected' : state}
                  </span>
                  {groups.map((g, i) => (
                    <MarkerPreview
                      key={g.key}
                      g={g}
                      state={state}
                      ink={ink}
                      style={{ gridRow: r + 4, gridColumn: i + 2 }}
                    />
                  ))}
                </Fragment>
              ))}
            </div>
          </div>

          <div style={{ ...styles.sideTag, marginTop: 12 }}>Plain</div>
          <div style={styles.subGroup}>
            <div style={gridCols}>
              <span style={styles.rowLabel}>size</span>
              {groups.map((g) => (
                <Fragment key={g.key}>
                  {px(`${g.name} size`, g.size, (v) => setGroup(g.key, { size: v }), 1, 20)}
                </Fragment>
              ))}

              <span style={styles.rowLabel}>opacity</span>
              {groups.map((g) => (
                <Fragment key={g.key}>
                  {opacity(`${g.name}`, g.color, g.opacity, (v) => setGroup(g.key, { opacity: v }))}
                </Fragment>
              ))}

              {/* Marker outline — a thin 0.5px by default (DEFAULT_OUTLINE). */}
              <span style={styles.rowLabel}>outline</span>
              {groups.map((g) => (
                <div key={g.key} style={styles.ringCell}>
                  <ColorChip
                    color={g.outlineColor ?? ink}
                    on={g.outlineColor !== CLEAR}
                    clearLabel="No colour (keeps the width)"
                    label={`${g.name} outline colour`}
                    title={`${g.name} outline colour (default: the theme's text colour)`}
                    onPick={(c) => setGroup(g.key, { outlineColor: c })}
                    onClear={() => setGroup(g.key, { outlineColor: CLEAR })}
                  />
                  {px(
                    `${g.name} outline width`,
                    g.outline,
                    (v) => setGroup(g.key, { outline: v }),
                    0,
                    4,
                    true,
                    0.5
                  )}
                </div>
              ))}

              {selection && (
                <>
                  <span
                    style={styles.rowLabel}
                    title="Offer this group's genes to the auto-label layer"
                  >
                    label
                  </span>
                  {/* Whether its genes are labelled, then the labels' colour (automatic = the
                      group's marker colour) and size — the order the Selected row repeats. */}
                  {groups.map((g) => (
                    <div key={g.key} style={styles.ringCell}>
                      <OnOffSwitch
                        on={g.label}
                        label={`${g.name} labels`}
                        onChange={(on) => setGroup(g.key, { label: on })}
                      />
                      <ColorChip
                        color={labelChip(g.key)}
                        on
                        label={`${g.name} label colour`}
                        title={
                          labelChip(g.key) === AUTO
                            ? `${g.name} label colour: automatic (the group's colour)`
                            : `${g.name} label colour`
                        }
                        onPick={(c) => setGroup(g.key, { labelColor: c })}
                        onAuto={() => setGroup(g.key, { labelColor: undefined })}
                        autoLabel="Automatic (the group's colour)"
                        autoColor={g.color}
                      />
                      {px(
                        `${g.name} label size`,
                        g.labelSize ?? PLOT_TEXT.label,
                        (v) => setGroup(g.key, { labelSize: v }),
                        7,
                        16,
                        true
                      )}
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>

          {/* How each group's points look while they ARE the selection. */}
          {selection && <div style={{ ...styles.sideTag, marginTop: 12 }}>Selected</div>}
          {selection && (
            <div style={styles.subGroup}>
              <div style={gridCols}>
                <span style={styles.rowLabel}>size</span>
                {groups.map((g) => (
                  <Fragment key={g.key}>
                    {px(
                      `${g.name} selected size`,
                      hlSize(g),
                      (v) => setGroupHl(g.key, { size: v }),
                      1,
                      25
                    )}
                  </Fragment>
                ))}

                <span style={styles.rowLabel}>outline</span>
                {groups.map((g) => (
                  <div key={g.key} style={styles.ringCell}>
                    <ColorChip
                      color={g.highlight.ringColor ?? ink}
                      on={g.highlight.ringColor !== CLEAR}
                      clearLabel="No colour (keeps the width)"
                      label={`${g.name} selected-outline colour`}
                      title={`${g.name} selected-outline colour (default: the theme's text colour)`}
                      onPick={(c) => setGroupHl(g.key, { ringColor: c })}
                      onClear={() => setGroupHl(g.key, { ringColor: CLEAR })}
                    />
                    {px(
                      `${g.name} selected-outline width`,
                      g.highlight.ring,
                      (v) => setGroupHl(g.key, { ring: v }),
                      0,
                      3,
                      true,
                      0.5
                    )}
                  </div>
                ))}

                {/* The selected gene's name: on, its colour (automatic = its point's colour),
                    its size — as the Plain row. */}
                <span style={styles.rowLabel}>label</span>
                {groups.map((g) => {
                  const own = style?.groups?.[g.key]?.highlight?.labelColor
                  const c = own && own !== AUTO ? own : AUTO
                  return (
                    <div key={g.key} style={styles.ringCell}>
                      <OnOffSwitch
                        on={g.highlight.label}
                        label={`Label selected ${g.name} points`}
                        onChange={(on) => setGroupHl(g.key, { label: on })}
                      />
                      <ColorChip
                        color={c}
                        on
                        label={`${g.name} selected label colour`}
                        title={
                          c === AUTO
                            ? `${g.name} selected label colour: automatic (the point's colour)`
                            : `${g.name} selected label colour`
                        }
                        onPick={(v) => setGroupHl(g.key, { labelColor: v })}
                        onAuto={() => setGroupHl(g.key, { labelColor: undefined })}
                        autoLabel="Automatic (the point's colour)"
                        autoColor={g.color}
                      />
                      {px(
                        `${g.name} selected label size`,
                        g.highlight.labelSize,
                        (v) => setGroupHl(g.key, { labelSize: v }),
                        7,
                        16,
                        true
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* How each group fades while something ELSE is selected. */}
          {selection && <div style={{ ...styles.sideTag, marginTop: 12 }}>Not selected</div>}
          {selection && (
            <div style={styles.subGroup}>
              <div style={gridCols}>
                <span style={styles.rowLabel}>opacity</span>
                {groups.map((g) => (
                  <Fragment key={g.key}>
                    {opacity(`${g.name} not selected`, g.color, g.highlight.dim, (v) =>
                      setGroupHl(g.key, { dim: v })
                    )}
                  </Fragment>
                ))}
              </div>
            </div>
          )}
        </div>
      </Section>
    </>
  )
}
