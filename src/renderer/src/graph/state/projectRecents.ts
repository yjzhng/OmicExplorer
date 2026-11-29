/** The project slice's recents part: the home page's recent projects — forgetting one, pruning
 *  missing files, reading their headers — and upgrading a file saved by an older release. */
import { reportError } from '../../shared/diagnostics'
import {
  deserializeProject,
  PROJECT_VERSION,
  type ProjectFile,
  projectHeader,
  type ProjectHeader,
  serializeProjectChunks
} from '../project/project'
import { removeRecent, saveRecents } from '../project/recents'
import type { Getter, GraphState, StoreSet } from '../store'
import { checkUpgrades } from './projectUpgrades'

/** The recent projects and upgrading a project file. */
export function projectRecentsSlice(
  set: StoreSet,
  get: Getter
): Pick<
  GraphState,
  'forgetRecent' | 'pruneMissingRecents' | 'loadRecentHeaders' | 'upgradeProject'
> {
  return {
    // ── recent projects ──────────────────────────────────────────────────────
    forgetRecent: (path) => {
      set({ recentProjects: removeRecent(get().recentProjects, path) })
    },
    pruneMissingRecents: async () => {
      const list = get().recentProjects
      if (list.length === 0 || typeof window.api.pathExists !== 'function') return
      try {
        const checks = await Promise.all(
          list.map((r) => window.api.pathExists(r.path).then((e) => e.exists))
        )
        const kept = list.filter((_, i) => checks[i])
        if (kept.length !== list.length) set({ recentProjects: saveRecents(kept) })
      } catch {
        // best-effort — leave recents untouched on any probe failure
      }
    },
    loadRecentHeaders: async () => {
      const paths = get().recentProjects.map((r) => r.path)
      if (paths.length === 0 || typeof window.api.readProjectHeads !== 'function') return
      try {
        const heads = await window.api.readProjectHeads(paths)
        const next: Record<string, ProjectHeader> = {}
        for (const [path, text] of Object.entries(heads)) if (text) next[path] = projectHeader(text)
        set({ recentHeaders: { ...get().recentHeaders, ...next } })
        void checkUpgrades(get, set, next)
      } catch {
        // best-effort — rows just go without a version tag
      }
    },
    upgradeProject: async (path) => {
      const s0 = get()
      const isOpen = s0.projectOpen && s0.projectPath === path
      try {
        const text = await window.api.readProject(path)
        const before = projectHeader(text)
        // The old file, untouched, beside the project — the way back if the rewrite misreads it.
        const backup = await window.api.backupProject(path, before.savedBy ?? 'unknown')
        if (isOpen) {
          // The open project was migrated when it was opened: saving it writes the current form.
          if (!(await get().saveProject())) return { error: get().saveError ?? 'save failed' }
          return { backup }
        }
        // Not open: read it as opening would (every migration applied), write it straight back.
        const proj = deserializeProject(text)
        // Header first, in the order the home page reads it back (projectHeader).
        const { format, version, createdWith, ...body } = proj
        const file: ProjectFile = {
          format,
          version,
          ...(typeof __APP_VERSION__ === 'string' ? { appVersion: __APP_VERSION__ } : null),
          ...(createdWith ? { createdWith } : null),
          ...body
        }
        await window.api.saveProject(path, serializeProjectChunks(file))
        set({
          recentHeaders: {
            ...get().recentHeaders,
            [path]: {
              format: PROJECT_VERSION,
              savedBy: file.appVersion ?? null,
              createdWith: createdWith ?? null
            }
          }
        })
        return { backup }
      } catch (e) {
        return { error: reportError(e, { where: 'upgrade-project', detail: path }) }
      }
    }
  }
}
