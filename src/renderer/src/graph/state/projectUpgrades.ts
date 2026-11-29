/** Whether recent project files saved by an older release would be changed by opening them in this
 *  one: each read off the UI thread by upgradeCheck.worker, the answer cached per file and release. */
import { type ProjectHeader, upgradesDue } from '../project/project'
import type { Getter, Setter } from '../store'

/** Whether each of these recent files saved before the last upgrade is changed by it — read in
 *  full, off the UI thread (upgradeCheck.worker), one at a time, into recentUpgrades. The answer is
 *  kept per file and the release that saved it (localStorage), so a file is read once. */
export const UPGRADE_CHECK_KEY = 'omicexplorer-upgrade-check'
export let upgradeWorker: Worker | null = null
export let upgradeSeq = 0
export async function checkUpgrades(
  get: Getter,
  set: Setter,
  headers: Record<string, ProjectHeader>
): Promise<void> {
  let cache: Record<string, { sig: string; changes: boolean }> = {}
  try {
    cache = JSON.parse(localStorage.getItem(UPGRADE_CHECK_KEY) ?? '{}')
  } catch {
    // unreadable: checked afresh
  }
  const put = (path: string, changes: boolean): void =>
    set({ recentUpgrades: { ...get().recentUpgrades, [path]: changes } })
  for (const [path, h] of Object.entries(headers)) {
    if (!upgradesDue(h)) continue
    const sig = `${h.format ?? ''}|${h.savedBy ?? ''}|${h.createdWith ?? ''}`
    if (cache[path]?.sig === sig) {
      put(path, cache[path].changes)
      continue
    }
    try {
      const text = await window.api.readProject(path)
      upgradeWorker ??= new Worker(new URL('../project/upgradeCheck.worker.ts', import.meta.url), {
        type: 'module'
      })
      const w = upgradeWorker
      const id = ++upgradeSeq
      const changes = await new Promise<boolean | null>((resolve) => {
        const on = (e: MessageEvent<{ id: number; changes: boolean | null }>): void => {
          if (e.data.id !== id) return
          w.removeEventListener('message', on)
          resolve(e.data.changes)
        }
        w.addEventListener('message', on)
        w.postMessage({ id, text })
      })
      if (changes == null) continue
      put(path, changes)
      cache[path] = { sig, changes }
      try {
        localStorage.setItem(UPGRADE_CHECK_KEY, JSON.stringify(cache))
      } catch {
        // best-effort, like recents
      }
    } catch {
      // unreadable now: no answer, so no amber tag
    }
  }
}
