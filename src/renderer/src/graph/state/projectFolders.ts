/** The project slice's folders part: each step's output folder (pinned names, the output layout),
 *  cleaning stray entries out of a data folder, and the open folder's list of input files. */
import { exclusiveDisk } from '../project/diskWrites'
import type { Getter, GraphState, StoreSet } from '../store'
import { graphOf, locationOf } from './shared'
import { pinOutDirs, planCleanupOf } from './projectDisk'

/** Output folders, data-folder clean-up and the input-file list. */
export function projectFoldersSlice(
  set: StoreSet,
  get: Getter
): Pick<
  GraphState,
  | 'outputDirFor'
  | 'planCleanup'
  | 'applyCleanup'
  | 'outputLayoutFor'
  | 'outputSubdirFor'
  | 'refreshDataFiles'
> {
  return {
    outputDirFor: (stepId) => {
      const loc = locationOf(get())
      if (!loc) return null
      const name = pinOutDirs(get, set, [stepId])[stepId]
      return name ? `${loc.scope.base}/output/${name}` : null
    },
    planCleanup: (folderId) => planCleanupOf(get(), folderId),
    applyCleanup: async (plan) => {
      const errors = await exclusiveDisk(() => window.api.removeInside(plan.root, plan.remove))
      // Deleted steps' output folder names are gone from disk: stop tracking them.
      set((s) => ({
        folders: s.folders.map((f) =>
          f.id !== plan.folderId
            ? f
            : {
                ...f,
                workflows: f.workflows.map((w) => {
                  const live = new Set(graphOf(s, f.id, w).nodes.map((n) => n.id))
                  const outDirs = Object.fromEntries(
                    Object.entries(w.outDirs ?? {}).filter(([id]) => live.has(id))
                  )
                  return { ...w, outDirs }
                })
              }
        )
      }))
      void get().refreshDataFiles()
      return errors
    },
    outputLayoutFor: (stepIds) => {
      const loc = locationOf(get())
      if (!loc) return null
      return { root: `${loc.scope.base}/output`, names: pinOutDirs(get, set, stepIds) }
    },
    outputSubdirFor: (stepId, folderId, workflowId) =>
      pinOutDirs(get, set, [stepId], folderId, workflowId)[stepId] ?? null,
    refreshDataFiles: async () => {
      const dir = get().dataDir
      if (!dir) {
        set({ inputFiles: [], dataDirMissing: false })
        return
      }
      // Existence check is best-effort: an older preload build (before a full restart)
      // may not expose pathExists yet, and a probe failure must never wipe the file
      // list — otherwise the Load dropdowns go empty even though the files are readable.
      let missing = false
      try {
        if (typeof window.api.pathExists === 'function') {
          missing = !(await window.api.pathExists(dir)).dir
        }
      } catch {
        missing = false
      }
      if (get().dataDir !== dir) return // switched folders while awaiting
      if (missing) {
        set({ inputFiles: [], dataDirMissing: true })
        // the Load tiles' files went with it: their status says so
        void get().checkLoads()
        return
      }
      const scope = locationOf(get())?.scope
      // Folders are best-effort: a main process from before a restart has no listWhere.
      const folders = await window.api.listDataFileFolders?.(dir, scope).catch(() => ({}))
      set({
        inputFiles: await window.api.listDataFiles(dir, scope),
        inputFileFolders: folders ?? {},
        dataDirMissing: false
      })
      void get().checkLoads()
    }
  }
}
