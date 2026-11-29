/** Settings › Database: the app-wide reference cache (UniProt annotations, STRING networks)
 *  — what's in it, from which versions, how big — updating and clearing it. The cache is shared by
 *  every project on this computer; annotations a project already fetched are saved with the
 *  project, so clearing only means downloading again at the next import. */
import { type ReactNode, useCallback, useEffect, useState } from 'react'
import { formatSize, REVEAL } from './fileLabels'
import { UI } from './theme'
import {
  confirmText,
  count,
  date,
  FOLD_KEY,
  GREEN,
  loadFolded,
  RED,
  RUNNING,
  type Step,
  type Summary,
  type Target,
  versionStatus
} from './refCache/cacheInfo'
import { styles } from './refCache/styles'
import { Btn, ConfirmDelete, Dotted, Section, Version } from './refCache/CacheControls'
import { SourceTable } from './refCache/SourceTable'
import { CacheBrowser } from './refCache/CacheBrowser'

export function AnnotationCache(): ReactNode {
  const [summary, setSummary] = useState<Summary | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [latest, setLatest] = useState<{ uniprot: string; string: string } | null>(null)
  const [checking, setChecking] = useState(false)
  /** the update running (one at a time): its row key and label, with its progress; then its
   *  outcome until the next */
  const [busy, setBusy] = useState<{ key: string; label: string } | null>(null)
  const [progress, setProgress] = useState('')
  const [outcome, setOutcome] = useState<{ text: string; error: boolean } | null>(null)
  const [confirming, setConfirming] = useState<Target | null>(null)
  const [folded, setFolded] = useState<Set<string>>(loadFolded)

  const load = useCallback(() => {
    window.api
      .refCacheSummary()
      .then((s) => {
        setSummary(s)
        setError(null)
      })
      .catch((e) => setError(String(e)))
  }, [])
  useEffect(load, [load])

  const toggle = (id: string) => () =>
    setFolded((prev) => {
      const next = new Set(prev)
      if (!next.delete(id)) next.add(id)
      try {
        localStorage.setItem(FOLD_KEY, JSON.stringify([...next]))
      } catch {
        /* storage unavailable — the folds just aren't remembered */
      }
      return next
    })

  const cancelConfirm = useCallback(() => setConfirming(null), [])
  const clear = (target: Target): void => {
    setConfirming(null)
    void window.api.clearRefCache(target).then(load)
  }
  // Progress of the update running: the UniProt pass counts proteins; a downstream source (KEGG,
  // COG, …) and STRING's download report a stage.
  useEffect(() => {
    const offAnnot = window.api.onRefCacheProgress(({ done, total, stage }) =>
      setProgress(stage ?? (total ? `${count(done)} / ${count(total)} proteins` : ''))
    )
    const offString = window.api.onStringProgress(({ stage, loaded, total }) =>
      setProgress(
        `Downloading ${stage}${total ? ` — ${Math.round((100 * loaded) / total)}%` : '…'}`
      )
    )
    return () => {
      offAnnot()
      offString()
    }
  }, [])

  /** Run updates one after another, each row's dot pulsing while it's its turn. */
  const runSteps = async (steps: Step[]): Promise<void> => {
    setOutcome(null)
    const fails: string[] = []
    let last = ''
    for (const [i, st] of steps.entries()) {
      setBusy({
        key: st.key,
        label: steps.length > 1 ? `Updating all (${i + 1}/${steps.length}) — ${st.label}` : st.label
      })
      setProgress('')
      try {
        const r = await st.job()
        if (r.error) fails.push(`${st.label}: ${r.error}`)
        else last = r.text
      } catch (e) {
        fails.push(`${st.label}: ${String(e)}`)
      }
    }
    setBusy(null)
    load()
    setOutcome(
      fails.length
        ? { text: fails.join(' · '), error: true }
        : {
            text: steps.length > 1 ? `Updated all ${steps.length} annotation sets.` : last,
            error: false
          }
    )
  }
  const sourceStep = (field: string, label: string): Step => ({
    key: `src:${field}`,
    label: `Updating ${label}`,
    job: async () => {
      const r = await window.api.updateRefCacheSource(field)
      return { text: `${label} updated for ${count(r.proteins)} proteins.`, error: r.error }
    }
  })
  const orgStep = (taxon: number): Step => ({
    key: `org:${taxon}`,
    label: `Updating STRING for taxon ${taxon}`,
    job: async () => {
      const r = await window.api.ensureStringOrg(taxon)
      return {
        text: r.cached
          ? `STRING for taxon ${taxon} is already the newest version (${r.version}).`
          : `STRING for taxon ${taxon} updated to version ${r.version}.`,
        error: r.error
      }
    }
  })

  const check = (): void => {
    setChecking(true)
    void window.api
      .refCacheLatest()
      .then(setLatest)
      .catch(() => setLatest({ uniprot: '', string: '' }))
      .finally(() => setChecking(false))
  }

  if (error) return <div style={styles.muted}>Couldn&apos;t read the cache: {error}</div>
  if (!summary) return <div style={styles.muted}>Reading the cache…</div>
  const uni = summary.uniprot
  const orgs = summary.string
  const total = (uni?.bytes ?? 0) + orgs.reduce((n, o) => n + o.bytes + o.oldBytes, 0)
  const oldBytes = orgs.reduce((n, o) => n + o.oldBytes, 0)
  const empty = !uni && orgs.length === 0
  const busyKey = busy?.key ?? null
  const ask = (t: Target) => () => setConfirming(t)
  const allSteps = [
    ...(uni?.sources ?? []).map((s) => sourceStep(s.field, s.label)),
    ...orgs.map((o) => orgStep(o.taxon))
  ]
  const open = (id: string): boolean => !folded.has(id)

  return (
    <>
      <div style={styles.bar}>
        <span style={styles.muted}>
          {empty ? 'Nothing cached yet.' : `${formatSize(total)} in total`}
        </span>
        <span style={{ flex: 1 }} />
        {!empty && (
          <button style={styles.btn} onClick={() => void window.api.openPath(summary.root)}>
            {REVEAL.folder}
          </button>
        )}
        <button
          style={styles.btn}
          onClick={check}
          disabled={checking}
          title="Ask UniProt and STRING for their current versions"
        >
          {/* Both labels share one grid cell, so the button keeps the longer one's width. */}
          <span style={styles.stack}>
            <span style={{ ...styles.stacked, visibility: checking ? 'hidden' : 'visible' }}>
              Check for newer versions
            </span>
            <span style={{ ...styles.stacked, visibility: checking ? 'visible' : 'hidden' }}>
              Checking…
            </span>
          </span>
        </button>
        {allSteps.length > 0 && (
          <button
            style={{ ...styles.btn, color: UI.info, ...(busy ? styles.disabled : null) }}
            disabled={!!busy}
            onClick={() => void runSteps(allSteps)}
            title="Fetch every annotation source again for the proteins that have it, and bring every STRING organism up to the newest version"
          >
            Update all
          </button>
        )}
      </div>
      {(busy || outcome) && (
        <div style={styles.status} role="status">
          <Dotted
            status={
              busy
                ? RUNNING
                : outcome?.error
                  ? { color: RED, label: 'Failed', pulse: false }
                  : { color: GREEN, label: 'Done', pulse: false }
            }
          >
            {busy ? `${busy.label}…${progress ? ` ${progress}` : ''}` : outcome?.text}
          </Dotted>
        </div>
      )}

      <Section
        title="UniProt annotations"
        summary={uni ? `${count(uni.accessions)} proteins · ${formatSize(uni.bytes)}` : 'empty'}
        open={open('uniprot')}
        onToggle={toggle('uniprot')}
        actions={
          uni && (
            <Btn danger disabled={!!busy} onClick={ask({ kind: 'uniprot' })}>
              Clear all
            </Btn>
          )
        }
      >
        {!uni ? (
          <div style={styles.muted}>No proteins cached.</div>
        ) : (
          <>
            <table style={styles.table}>
              <tbody>
                <tr>
                  <th style={styles.rowHead}>Proteins</th>
                  <td style={styles.td}>{count(uni.accessions)}</td>
                </tr>
                <tr>
                  <th style={styles.rowHead}>Release</th>
                  <td style={styles.td}>
                    {uni.releases.length === 0
                      ? '—'
                      : uni.releases.map((r, i) => (
                          <div key={r.release || i}>
                            <Dotted
                              status={versionStatus(r.release, latest ? latest.uniprot : null)}
                            >
                              <Version have={r.release} live={latest ? latest.uniprot : null} />
                              {uni.releases.length > 1 && (
                                <span style={styles.muted}> — {count(r.count)} proteins</span>
                              )}
                            </Dotted>
                          </div>
                        ))}
                  </td>
                </tr>
                <tr>
                  <th style={styles.rowHead}>Size</th>
                  <td style={styles.td}>
                    {formatSize(uni.bytes)} · updated {date(uni.updated)}
                  </td>
                </tr>
              </tbody>
            </table>

            <Section
              sub
              title="By species"
              summary={`${uni.species.length}`}
              open={open('uniprot-species')}
              onToggle={toggle('uniprot-species')}
            >
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th style={styles.colHead}>Taxon</th>
                    <th style={{ ...styles.colHead, ...styles.num }}>Proteins</th>
                    <th style={styles.colHead}>Release</th>
                    <th style={{ ...styles.colHead, ...styles.num }}>Size</th>
                    <th style={styles.colHead} />
                  </tr>
                </thead>
                <tbody>
                  {uni.species.map((sp) => (
                    <tr key={sp.taxon}>
                      <td style={styles.td}>
                        <Dotted
                          status={versionStatus(
                            sp.releases[0] ?? '',
                            latest ? latest.uniprot : null
                          )}
                        >
                          {sp.taxon || <span style={styles.muted}>not recorded</span>}
                        </Dotted>
                      </td>
                      <td style={{ ...styles.td, ...styles.num }}>{count(sp.count)}</td>
                      <td style={styles.td}>
                        {sp.releases.length === 0
                          ? '—'
                          : sp.releases.map((r, i) => (
                              <div key={r}>
                                <Version
                                  have={r}
                                  live={i === 0 && latest ? latest.uniprot : null}
                                />
                              </div>
                            ))}
                      </td>
                      <td style={{ ...styles.td, ...styles.num }}>≈ {formatSize(sp.bytes)}</td>
                      <td style={styles.actions}>
                        <Btn
                          danger
                          disabled={!!busy}
                          onClick={ask({ kind: 'uniprot-taxon', taxon: sp.taxon })}
                        >
                          Delete
                        </Btn>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {uni.species.some((sp) => !sp.taxon) && (
                <div style={styles.hint}>
                  A protein&apos;s taxon is recorded only when an import asked for STRING ids or
                  MSigDB.
                </div>
              )}
            </Section>

            {uni.sources.length > 0 && (
              <Section
                sub
                title="By source"
                summary={`${uni.sources.length}`}
                open={open('uniprot-sources')}
                onToggle={toggle('uniprot-sources')}
              >
                <SourceTable
                  uni={uni}
                  busy={busyKey}
                  onUpdate={(field, label) => void runSteps([sourceStep(field, label)])}
                />
                <div style={styles.hint}>
                  A protein is fetched again when UniProt has a newer release, or when the app has
                  changed how it reads a source (&ldquo;to refresh&rdquo;) — both at the next import
                  that asks for it, or now with Update.
                </div>
              </Section>
            )}

            {/* Closed until asked for (opening it reads the whole store), so its key is in the
                remembered set when OPEN, unlike the other sections'. */}
            <Section
              sub
              title="Browse proteins"
              summary={count(uni.accessions)}
              open={folded.has('uniprot-browse-open')}
              onToggle={toggle('uniprot-browse-open')}
            >
              <CacheBrowser uni={uni} />
            </Section>
          </>
        )}
      </Section>

      <Section
        title="STRING networks"
        summary={
          orgs.length
            ? `${orgs.length} organism${orgs.length === 1 ? '' : 's'} · ${formatSize(
                orgs.reduce((n, o) => n + o.bytes + o.oldBytes, 0)
              )}`
            : 'empty'
        }
        open={open('string')}
        onToggle={toggle('string')}
        actions={
          oldBytes > 0 && (
            <Btn danger disabled={!!busy} onClick={ask({ kind: 'string-old' })}>
              Remove older versions ({formatSize(oldBytes)})
            </Btn>
          )
        }
      >
        {orgs.length === 0 ? (
          <div style={styles.muted}>No organisms downloaded.</div>
        ) : (
          <>
            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={styles.colHead}>Taxon</th>
                  <th style={styles.colHead}>Version</th>
                  <th style={styles.colHead}>Gene names</th>
                  <th style={{ ...styles.colHead, ...styles.num }}>Size</th>
                  <th style={styles.colHead}>Downloaded</th>
                  <th style={styles.colHead} />
                </tr>
              </thead>
              <tbody>
                {orgs.map((o) => (
                  <tr key={o.taxon}>
                    <td style={styles.td}>
                      <Dotted
                        status={
                          busyKey === `org:${o.taxon}`
                            ? RUNNING
                            : !o.version
                              ? {
                                  color: RED,
                                  label: 'Incomplete download — Update to finish it',
                                  pulse: false
                                }
                              : versionStatus(o.version, latest ? latest.string : null)
                        }
                      >
                        {o.taxon}
                      </Dotted>
                    </td>
                    <td style={styles.td}>
                      {o.version ? (
                        <Version have={o.version} live={latest ? latest.string : null} />
                      ) : (
                        <span style={{ color: RED }}>incomplete</span>
                      )}
                    </td>
                    <td style={styles.td}>
                      {o.names ? 'yes' : <span style={styles.muted}>no</span>}
                    </td>
                    <td style={{ ...styles.td, ...styles.num }}>{formatSize(o.bytes)}</td>
                    <td style={styles.td}>{date(o.updated)}</td>
                    <td style={styles.actions}>
                      <Btn
                        update
                        disabled={!!busy}
                        onClick={() => void runSteps([orgStep(o.taxon)])}
                        title="Download the newest STRING version of this organism, if there is one"
                      >
                        Update
                      </Btn>
                      <Btn
                        danger
                        disabled={!!busy}
                        onClick={ask({ kind: 'string', taxon: o.taxon })}
                      >
                        Delete
                      </Btn>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={styles.hint}>
              Network plots read these files offline. Update (or the import&apos;s STRING download)
              brings an organism up to the newest version.
            </div>
          </>
        )}
      </Section>

      {confirming && (
        <ConfirmDelete
          {...confirmText(confirming)}
          onCancel={cancelConfirm}
          onConfirm={() => clear(confirming)}
        />
      )}
    </>
  )
}
