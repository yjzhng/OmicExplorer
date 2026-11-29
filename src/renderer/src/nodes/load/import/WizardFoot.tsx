/**
 * The interactive import's footer: Back, then — by step — the samplesheet's "Everything is correct"
 * tick, Next with why it's blocked (the samplesheet's issues in its tooltip), or on the last step
 * the final confirmation and Confirm & save.
 */
import type { ReactNode } from 'react'

import { sheetIssueLines, type samplesheetIssues } from '../../../engine'
import { HoverTip } from '../../../ui/controls/InfoTip'
import type { CondCard } from './ConditionsStage'
import type { Stage } from './stages'
import { styles } from './styles'

export function WizardFoot({
  stage,
  condCard,
  canNext,
  nextBlock,
  sheetIssues,
  confirmedSheet,
  onConfirmedSheet,
  confirmed,
  onConfirmed,
  converting,
  onBack,
  onNext,
  onConvert
}: {
  stage: Stage
  condCard: CondCard
  canNext: boolean
  /** why Next is blocked ('' when it isn't) */
  nextBlock: string
  sheetIssues: ReturnType<typeof samplesheetIssues>
  confirmedSheet: boolean
  onConfirmedSheet: (on: boolean) => void
  confirmed: boolean
  onConfirmed: (on: boolean) => void
  converting: boolean
  onBack: () => void
  onNext: () => void
  onConvert: () => void
}): ReactNode {
  // The samplesheet's blocking problems, as the import would refuse them — kept off the page and
  // shown as the Next-block message's tooltip.
  const nextBlockDetail =
    stage === 3 && condCard === 1 && sheetIssues.length ? (
      <>
        Every condition in use needs a value for every sample, and dose, time and every condition
        switched to num must be numbers (a vehicle’s dose is 0):
        {sheetIssueLines(sheetIssues).map((line) => (
          <div key={line}>• {line}</div>
        ))}
      </>
    ) : null
  return (
    <div style={styles.foot}>
      {stage > 1 && (
        <button style={styles.btn} onClick={onBack}>
          ← Back
        </button>
      )}
      <div style={{ flex: 1 }} />
      {stage === 3 && condCard === 1 && (
        <label style={styles.confirm}>
          <input
            type="checkbox"
            checked={confirmedSheet}
            onChange={(e) => onConfirmedSheet(e.target.checked)}
          />
          Everything is correct
        </label>
      )}
      {stage === 3 && condCard === 0 ? null : stage < 5 ? (
        // (On the Conditions step's first card, its own arrow over the parked card is Next.)
        <>
          {nextBlock &&
            (nextBlockDetail ? (
              <HoverTip
                tip={nextBlockDetail}
                above
                style={{
                  ...styles.nextBlock,
                  cursor: 'help',
                  textDecoration: 'underline dotted'
                }}
              >
                {nextBlock}
              </HoverTip>
            ) : (
              <span style={styles.nextBlock}>{nextBlock}</span>
            ))}
          <button
            style={{ ...styles.btnPrimary, opacity: canNext ? 1 : 0.5 }}
            disabled={!canNext}
            onClick={onNext}
          >
            Next →
          </button>
        </>
      ) : (
        <>
          <label style={styles.confirm}>
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => onConfirmed(e.target.checked)}
            />
            Everything is correct
          </label>
          <button
            style={{ ...styles.btnPrimary, opacity: !confirmed || converting ? 0.5 : 1 }}
            disabled={!confirmed || converting}
            onClick={onConvert}
          >
            {converting ? 'Saving…' : 'Confirm & save'}
          </button>
        </>
      )}
    </div>
  )
}
