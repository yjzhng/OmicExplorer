/** The project slice's open part: the home page and back, the discard prompt, starting a new project
 *  and opening one from disk (migrated, its parked results unpacked, its last view restored). */
import { reportError } from '../../shared/diagnostics'
import { useAppView } from '../../ui/app/useAppView'
import { loadLastView } from '../project/lastView'
import {
  deserializeProject,
  isNewerVersion,
  newProjectFile,
  projectHeader,
  relocateFolders,
  savedByVersion,
  storedResultsChunks,
  unpackResults
} from '../project/project'
import { loadRecents, pushRecent } from '../project/recents'
import type { Getter, GraphState, StoreSet } from '../store'
import { isTemplateText } from '../project/template'
import { loadSlot, nextParkSeq, PARK_SESSION, syncActiveSlot } from './shared'
import { paintFrame, startFromTemplate } from './projectFile'

/** Starting, opening and leaving a project. */
export function projectOpenSlice(
  set: StoreSet,
  get: Getter
): Pick<
  GraphState,
  'initProject' | 'goHome' | 'resumeProject' | 'confirmDiscard' | 'newProject' | 'openProject'
> {
  return {
    // ── project (.omicexplorer) → folders → workflows ────────────────────────
    initProject: () => {
      // Show the home page on launch; a project is created/opened from there.
      set({ recentProjects: loadRecents(), projectOpen: false })
      return window.api
        .scratchDir()
        .then((scratchRoot) => set({ scratchRoot }))
        .catch(() => undefined)
    },
    goHome: () => {
      // Flush live edits back into the project so switching away loses nothing.
      if (get().projectOpen) syncActiveSlot(get, set)
      set({ projectOpen: false })
    },
    resumeProject: () => {
      // The project's live state (nodes/edges/folders/dirty) is kept in memory by goHome, so
      // re-entering it simply re-shows the workspace — unsaved changes are still there. Guarded so it
      // is a no-op on a fresh launch with no in-memory project.
      if (get().folders.length > 0) set({ projectOpen: true })
    },
    confirmDiscard: async (action) => {
      // goHome keeps the project in memory, so "dirty" applies even from the Home screen.
      if (!get().dirty || get().folders.length === 0) return true
      const choice = await window.api.askSaveChanges(action)
      if (choice === 'cancel') return false
      if (choice === 'save') return get().saveProject()
      return true
    },
    newProject: async () => {
      if (!(await get().confirmDiscard('starting a new project'))) return
      const proj = newProjectFile()
      set({
        projectPath: null,
        projectName: proj.name,
        projectCreatedWith: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : null,
        projectOpen: true,
        folders: proj.folders,
        activeFolderId: proj.activeFolderId,
        geneSets: [],
        dirty: false,
        inputFiles: [],
        inputFileFolders: {}
      })
      loadSlot(get, set, proj.activeFolderId)
      // A fresh project always starts on the Workflow canvas.
      useAppView.getState().setView('canvas')
    },
    openProject: async (path) => {
      // One at a time: a click while a project is still loading (a big one takes seconds) is
      // ignored rather than starting it again.
      if (get().opening) return
      if (!(await get().confirmDiscard('opening another project'))) return
      set({ openError: null })
      let p = path ?? null
      // Shows the "Opening…" notice (App), and lets it paint before the reading and unpacking
      // below hold the thread.
      const loading = async (file: string): Promise<void> => {
        set({ opening: file })
        await paintFrame()
      }
      try {
        let text: string
        if (p) {
          await loading(p)
          text = await window.api.readProject(p)
        } else {
          const picked = await window.api.openProject()
          if (!picked) return
          p = picked.path
          await loading(p)
          text = picked.content
        }
        // Saved by a newer app: it may still open, so warn and carry on rather than refuse.
        const savedBy = savedByVersion(text)
        const current = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : null
        if (savedBy && current && isNewerVersion(savedBy, current)) {
          const file = p ? (p.split(/[/\\]/).pop() ?? p) : 'This project'
          await window.api.warnNewerProject(file, savedBy, current)
        }
        // A template opened as a project starts a new one from it — opening it in place would make
        // Save write a project over the template.
        if (isTemplateText(text)) {
          startFromTemplate(get, set, text)
          return
        }
        // Results stay packed for now: only the workflow opened is unpacked (below).
        const proj = deserializeProject(text, { packed: true })
        // Folders found next to the project by their saved relative paths (a project copied to
        // another machine with its folders) are used there — not an edit, so not dirty: the next
        // save writes their new full paths.
        if (p && typeof window.api.pathExists === 'function') {
          const isDir = (q: string): Promise<boolean> => window.api.pathExists(q).then((e) => e.dir)
          proj.folders = (await relocateFolders(proj.folders, p, isDir)).folders
        }
        // The project's display name follows its filename (like Save As), so renaming the
        // `.omicexplorer` file renames the project; fall back to the embedded name if the
        // path is somehow missing.
        const nameFromPath = p ? (p.split(/[/\\]/).pop() ?? '').replace(/\.omicexplorer$/i, '') : ''
        const projectName = nameFromPath || proj.name
        // Drop dangling path-less placeholder folders once at least one real (path-having) folder
        // exists — these are leftovers from a project's initial empty folder and only clutter the
        // selector as "(no path) —" rows. Always keep at least one folder.
        const hasReal = proj.folders.some((f) => f.path)
        const folders = hasReal ? proj.folders.filter((f) => f.path) : proj.folders
        // Resume where the user left off: the position remembered locally as they navigated (which
        // needs no save) wins over the one written into the file at its last save. Read it before
        // any set() below, since the position tracker starts overwriting it as state changes.
        const last = p ? loadLastView(p) : null
        const wantFolder = last?.folderId ?? proj.activeFolderId
        const activeFolderId = folders.some((f) => f.id === wantFolder) ? wantFolder : folders[0].id
        const folder = folders.find((f) => f.id === activeFolderId)
        const workflowId =
          last?.folderId === activeFolderId &&
          folder?.workflows.some((w) => w.id === last.workflowId)
            ? (last.workflowId ?? undefined)
            : undefined
        // Only the workflow opened is unpacked into memory; every other one is parked straight from
        // the file's packed text, and comes back when it's opened (as a workflow left is parked). A
        // project of several large workflows held all at once would run the renderer out of memory.
        const openId = workflowId ?? folder?.activeWorkflowId
        for (const f of folders)
          for (const w of f.workflows) {
            const stored = w.stored
            if (stored === undefined) continue
            delete w.stored
            if (!(f.id === activeFolderId && w.id === openId)) {
              const key = `wf-${PARK_SESSION}-${nextParkSeq()}`
              try {
                await window.api.parkWrite(key, storedResultsChunks(stored))
                w.parked = key
                continue
              } catch {
                // no park store (e.g. the screenshot harness): kept in memory, as before
              }
            }
            w.results = unpackResults(stored)
          }
        set({
          projectPath: p,
          projectName,
          projectCreatedWith: proj.createdWith ?? null,
          recentHeaders: p
            ? { ...get().recentHeaders, [p]: projectHeader(text) }
            : get().recentHeaders,
          projectOpen: true,
          folders,
          activeFolderId,
          geneSets: proj.geneSets ?? [],
          dirty: false,
          recentProjects: pushRecent(get().recentProjects, { path: p as string, name: projectName })
        })
        loadSlot(get, set, activeFolderId, workflowId)
        // …and the page (Workflow canvas vs Results dashboard) and its tab, instead of always
        // dropping onto the canvas.
        const av = useAppView.getState()
        av.setView(last?.view ?? proj.view ?? 'canvas')
        const tab = last ? last.resultsTab : proj.resultsTab
        if (tab) av.setResultsTab(tab)
        await get().refreshDataFiles()
      } catch (e) {
        // Surface the failure instead of a silent no-op (missing file, bad JSON, etc.).
        const msg = reportError(e, { where: 'open-project', detail: path })
        const missing = /ENOENT|no such file/i.test(msg)
        set({
          openError: p
            ? `Couldn't open ${p.split(/[/\\]/).pop() ?? p}: ${missing ? 'file not found' : msg}`
            : `Couldn't open project: ${msg}`
        })
      } finally {
        if (get().opening) set({ opening: null })
      }
    }
  }
}
