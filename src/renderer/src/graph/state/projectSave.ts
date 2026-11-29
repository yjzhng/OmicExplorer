/** The project slice's save part: save and save as (laying the folders out on disk), saving a
 *  template and starting a project from one, and the save error / warning. */
import { reportError } from '../../shared/diagnostics'
import { serializeProjectChunks } from '../project/project'
import { pushRecent } from '../project/recents'
import type { Getter, GraphState, StoreSet } from '../store'
import { buildTemplate, serializeTemplate, TEMPLATE_EXT } from '../project/template'
import { syncActiveSlot } from './shared'
import { applyDiskLayout } from './projectDisk'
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
  'clearSaveError' | 'saveProject' | 'saveProjectAs' | 'saveTemplate' | 'newFromTemplate'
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
