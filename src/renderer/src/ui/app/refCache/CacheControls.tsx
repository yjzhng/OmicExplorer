/** Settings › Database's small pieces: a version with its check beside it, a status dot with its
 *  cell, the row action buttons, the fold-away section, and the delete confirm. */
import { type ReactNode, useEffect } from 'react'
import { StatusDot, type StatusInfo } from '../../../graph/canvas/StatusDot'
import { Section as UiSection } from '../../controls/Section'
import { UI } from '../theme'
import { styles } from './styles'
import { versionStatus } from './cacheInfo'

/** A version, with what the check found beside it. */
export function Version({ have, live }: { have: string; live: string | null }): ReactNode {
  if (!have) return <span style={styles.muted}>unknown</span>
  const st = versionStatus(have, live)
  return (
    <>
      {have}
      {live !== null && <span style={{ ...styles.tag, color: st.color }}> · {st.label}</span>}
    </>
  )
}

/** A status dot with the cell's content beside it. */
export function Dotted({
  status,
  children
}: {
  status: StatusInfo
  children: ReactNode
}): ReactNode {
  return (
    <span style={styles.dotted}>
      <StatusDot {...status} />
      <span>{children}</span>
    </span>
  )
}

/** An action button: `update` (blue) for one that fetches, `danger` (red) for one that deletes. */
export function Btn({
  children,
  onClick,
  disabled,
  danger,
  update,
  title
}: {
  children: ReactNode
  onClick: () => void
  disabled?: boolean
  danger?: boolean
  update?: boolean
  title?: string
}): ReactNode {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      style={{
        ...styles.small,
        ...(danger ? { color: UI.err } : null),
        ...(update ? { color: UI.info } : null),
        ...(disabled ? styles.disabled : null)
      }}
    >
      {children}
    </button>
  )
}

/** A fold-away block: a header (title, a one-line summary, its actions) over its table — the app's
 *  Section (ui/controls/Section) as a card, or nested in one (`sub`); open state remembered by the caller. */
export function Section({
  title,
  summary,
  actions,
  open,
  onToggle,
  sub,
  children
}: {
  title: string
  summary?: string
  actions?: ReactNode
  open: boolean
  onToggle: () => void
  /** a table inside a section (smaller header) */
  sub?: boolean
  children: ReactNode
}): ReactNode {
  return (
    <UiSection
      title={title}
      subtitle={summary}
      action={actions}
      open={open}
      onOpenChange={onToggle}
      variant={sub ? 'sub' : 'card'}
    >
      {children}
    </UiSection>
  )
}

/** The confirm a delete asks for, over the Settings window. Esc or the scrim cancels. */
export function ConfirmDelete({
  title,
  detail,
  onCancel,
  onConfirm
}: {
  title: string
  detail: string
  onCancel: () => void
  onConfirm: () => void
}): ReactNode {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      onCancel()
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [onCancel])
  return (
    <>
      <div style={styles.confirmScrim} onClick={onCancel} />
      <div style={styles.confirm} role="alertdialog" aria-label={title}>
        <div style={styles.confirmTitle}>{title}</div>
        <div style={styles.confirmText}>{detail}</div>
        <div style={styles.confirmButtons}>
          <button style={styles.btn} onClick={onCancel} autoFocus>
            Cancel
          </button>
          <button style={{ ...styles.btn, ...styles.danger }} onClick={onConfirm}>
            Delete
          </button>
        </div>
      </div>
    </>
  )
}
