/**
 * Open an example project (catalog.ts) in place of the open one, as a new unsaved project: its
 * input files are written where an unsaved project keeps its own (the session scratch), so a
 * first save takes them along into the project's data folder, next to the project file (see
 * projectSave: a folder still in the scratch moves there).
 */
import { lastViewports, viewportKey } from '../canvasModel'
import { dataRootOf, workflowDirOf } from '../../graph/project/diskNames'
import { newFolder } from '../../graph/project/project'
import { buildWorkflowDoc } from '../../graph/project/workflowDoc'
import { loadSlot } from '../../graph/state/shared'
import { useGraph } from '../../graph/store'
import { reportError } from '../../shared/diagnostics'
import { useAppView } from '../../ui/app/useAppView'
import { canvasNav } from '../../ui/tutorial/canvasNav'
import { EXAMPLE_NEXT_ID, type Example, exampleFileNames, exampleGraph } from './catalog'

/** The chain's gap from the canvas's top-left corner when it opens. */
const MARGIN = 40

export async function openExample(ex: Example): Promise<void> {
  if (useGraph.getState().opening) return
  if (!(await useGraph.getState().confirmDiscard('opening an example project'))) return
  useGraph.setState({ opening: ex.title, openError: null })
  try {
    await openIt(ex)
  } catch (e) {
    // said on the Home page, not a silent no-op
    const msg = reportError(e, { where: 'open-example', detail: ex.id })
    useGraph.setState({ openError: `Couldn't open the example: ${msg}` })
  } finally {
    useGraph.setState({ opening: null })
  }
}

async function openIt(ex: Example): Promise<void> {
  const g = useGraph.getState()
  const scratch = g.scratchRoot ?? (await window.api.scratchDir())
  const files = await ex.files()

  // The folder points into the scratch (its data folder until the project is saved).
  const folderPath = `${scratch}/examples`
  await window.api.listInputFiles(folderPath)
  const folder = newFolder(folderPath, ex.title)
  const wf = folder.workflows[0]
  const root = dataRootOf(folder, { saved: false, projectName: ex.title, scratch })
  if (!root) return
  const wfDir = workflowDirOf(root, wf)
  // Lists (and makes) <workflow>/input, then the example's files go in it.
  await window.api.listInputFiles(wfDir)
  const names = exampleFileNames(ex)
  await window.api.writeWorkflow(`${wfDir}/input/${names.data}`, files.datamatrix)
  await window.api.writeWorkflow(`${wfDir}/input/${names.samplesheet}`, files.samplesheet)
  await window.api.writeWorkflow(`${wfDir}/input/${names.db}`, files.metadata)

  const { nodes, edges } = exampleGraph(ex)
  folder.workflows[0] = {
    ...wf,
    doc: buildWorkflowDoc({
      nodes,
      edges,
      nextId: EXAMPLE_NEXT_ID,
      groupLayouts: {},
      groupMeta: {}
    })
  }
  useGraph.setState({
    projectPath: null,
    projectName: ex.title,
    projectCreatedWith: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : null,
    projectOpen: true,
    folders: [folder],
    activeFolderId: folder.id,
    geneSets: [],
    dirty: false,
    inputFiles: [],
    inputFileFolders: {},
    scratchRoot: scratch
  })
  loadSlot(useGraph.getState, useGraph.setState, folder.id)
  // Opened at full size along the top-left, not fitted: the plots' tiles open out to the right.
  const view = { x: MARGIN, y: MARGIN, zoom: 1 }
  lastViewports.set(viewportKey(), view)
  canvasNav()?.setView(view)
  useAppView.getState().setView('canvas')
  await useGraph.getState().refreshDataFiles()
}
