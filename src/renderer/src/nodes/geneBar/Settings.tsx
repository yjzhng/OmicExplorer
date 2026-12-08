import { type ReactNode, useMemo } from 'react'
import { condLabel, contextOf, contrastBarAxes, contrastBarAxis } from '../../engine'
import { useGraph } from '../../graph/store'
import { barColoring, conditionColorWrite, primaryColorLevels } from '../../graph/config/coloring'
import type { BarConfig } from '../../graph/config/genePlots'
import { numericOfResult } from '../../graph/types'
import { AUTO } from '../../ui/color/ColorPicker'
import { OpacitySlider } from '../../ui/controls/OpacitySlider'
import { UI } from '../../ui/app/theme'
import { OnOffSwitch } from '../../ui/controls/ToggleSwitch'
import {
  ColorChip,
  Field,
  NumberInput,
  QuickToggle,
  SampleOrderField,
  Section,
  Select
} from '../kit/settings/controls'
import { CONDS } from '../kit/settings/hooks'
import { useCategoricalInk } from '../kit/settings/plotHooks'
import { CategoricalRows, ColorFadeFields } from '../kit/settings/colourSections'
import { type PlotPanelProps, PlotSections } from '../kit/settings/plotSections'
import { type PlotSettingsProps } from '../settings'

