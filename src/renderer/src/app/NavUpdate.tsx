/**
 * The app-update readouts: the status line Settings › About shows (check, download, restart) and
 * the version tag the home page shows when a newer release is out.
 */
import type { UpdateInfo } from '../ui/app/useUpdateCheck'
import { styles } from './styles'

/** Settings › About › Updates: what the check found and the in-app update's progress — with its
 *  next step (Update now, Restart to update), or the release page when this copy can't update
 *  itself. */
export function UpdateStatus({ update }: { update: UpdateInfo }) {
  const { install } = update
  const link = (label: string) => (
    <a href={update.releaseUrl} target="_blank" rel="noreferrer" style={styles.aboutLink}>
      {label}
    </a>
  )
  if (install.phase === 'downloading')
    return (
      <span style={styles.aboutUpdate}>
        Downloading v{install.version ?? update.latest}…
        <span style={styles.updateBar}>
          <span style={{ ...styles.updateBarFill, width: `${install.percent ?? 0}%` }} />
        </span>
        <span style={styles.aboutMuted}>{install.percent ?? 0}%</span>
      </span>
    )
  if (install.phase === 'ready')
    return (
      <span style={styles.aboutUpdate}>
        <span style={styles.aboutDot} /> v{install.version} is ready
        <button style={styles.updatePrimary} onClick={update.restart}>
          Restart to update
        </button>
      </span>
    )
  if (update.checking) return <span style={styles.aboutMuted}>Checking…</span>
  if (install.phase === 'error')
    return (
      <span style={styles.aboutMuted}>
        Update failed: {install.message} {link('Download it instead')}
      </span>
    )
  if (update.updateAvailable)
    return (
      <span style={styles.aboutUpdate}>
        <span style={styles.aboutDot} /> v{update.latest} is available
        {install.unsupported ? (
          // the dash its own item, so the row's gap spaces it from both neighbours
          <>
            <span>—</span>
            {link('download')}
          </>
        ) : (
          <button style={styles.updatePrimary} onClick={update.download}>
            Update now
          </button>
        )}
      </span>
    )
  if (update.failed) return <span style={styles.aboutMuted}>Couldn’t check — try again later.</span>
  return <span style={styles.aboutMuted}>You’re on the latest version.</span>
}
/** The home namecard's update tag: starts the in-app update (or opens the release page when this
 *  copy can't update itself), then shows its progress and the restart. */
export function UpdateTag({ update }: { update: UpdateInfo }) {
  const { install } = update
  if (install.unsupported)
    return (
      <a
        href={update.releaseUrl}
        target="_blank"
        rel="noreferrer"
        style={styles.homeUpdateTag}
        title={`Download v${update.latest}`}
      >
        Update available · v{update.latest}
      </a>
    )
  const [label, title, onClick] =
    install.phase === 'downloading'
      ? [
          `Downloading v${install.version ?? update.latest} · ${install.percent ?? 0}%`,
          '',
          undefined
        ]
      : install.phase === 'ready'
        ? [`Restart to update · v${install.version}`, 'Quit, install it and reopen', update.restart]
        : install.phase === 'error'
          ? ['Update failed · try again', install.message ?? '', update.download]
          : [
              `Update available · v${update.latest}`,
              `Download and install v${update.latest}`,
              update.download
            ]
  return (
    <button
      style={{ ...styles.homeUpdateTag, ...styles.homeUpdateButton }}
      title={title}
      onClick={onClick}
      disabled={!onClick}
    >
      {label}
    </button>
  )
}
