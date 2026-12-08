/** Clean data's Log-transform section: the input values' distribution (read from the upstream
 *  data before any run), the scale detected from them, the transform they're presented on and the
 *  distribution after it — with the compact histogram both are drawn as. */
import { type ReactNode, useEffect, useMemo, useState } from 'react'
import {
  defaultTransform,
  fromLinear,
  histogram,
  histogramShape,
  type LogTransform,
  outputScale,
  scaleName,
  type ScalePreview,
  type StandardizeResult,
  toLinear,
  type ValueHistogram
} from '../../../engine'
import { loadAbove, wiredKindOf } from '../../../graph/registry'
import { useGraph } from '../../../graph/store'
import type { LoadConfig } from '../../../graph/config/load'
import type { StandardizeConfig } from '../../../graph/config/standardize'
import { UI } from '../../../ui/app/theme'
import { ToggleSwitch } from '../../../ui/controls/ToggleSwitch'
import { Field, Section, Select } from '../../kit/settings/controls'
import { styles } from '../../kit/settings/styles'
import { shapeNote } from '../model'

/** Clean data's Data scale: the distribution of its input values — read straight from the upstream
 *  Load step's data file, so it shows before any run — the scale detected from them, the
 *  log-transform its values are presented on (none / log10 / log2; log10 by default for linear
 *  input, none for already-logged), and the distribution after that transform. Analyses always
 *  work from exact linear values (logged input is converted on the way in), so the choice sets
 *  what the table and the written data show, never a double log. */
