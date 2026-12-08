import type { Getter, GraphState, StoreSet } from '../store'
import { projectFoldersSlice } from './projectFolders'
import { projectOpenSlice } from './projectOpen'
import { projectSaveSlice } from './projectSave'
import { projectRecentsSlice } from './projectRecents'

/** The project file: new / open / save / save as / templates, its output folders, the recent projects. */
export function projectSlice(
  set: StoreSet,
  get: Getter
): Pick<
  GraphState,
  | 'outputDirFor'
  | 'planCleanup'
  | 'applyCleanup'
  | 'outputLayoutFor'
  | 'outputSubdirFor'
  | 'clearSaveError'
  | 'initProject'
  | 'goHome'
  | 'resumeProject'
  | 'confirmDiscard'
  | 'newProject'
  | 'openProject'
  | 'saveProject'
  | 'saveProjectAs'
  | 'saveTemplate'
  | 'newFromTemplate'
  | 'exportMethods'
  | 'refreshDataFiles'
  | 'forgetRecent'
  | 'pruneMissingRecents'
  | 'loadRecentHeaders'
  | 'upgradeProject'
> {
  return {
    ...projectFoldersSlice(set, get),
    ...projectOpenSlice(set, get),
    ...projectSaveSlice(set, get),
    ...projectRecentsSlice(set, get)
  }
}
