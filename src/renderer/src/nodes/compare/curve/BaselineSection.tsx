/**
 * The Curve fit window's Baseline section: the baseline is picked with the header chips — the
 * curve's axis across, its partner down — and the grid of positions between them only shows the
 * result (the baseline, the curve points, the positions on no curve). With one axis left (no
 * partner to make a grid) it's a single row of chips, as in the other windows.
 */
import { type ReactNode, useMemo, useState } from 'react'

import { type ConditionKey, condLabel, type NumericConds, type StandardRow } from '../../../engine'
import { StatusNote } from '../../../ui/controls/StatusNote'
import { cv, valuesOf } from '../../../graph/models/compareModel'
import { Section, ValChip } from '../../../graph/dialogs/condRows'
import { Field } from '../../../ui/controls/Field'
import { driftFollowsBaselines } from '../../../graph/models/axisFits'
import type { CurveModelOut, CurveState, HeadChip } from '../../../graph/models/curveModel'
import { chipWidth } from './chipWidth'
import { FadeScroll } from './FadeScroll'
import { COL_GAP, GAP, PILL, styles } from './styles'

export function BaselineSection({
  m,
  used,
  numeric,
  edit
}: {
  m: CurveModelOut
  /** the samples some curve uses */
  used: Set<StandardRow>
  numeric: NumericConds
  edit: (f: (s: CurveState) => void) => void
}): ReactNode {
  // one width per chip set, the longest label's measured in the chip font: the grid's two chip sets
  // (and its pills) share one; the Context chips another
  const minW = useMemo(
    () => chipWidth([...m.gx, ...m.gy.filter((y): y is string => y != null)]),
    [m]
  )
  // The grid's chip width: the one that fills the panel exactly — the row headers' chip is that
  // width too, so the n columns and it share what's left after the fixed gaps and padding — or,
  // when that's below the labels' minimum, the minimum (and the panel scrolls).
  const [avail, setAvail] = useState(0)
  const nCols = m.gx.length + (m.yCond ? 1 : 0)
  // The one axis left to pick a baseline on, when there's no partner to make a grid. Null when both
  // vary.
  const oneAxis: ConditionKey | null = m.partner ? null : m.refAx
  const fixed = COL_GAP + 2 * GAP + 2 + (m.gx.length - 1) * GAP
  const fitW = avail > 0 && nCols > 0 ? Math.floor((avail - fixed) / nCols) : 0
  const chipW = Math.max(minW, fitW)
  const track = `repeat(${m.gx.length}, ${chipW}px)`
  const headChip = (c: ConditionKey, h: HeadChip, width = chipW): ReactNode => (
    <ValChip
      key={h.v}
      label={h.v}
      look={h.on ? 'on' : 'plain'}
      width={width}
      disabled={!!h.why}
      title={
        h.on
          ? `${condLabel(c)} ${h.v} is the baseline. Click to clear`
          : (h.why ?? `Make ${condLabel(c)} ${h.v} the baseline`)
      }
      onClick={() =>
        edit((s) => {
          const cur = s.base[c] ?? []
          s.base[c] = h.on ? cur.filter((x) => x !== h.v) : [...cur, h.v]
          // the pick decides each axis's baseline: a drift picked under the old one follows anew
          s.fits = driftFollowsBaselines(s.fits, m.axisConds)
        })
      }
    />
  )
  const cell = (x: string, y: string | null): ReactNode => {
    const at = m.rows.filter(
      (r) => cv(r, m.xCond) === x && (y == null || !m.yCond || cv(r, m.yCond) === y)
    )
    const kind = !at.length
      ? 'none'
      : at.some(m.isBase)
        ? 'base'
        : at.some((r) => used.has(r))
          ? 'point'
          : 'idle'
    const where = `${condLabel(m.xCond)} ${x}${y == null || !m.yCond ? '' : ` · ${condLabel(m.yCond)} ${y}`}`
    const what = {
      base: 'the baseline',
      point: 'a curve point',
      idle: 'not on any curve',
      none: 'no samples'
    }[kind]
    return (
      <span
        key={`${x}|${y}`}
        style={styles.pos}
        title={`${where}: ${what}${at.length ? ` — ${valuesOf(at, 'cmpd', numeric).join(', ')}` : ''}`}
      >
        <span style={{ ...styles.pill, width: chipW, ...PILL[kind] }}>
          {kind === 'point' ? '✓' : kind === 'none' ? '–' : ''}
        </span>
      </span>
    )
  }
  // The axis titles ride with their chips: the across condition's title and chips stick to the
  // panel's top, the down one's to its left, so both stay in view as the grid scrolls under them.
  const grid = (
    <div style={styles.ginner}>
      <span style={{ ...styles.sticky, gridArea: 'corner', top: 0, left: 0, zIndex: 3 }} />
      <div data-pin="top" style={{ ...styles.sticky, gridArea: 'cols', top: 0 }}>
        <div style={{ ...styles.cols, gridTemplateColumns: track }}>
          {m.xChips.map((h) => (
            <span key={h.v} style={styles.head}>
              {headChip(m.xCond, h)}
            </span>
          ))}
        </div>
      </div>
      <div
        data-pin="left"
        style={{ ...styles.sticky, ...styles.rowsHead, gridArea: 'rows', left: 0 }}
      >
        <div style={styles.rows}>
          {m.yCond &&
            m.yChips.map((h) => (
              <span key={h.v} style={styles.head}>
                {headChip(m.yCond!, h)}
              </span>
            ))}
        </div>
      </div>
      <div
        style={{ ...styles.box, gridArea: 'box', gridTemplateColumns: track }}
        role="img"
        aria-label="Baseline grid: which positions are the baseline"
      >
        {m.gy.map((y) => m.gx.map((x) => cell(x, y)))}
      </div>
    </div>
  )

  // One axis — no time, or dose or time filtered down to a single value: no grid to read, so the
  // baseline is a condition row of chips, as in the other windows.
  return oneAxis ? (
    <Section
      style={{ ...styles.noRule, ...styles.rightCol }}
      title="Baseline"
      aside={
        <StatusNote kind="info" inline style={styles.headTip}>
          Select a condition value as the baseline
        </StatusNote>
      }
    >
      <Field layout="grid" label={condLabel(oneAxis)}>
        <span style={styles.chips}>{m.xChips.map((h) => headChip(oneAxis, h, minW))}</span>
      </Field>
    </Section>
  ) : (
    <Section
      style={{ ...styles.noRule, ...styles.rightCol }}
      title="Baseline"
      aside={
        <StatusNote kind="info" inline style={styles.headTip}>
          Select a condition group as the baseline
        </StatusNote>
      }
      grid={false}
    >
      {/* the heading and its tip stay; the grid scrolls (both ways) beneath them */}
      {/* the axis titles sit outside the scroll box, centred on what's visible, not on the grid */}
      <div style={styles.gframe}>
        <span style={{ ...styles.gtitle, gridArea: 'top' }}>{condLabel(m.xCond)}</span>
        {m.yCond && (
          <span style={{ ...styles.gtitle, gridArea: 'side', alignSelf: 'center' }}>
            <span style={styles.vertical}>{condLabel(m.yCond)}</span>
          </span>
        )}
        <div style={{ gridArea: 'scroll', minWidth: 0 }}>
          <FadeScroll maxHeight={240} onWidth={setAvail}>
            {grid}
          </FadeScroll>
        </div>
      </div>
    </Section>
  )
}