export function DataScaleSection({
  id,
  config,
  std
}: {
  id: string
  config: StandardizeConfig
  std: StandardizeResult | null
}) {
  const setLogTransform = useGraph((s) => s.setStdLogTransform)
  const setLogDisplay = useGraph((s) => s.setStdLogDisplay)
  const previewStdScale = useGraph((s) => s.previewStdScale)
  // The upstream data file's name, so the preview re-reads when the Load step points elsewhere.
  const dataFile = useGraph(
    (s) => (loadAbove(s, id)?.load.data.config as LoadConfig | undefined)?.data ?? ''
  )
  // Fed by Clean data (a Merge, a Subset of one): that result, the preview's source — so it
  // follows a re-run there. Null when fed by Load data.
  const upStd = useGraph((s) => {
    const up = s.upstreamId(id)
    const r = up && wiredKindOf(s, up) === 'standardize' ? s.results[up] : undefined
    return r?.kind === 'standardize' ? r.std : null
  })
  const fedByClean = useGraph((s) => {
    const up = s.upstreamId(id)
    return !!up && wiredKindOf(s, up) === 'standardize'
  })
  const [preview, setPreview] = useState<ScalePreview | null | 'loading'>('loading')
  useEffect(() => {
    let live = true
    // Reset before reading: the state is the preview OF this file, so a change starts it over.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPreview('loading')
    previewStdScale(id)
      .then((p) => live && setPreview(p))
      .catch(() => live && setPreview(null))
    return () => {
      live = false
    }
  }, [id, dataFile, upStd, previewStdScale])

  // The data file's preview when there is one; else what the last run recorded.
  const ready = preview !== 'loading' && preview !== null ? preview : null
  const detected = ready?.inputScale ?? std?.inputScale
  const value: LogTransform | '' =
    config.logTransform ?? (detected ? defaultTransform(detected) : '')
  const out = detected ? outputScale(value || undefined, detected) : undefined
  const histIn = useMemo(
    () => (ready ? histogram(ready.sample) : (std?.inputHistogram ?? null)),
    [ready, std]
  )
  // The same values as they'll be presented: back to linear from the detected scale, then onto the
  // output one (a non-positive value has no log, so it drops out).
  const histOut = useMemo(() => {
    if (!ready || !detected || !out || out === detected) return null
    const vals: number[] = []
    for (const v of ready.sample) {
      const t = fromLinear(toLinear(v, detected), out)
      if (t != null) vals.push(t)
    }
    return histogram(vals)
  }, [ready, detected, out])
  const fmt = (v: number): string =>
    !Number.isFinite(v)
      ? '—'
      : Math.abs(v) >= 1e4 || (v !== 0 && Math.abs(v) < 1e-2)
        ? v.toExponential(1)
        : v.toFixed(Math.abs(v) >= 100 ? 0 : 2)
  return (
    <Section
      title="Log-transform"
      info={
        <>
          The scale the input arrived on is detected from its values (raw intensities, or already
          log₂ / log₁₀) and converted, so logged data is never logged twice. The transform sets the
          scale Clean data&apos;s values are shown, written and plotted on, and the scale a Compare
          tests on. Default: none.
          <br />
          <br />
          The histograms show the values as loaded and after the transform, with whether each shape
          looks normal.
        </>
      }
      // The log-transform sits in the header, right-aligned: the section's one setting.
      action={
        <ToggleSwitch
          label="Log-transform"
          value={value}
          options={[
            { value: 'none' as const, label: 'none' },
            { value: 'log10' as const, label: scaleName('log10') },
            { value: 'log2' as const, label: scaleName('log2') }
          ]}
          // The rows stay linear, so no re-run here: the table re-presents. The Compares below go
          // stale, since they test on this scale.
          onChange={(v) => setLogTransform(id, v as LogTransform)}
        />
      }
    >
      {preview === 'loading' && !histIn ? (
        <div style={styles.hint}>Reading the data…</div>
      ) : histIn && histIn.counts.length > 0 ? (
        <ValueHistogramView
          hist={histIn}
          fmt={fmt}
          caption="as loaded"
          // Whether the shape looks normal — to check against the histogram it heads.
          note={shapeNote(histogramShape(histIn))}
        />
      ) : (
        <div style={styles.hint}>
          {fedByClean
            ? 'No data to preview yet — run the step this one reads from.'
            : 'No data to preview yet — set the Load step’s data file (an interactive import: convert it first).'}
        </div>
      )}
      {histOut && (
        <>
          <ValueHistogramView
            hist={histOut}
            fmt={fmt}
            caption={`after ${out ? scaleName(out) : ''}`}
            note={shapeNote(histogramShape(histOut))}
          />
        </>
      )}
      {/* Logged: how the values read — as their logs, or as themselves on a log axis (scale.ts
          LogDisplay). Presentation only: the positions, the shape and the tests stay the same.
          Unset: plain for fractions of a reference protein, logs otherwise. */}
      {out && out !== 'linear' && (
        <Field label="show">
          {/* a dropdown: the second option is too long to sit beside the first in a switch */}
          <Select
            value={
              config.logDisplay ??
              (config.normalizeEnabled && config.normalizeReference === 'protein' ? 'plain' : 'log')
            }
            options={[
              { value: 'log', label: `${scaleName(out)} values` },
              { value: 'plain', label: `original values on ${scaleName(out)} axis` }
            ]}
            onChange={(v) => setLogDisplay(id, v as 'log' | 'plain')}
          />
        </Field>
      )}
    </Section>
  )
}
/** A compact histogram of values (SVG), with the range beneath — enough to see the shape: raw
 *  intensities pile up near zero with a long tail, logged values sit in a hump. */
export function ValueHistogramView({
  hist,
  fmt,
  caption,
  note
}: {
  hist: ValueHistogram
  fmt: (v: number) => string
  /** what this distribution is (as loaded / after a transform), shown left of it */
  caption?: string
  /** shown under the caption (the detected-scale warning) */
  note?: ReactNode
}): ReactNode {
  const W = 240
  const H = 36
  const peak = Math.max(1, ...hist.counts)
  const bw = W / hist.counts.length
  return (
    <div style={styles.histWrap}>
      {(caption || note) && (
        <div style={styles.histHead}>
          {caption && <span style={styles.histCaption}>{caption}</span>}
          {note}
        </div>
      )}
      <div style={styles.histChart}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          style={styles.histSvg}
          role="img"
          aria-label={`Distribution of ${hist.n} values from ${fmt(hist.min)} to ${fmt(hist.max)}`}
        >
          {hist.counts.map((c, i) => {
            const h = (c / peak) * (H - 2)
            return (
              <rect
                key={i}
                x={i * bw + 0.5}
                y={H - h}
                width={Math.max(0.5, bw - 1)}
                height={h}
                fill={UI.accent}
                opacity={0.75}
              />
            )
          })}
        </svg>
        <div style={styles.histAxis}>
          <span>{fmt(hist.min)}</span>
          <span>{fmt(hist.max)}</span>
        </div>
      </div>
    </div>
  )
}
