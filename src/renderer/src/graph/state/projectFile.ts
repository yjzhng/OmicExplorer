/** Building the project file from the session (and the header a save carries), starting a session
 *  from a template, and the messages a save reports. */
import { reportError } from '../../shared/diagnostics'
import { useAppView } from '../../ui/app/useAppView'
import {
  ParkedRef,
  PROJECT_VERSION,
  type ProjectFile,
  type ProjectHeader,
  withRelPaths
} from '../project/project'
import type { Getter, Setter } from '../store'
import { projectFromTemplate } from '../project/template'
import type { NodeResult } from '../types'
import { loadSlot, parkQueue } from './shared'
import { buildMethods } from '../methods/summary'

/** A failed save's reason, for the message by the Save button. */
export function saveErrorText(err: unknown): string {
  const msg = reportError(err, { where: 'save-project' })
  return `Couldn't save the project: ${msg.replace(/^Error invoking remote method '[^']+': /, '')}`
}
/** The project file with every parked workflow's results as a reference to its park file
 *  (ParkedRef): the main process copies the file's packed text into the save itself, so it's never
 *  read into the renderer and sent back. */
export async function withParkedResults(p: ProjectFile): Promise<ProjectFile> {
  await parkQueue // let any parking in flight settle first
  const folders = p.folders.map((f) => ({
    ...f,
    workflows: f.workflows.map((w) =>
      w.parked
        ? { ...w, results: new ParkedRef(w.parked) as unknown as Record<string, NodeResult> }
        : w
    )
  }))
  return { ...p, folders }
}
/** A save's folder problems as one message (null when there were none). */
/** Resolves once the browser has painted a frame — so a notice just set shows before work that
 *  holds the thread. At once where there's no frame to wait for (tests). */
export const paintFrame = (): Promise<void> =>
  typeof requestAnimationFrame === 'function'
    ? new Promise((done) => requestAnimationFrame(() => setTimeout(done, 0)))
    : Promise.resolve()

export const layoutWarning = (warnings: string[]): string | null =>
  warnings.length ? `Saved, but some folders weren't updated — ${warnings.join('; ')}` : null
/** Replace the session with a new, unsaved project made from a template's text. Its folders have
 *  no data folder yet — each is picked from the folder selector, as for a new project. */
export function startFromTemplate(get: Getter, set: Setter, text: string): void {
  const proj = projectFromTemplate(text)
  set({
    projectPath: null,
    projectName: 'Untitled project',
    projectCreatedWith: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : null,
    projectOpen: true,
    folders: proj.folders,
    activeFolderId: proj.activeFolderId,
    geneSets: proj.geneSets ?? [],
    dirty: false,
    inputFiles: [],
    inputFileFolders: {},
    openError: null
  })
  loadSlot(get, set, proj.activeFolderId)
  useAppView.getState().setView('canvas')
}
/** The header a file just saved from this session carries (for the home page's version tag). */
export function savedHeader(get: Getter): ProjectHeader {
  return {
    format: PROJECT_VERSION,
    savedBy: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : null,
    createdWith: get().projectCreatedWith
  }
}
export function buildProjectFile(get: Getter): ProjectFile {
  const s = get()
  const av = useAppView.getState()
  return {
    format: 'omicexplorer-project',
    version: PROJECT_VERSION,
    // Named when an older app version is asked to open this file (see deserializeProject).
    ...(typeof __APP_VERSION__ === 'string' ? { appVersion: __APP_VERSION__ } : null),
    ...(s.projectCreatedWith ? { createdWith: s.projectCreatedWith } : null),
    name: s.projectName,
    methods: buildMethods(s.folders, typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : null),
    folders: s.projectPath ? withRelPaths(s.folders, s.projectPath) : s.folders,
    activeFolderId: s.activeFolderId ?? s.folders[0]?.id ?? '',
    // Persist which page the user was on so opening the project resumes it (see openProject).
    view: av.view,
    resultsTab: av.resultsTab,
    geneSets: s.geneSets
  }
}