export function GeneBarPanel({ config, update, edgeNodeId }: PlotPanelProps<BarConfig>): ReactNode {
  // The conditions the upstream data carries, to colour by (see ClusterPanel on selecting the
  // result rather than a fresh array).
  const upstream = useGraph((s) => {
    const upId = s.edges.find((e) => e.target === edgeNodeId)?.source
    return upId ? s.results[upId] : undefined
  })
  // off a Contrast the bars are its two sides, coloured as such: nothing to colour by
  const fromContrast = upstream?.kind === 'contrast'
  const active = useMemo(
    () => (upstream?.kind === 'standardize' ? upstream.std.activeConditions : CONDS),
    [upstream]
  )
  // the primary colour condition's levels, for the colouring's default (condColorByDefault)
  const levels = upstream?.kind === 'standardize' ? primaryColorLevels(upstream.std) : 0
  // the data's numeric conditions (its schema): what the fade can take
  const numeric = useMemo(() => numericOfResult(upstream), [upstream])
  // off a Contrast: the conditions its contexts differ by — one along the axis, the rest switched
  const axes = useMemo(
    () => (upstream?.kind === 'contrast' ? contrastBarAxes(contextOf(upstream.ctr).rows) : []),
    [upstream]
  )
  const axis =
    upstream?.kind === 'contrast'
      ? contrastBarAxis(contextOf(upstream.ctr).rows, numeric, config.axis)
      : undefined
  // coloured by condition: the colour conditions and fade (picked, or the default); null by value
  const coloring = barColoring(config, active, levels, numeric)
  const byCondition = coloring != null
  const repColor = config.repColor ?? 'auto'
  const errorColor = config.errorColor ?? 'auto'
  // what Automatic (the group colour) shows: the plot's categorical colours
  const groupInk = useCategoricalInk(config)
  return (
    <PlotSections
      general={
        <>
          {!fromContrast && (
            <SampleOrderField config={config} update={update} label="condition order" />
          )}
          {axis && axes.length > 1 && (
            <Field
              label="axis"
              aside={<QuickToggle config={config} field="axis" update={update} />}
            >
              <Select
                value={axis}
                onChange={(v) => update({ axis: v as BarConfig['axis'] })}
                options={axes.map((c) => ({ value: c, label: condLabel(c) }))}
              />
            </Field>
          )}
          {/* what the error bars stand for — a statistic, not a look */}
          <Field label="error bars">
            <Select
              value={config.error ?? 'sd'}
              onChange={(v) => update({ error: v as BarConfig['error'] })}
              options={[
                { value: 'sd', label: 'SD' },
                { value: 'sem', label: 'SEM' },
                { value: 'ci95', label: '95% CI' }
              ]}
            />
          </Field>
        </>
      }
      // the value axis' range: a whole-plot row of Axes and lines
      axes={
        <Field
          label="axis scale"
          aside={<QuickToggle config={config} field="yScale" update={update} />}
        >
          <Select
            value={config.yScale ?? 'gene'}
            onChange={(v) => update({ yScale: v as BarConfig['yScale'] })}
            options={[
              { value: 'gene', label: 'adjusted (each gene’s own range)' },
              { value: 'global', label: 'global (all genes)' }
            ]}
          />
        </Field>
      }
      marks={
        <Section title="Bars">
          {/* Replicates as dots over the bars: on/off and jitter, then — while on — their colour
              and size, and their opacity. */}
          <Field label="replicates">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
              <OnOffSwitch
                on={!!config.replicates}
                label="Replicates"
                title="Each replicate as a dot over its bar"
                onChange={(v) => update({ replicates: v })}
              />
              {config.replicates && (
                <>
                  <ColorChip
                    color={repColor}
                    on
                    label="Replicate colour"
                    title={
                      repColor === AUTO
                        ? 'Replicate colour: automatic (the group colour)'
                        : 'Replicate colour'
                    }
                    onPick={(c) => update({ repColor: c })}
                    onAuto={() => update({ repColor: AUTO })}
                    autoLabel="Automatic (the group colour)"
                    autoColor={groupInk}
                  />
                  <div style={{ width: 48, flex: '0 0 auto' }}>
                    <NumberInput
                      value={config.repSize ?? 6}
                      min={2}
                      max={16}
                      title="Dot size (px)"
                      onChange={(v) =>
                        update({ repSize: Math.min(16, Math.max(2, Math.round(v))) })
                      }
                    />
                  </div>
                  <span style={{ color: UI.textMuted, fontSize: 11, marginLeft: 2 }}>jitter</span>
                  <OnOffSwitch
                    on={config.repJitter ?? true}
                    label="Jittered"
                    title="Jittered: spread the dots sideways across the bar (off: one column over its centre)"
                    onChange={(v) => update({ repJitter: v })}
                  />
                </>
              )}
            </div>
          </Field>
          {config.replicates && (
            <Field label="opacity">
              <OpacitySlider
                label="Replicate"
                color={repColor === AUTO ? undefined : repColor}
                value={config.repOpacity ?? 0.6}
                onChange={(v) => update({ repOpacity: v })}
              />
            </Field>
          )}
          {/* The error bars' colour and line width (what they show is General's). */}
          <Field label="error bar">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
              <ColorChip
                color={errorColor}
                on
                label="Error bar colour"
                title={
                  errorColor === AUTO
                    ? 'Error bar colour: automatic (the group colour)'
                    : 'Error bar colour'
                }
                onPick={(c) => update({ errorColor: c })}
                onAuto={() => update({ errorColor: AUTO })}
                autoLabel="Automatic (the group colour)"
                autoColor={groupInk}
              />
              <div style={{ width: 56, flex: '0 0 auto' }}>
                <NumberInput
                  value={config.errorWidth ?? 1.4}
                  step={0.5}
                  min={0.5}
                  max={6}
                  title="Error bar line width (px)"
                  onChange={(v) =>
                    update({ errorWidth: Math.min(6, Math.max(0.5, Math.round(v * 10) / 10)) })
                  }
                />
              </div>
            </div>
          </Field>
        </Section>
      }
      colours={
        <CategoricalRows config={config} update={update}>
          {!fromContrast && (
            <Field label="colour by">
              <Select
                value={byCondition ? 'condition' : 'value'}
                onChange={(v) =>
                  update(
                    v === 'value'
                      ? { colorBy: 'value' }
                      : // (what was picked before, else the default: conditionColoring)
                        { colorBy: 'condition' }
                  )
                }
                options={[
                  { value: 'value', label: 'value' },
                  { value: 'condition', label: 'condition' }
                ]}
              />
            </Field>
          )}
          {coloring && !fromContrast && (
            <ColorFadeFields
              active={active}
              numeric={numeric}
              picks={coloring.picks}
              fade={coloring.fade}
              onChange={(picks, fade) =>
                update({ colorBy: 'condition', ...conditionColorWrite(picks, fade) })
              }
            />
          )}
        </CategoricalRows>
      }
    />
  )
}

/** Its settings panel (nodes/settings.ts): this plot's own sections. */
export function Settings({ config, ...props }: PlotSettingsProps): ReactNode {
  return <GeneBarPanel config={config as BarConfig} {...props} />
}
