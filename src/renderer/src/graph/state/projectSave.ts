/** The project slice's save part: save and save as (laying the folders out on disk), saving a
 *  template and starting a project from one, and the save error / warning. */
import { reportError } from '../../shared/diagnostics'
import { serializeProjectChunks } from '../project/project'
import { pushRecent } from '../project/recents'
import type { Getter, GraphState, StoreSet } from '../store'
import { buildTemplate, serializeTemplate, TEMPLATE_EXT } from '../project/template'
import { syncActiveSlot } from './shared'
import { applyDiskLayout } from './projectDisk'
import { buildMethods, methodsSheet } from '../methods/summary'
import {
  buildProjectFile,
  layoutWarning,
  savedHeader,
  saveErrorText,
  startFromTemplate,
  withParkedResults
} from './projectFile'

/** Saving the project and templates. */
export function projectSaveSlice(
  set: StoreSet,
  get: Getter
): Pick<
  GraphState,
  | 'clearSaveError'
  | 'saveProject'
  | 'saveProjectAs'
  | 'saveTemplate'
  | 'newFromTemplate'
  | 'exportMethods'
> {
  return {
    clearSaveError: () => set({ saveError: null, saveWarning: null }),
    saveProject: async () => {
      syncActiveSlot(get, set)
      if (!get().projectPath) return get().saveProjectAs()
      const path = get().projectPath as string
      set({ saving: true })
      let warnings: string[]
      try {
        warnings = await applyDiskLayout(get, set, 'rename')
        syncActiveSlot(get, set) // edits made while folders moved
        const file = await withParkedResults(buildProjectFile(get))
        await window.api.saveProject(path, serializeProjectChunks(file))
      } catch (err) {
        set({ saveError: saveErrorText(err) })
        return false
      } finally {
        set({ saving: false })
      }
      set({
        dirty: false,
        saveError: null,
        saveWarning: layoutWarning(warnings),
        recentProjects: pushRecent(get().recentProjects, { path, name: get().projectName }),
        recentHeaders: { ...get().recentHeaders, [path]: savedHeader(get) }
      })
      return true
    },
    saveProjectAs: async () => {
      const path = await window.api.pickProjectSavePath(get().projectName)
      if (!path) return false
      const name = (path.split(/[/\\]/).pop() ?? 'project').replace(/\.omicexplorer$/i, '')
      syncActiveSlot(get, set)
      const prevPath = get().projectPath
      // A folder that points into the session scratch (an example project's) would leave its data
      // there, removed on quit: on the first save it moves next to the project file — its input
      // files are in the project's data folder (scratch/<folder id>), which the save takes along.
      if (!prevPath) {
        const scratch = get().scratchRoot
        const here = path.replace(/[/\\][^/\\]*$/, '')
        const inScratch = (p: string): boolean =>
          !!scratch &&
          (p === scratch || p.startsWith(`${scratch}/`) || p.startsWith(`${scratch}\\`))
        if (get().folders.some((f) => f.path && inScratch(f.path))) {
          set({
            folders: get().folders.map((f) =>
              f.path && inScratch(f.path) ? { ...f, path: here } : f
            )
          })
          if (get().dataDir && inScratch(get().dataDir as string)) set({ dataDir: here })
        }
      }
      set({ projectPath: path, projectName: name })
      set({ saving: true })
      let warnings: string[]
      try {
        // First save: out of scratch. A new file: copy the data (the original keeps its own).
        warnings = await applyDiskLayout(
          get,
          set,
          !prevPath ? 'first' : prevPath !== path ? 'copy' : 'rename'
        )
        syncActiveSlot(get, set)
        const file = await withParkedResults(buildProjectFile(get))
        await window.api.saveProject(path, serializeProjectChunks(file))
      } catch (err) {
        set({ saveError: saveErrorText(err) })
        return false
      } finally {
        set({ saving: false })
      }
      set({
        dirty: false,
        saveError: null,
        saveWarning: layoutWarning(warnings),
        recentProjects: pushRecent(get().recentProjects, { path, name }),
        recentHeaders: { ...get().recentHeaders, [path]: savedHeader(get) }
      })
      return true
    },
    saveTemplate: async (sections) => {
      const path = await window.api.pickSavePath({
        defaultPath: `${get().projectName}.${TEMPLATE_EXT}`,
        ext: TEMPLATE_EXT,
        typeName: 'OmicExplorer template'
      })
      if (!path) return false
      syncActiveSlot(get, set)
      const name = (path.split(/[/\\]/).pop() ?? 'template').slice(0, -(TEMPLATE_EXT.length + 1))
      try {
        const tpl = buildTemplate(buildProjectFile(get), sections, name)
        await window.api.saveProject(path, serializeTemplate(tpl))
      } catch (err) {
        set({ saveError: saveErrorText(err) })
        return false
      }
      return true
    },
    exportMethods: async () => {
      // the window opens in the project's folder (beside its .omicexplorer file); an unsaved
      // project has none, so it opens where the system last saved
      const file = `${get().projectName} methods.xlsx`
      const at = get().projectPath
      const cutAt = at ? Math.max(at.lastIndexOf('/'), at.lastIndexOf('\\')) : -1
      const path = await window.api.pickSavePath({
        defaultPath: cutAt >= 0 ? `${at!.slice(0, cutAt + 1)}${file}` : file,
        ext: 'xlsx',
        typeName: 'Excel workbook'
      })
      if (!path) return false
      syncActiveSlot(get, set)
      const app = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : null
      const cut = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
      const sheet = methodsSheet(buildMethods(get().folders, app), {
        project: get().projectName,
        app
      })
      try {
        const res = await window.api.exportTables({
          baseDir: path.slice(0, cut),
          format: 'xlsx',
          items: [
            {
              relPath: path.slice(cut + 1),
              sheetName: 'Methods',
              columns: sheet.columns,
              rows: sheet.rows,
              layout: sheet.styles
            }
          ]
        })
        if (res.errors.length) throw new Error(res.errors.join('; '))
      } catch (err) {
        set({
          saveError: `Couldn't export the methods: ${reportError(err, { where: 'export-methods' })}`
        })
        return false
      }
      return true
    },
    newFromTemplate: async () => {
      if (!(await get().confirmDiscard('starting a new project'))) return
      set({ openError: null })
      try {
        const picked = await window.api.openTemplate()
        if (picked) startFromTemplate(get, set, picked.content)
      } catch (e) {
        set({ openError: `Couldn't open template: ${reportError(e, { where: 'open-template' })}` })
      }
    }
  }
}
