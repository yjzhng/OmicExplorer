/** The project's folders on disk: pinning each step's output folder name, planning the clean-up of
 *  a data folder's stray entries, and laying the data / workflow / output folders out to match the
 *  project (first save, save as a copy, renames). */
import { dataFolderName, dataRootOf, outDirName, pathSeg, planRenames } from '../project/diskNames'
import { exclusiveDisk } from '../project/diskWrites'
import type { ProjectFolder, ProjectWorkflow } from '../project/project'
import { categoryOf, stepTitle } from '../registry'
import type { Getter, GraphState, Setter } from '../store'
import type { LoadConfig } from '../config/load'
import { type CleanupPlan, graphOf } from './shared'

/** Pin output/ folder names for these processing steps of a workflow (the active one by default;
 *  first use takes the step's current name); returns each one's name. Not undoable and doesn't
 *  dirty the project — a name not yet saved is simply re-derived from the step's name next time. */
export function pinOutDirs(
  get: Getter,
  set: Setter,
  stepIds: string[],
  folderId: string | null = get().activeFolderId,
  workflowId: string | null = get().activeWorkflowId
): Record<string, string> {
  const s = get()
  const folder = s.folders.find((f) => f.id === folderId)
  const wf = folder?.workflows.find((w) => w.id === workflowId)
  if (!folder || !wf) return {}
  const titles = stepTitlesOf(s, folder.id, wf)
  const outDirs = { ...(wf.outDirs ?? {}) }
  const names: Record<string, string> = {}
  let changed = false
  for (const id of stepIds) {
    const title = titles.get(id)
    if (title == null) continue
    if (!outDirs[id]) {
      outDirs[id] = outDirName(outDirs, id, title)
      changed = true
    }
    names[id] = outDirs[id]
  }
  if (changed)
    set({
      folders: s.folders.map((f) =>
        f.id !== folder.id
          ? f
          : { ...f, workflows: f.workflows.map((w) => (w.id === wf.id ? { ...w, outDirs } : w)) }
      )
    })
  return names
}
/** A folder's entries, or none when it can't be read (missing). */
export async function entriesOf(
  dir: string
): Promise<Array<{ name: string; path: string; dir: boolean }>> {
  try {
    return await window.api.listDir(dir)
  } catch {
    return []
  }
}
/**
 * Everything under a data folder's project data folder that the project no longer uses: folders of
 * workflows it no longer has; in each workflow's folder, anything besides input/ and output/; input
 * files no Load tile of that workflow reads; output folders of steps it no longer has. A live
 * step's output folder is kept whole (its run tables and your downloads). Names are compared
 * ignoring case, as a Mac disk does.
 */
export async function planCleanupOf(s: GraphState, folderId: string): Promise<CleanupPlan | null> {
  const f = s.folders.find((x) => x.id === folderId)
  if (!f) return null
  const root = dataRootOf(f, {
    saved: !!s.projectPath,
    projectName: s.projectName,
    scratch: s.scratchRoot
  })
  if (!root) return null
  const lc = (n: string): string => n.toLowerCase()
  const remove: string[] = []
  const wfByDir = new Map(f.workflows.map((w) => [lc(w.dir ?? pathSeg(w.name, 'Workflow')), w]))
  for (const e of await entriesOf(root)) {
    const w = e.dir ? wfByDir.get(lc(e.name)) : undefined
    if (!w) {
      remove.push(e.path)
      continue
    }
    const nodes = graphOf(s, f.id, w).nodes
    for (const sub of await entriesOf(e.path)) {
      if (sub.dir && lc(sub.name) === 'input') {
        const refs = new Set<string>()
        for (const n of nodes)
          if (n.data.kind === 'load') {
            const c = n.data.config as LoadConfig
            for (const name of [c.matrix, c.data, c.samplesheet, c.db]) if (name) refs.add(lc(name))
          }
        for (const file of await entriesOf(sub.path))
          if (!refs.has(lc(file.name))) remove.push(file.path)
      } else if (sub.dir && lc(sub.name) === 'output') {
        // The live steps' folders: their pinned names, else (not written to yet) their names now.
        const live = new Set(nodes.map((n) => n.id))
        const keep = new Set<string>()
        for (const [id, d] of Object.entries(w.outDirs ?? {})) if (live.has(id)) keep.add(lc(d))
        for (const n of nodes)
          if (!w.outDirs?.[n.id] && categoryOf(n.data.kind) === 'processing')
            keep.add(lc(pathSeg(stepTitle(n), 'Step')))
        // Kept too: a flat batch export's files of a live step (`<step>__<file>`) and its
        // `selected/` folder, written straight into output/.
        const used = (out: { name: string; dir: boolean }): boolean =>
          out.dir
            ? keep.has(lc(out.name)) || lc(out.name) === 'selected'
            : [...keep].some((k) => lc(out.name).startsWith(`${k}__`))
        for (const out of await entriesOf(sub.path)) if (!used(out)) remove.push(out.path)
      } else remove.push(sub.path)
    }
  }
  return { folderId, root, remove }
}
/** A workflow's step names, by id. */
export function stepTitlesOf(
  s: GraphState,
  folderId: string,
  wf: ProjectWorkflow
): Map<string, string> {
  return new Map(graphOf(s, folderId, wf).nodes.map((n) => [n.id, stepTitle(n)]))
}
/**
 * Bring the disk in line with the project as it's being saved (see graph/project/project/diskNames.ts), per data
 * folder: first the project data folder itself — moved out of scratch on the first save, copied to
 * the new name on Save as (the original project keeps its own), else renamed after the project —
 * then each renamed workflow's folder, then each renamed step's output/ folder. Runs with file
 * writes held back (graph/project/project/diskWrites.ts). Records the names that resulted (a failed move keeps the
 * old one) and returns what couldn't be done, for the save to report.
 */
export async function applyDiskLayout(
  get: Getter,
  set: Setter,
  mode: 'first' | 'copy' | 'rename'
): Promise<string[]> {
  return exclusiveDisk(async () => {
    const warnings: string[] = []
    const fail = (what: string, err?: string): void => {
      warnings.push(err ? `${what}: ${err}` : what)
    }
    const nameOf = (p: string): string => p.split(/[/\\]/).pop() ?? p
    const want = dataFolderName(get().projectName)
    const scratch = get().scratchRoot
    const folders: ProjectFolder[] = []
    for (const f of get().folders) {
      if (!f.path) {
        folders.push(f)
        continue
      }
      // 1 · the project data folder
      let dataName = f.dataName ?? want
      if (mode === 'first') {
        if (scratch) {
          const [r] = await window.api.applyDirOps([
            { from: `${scratch}/${f.id}`, to: `${f.path}/${want}`, mode: 'move', unique: true }
          ])
          dataName = r.ok && !r.skipped ? nameOf(r.to) : want
          if (!r.ok) fail(`Couldn't move this session's files into ${f.path}`, r.error)
        } else dataName = want
      } else if (mode === 'copy' && f.dataName) {
        const [r] = await window.api.applyDirOps([
          { from: `${f.path}/${f.dataName}`, to: `${f.path}/${want}`, mode: 'copy', unique: true }
        ])
        if (r.ok) dataName = r.skipped ? want : nameOf(r.to)
        else
          fail(`Couldn't copy ${f.dataName} to ${want} (still shared with the original)`, r.error)
      } else if (f.dataName && f.dataName !== want) {
        const [r] = await window.api.applyDirOps([
          { from: `${f.path}/${f.dataName}`, to: `${f.path}/${want}`, mode: 'rename' }
        ])
        if (r.ok) dataName = want
        else fail(`Couldn't rename ${f.dataName} to ${want}`, r.error)
      }
      const root = `${f.path}/${dataName}`

      // 2 · workflow folders
      const wfPlan = planRenames(
        f.workflows.map((w) => ({
          key: w.id,
          dir: w.dir ?? pathSeg(w.name, 'Workflow'),
          want: pathSeg(w.name, 'Workflow')
        }))
      )
      const wfMoves = wfPlan.filter((p) => p.to !== p.dir)
      const wfRes = await window.api.applyDirOps(
        wfMoves.map((p) => ({ from: `${root}/${p.dir}`, to: `${root}/${p.to}`, mode: 'rename' }))
      )
      const dirOf = new Map(wfPlan.map((p) => [p.key, p.to]))
      wfMoves.forEach((p, i) => {
        if (wfRes[i].ok) return
        dirOf.set(p.key, p.dir)
        fail(`Couldn't rename workflow folder ${p.dir} to ${p.to}`, wfRes[i].error)
      })

      // 3 · each workflow's step output folders
      const workflows: ProjectWorkflow[] = []
      for (const w of f.workflows) {
        const dir = dirOf.get(w.id) ?? w.dir
        const titles = stepTitlesOf(get(), f.id, w)
        // A deleted step's folder stays on disk; it just stops being tracked.
        const tracked = Object.entries(w.outDirs ?? {}).filter(([id]) => titles.has(id))
        const outPlan = planRenames(
          tracked.map(([id, d]) => ({ key: id, dir: d, want: pathSeg(titles.get(id)!, 'Step') }))
        )
        const outMoves = outPlan.filter((p) => p.to !== p.dir)
        const out = `${root}/${dir}/output`
        const outRes = await window.api.applyDirOps(
          outMoves.map((p) => ({ from: `${out}/${p.dir}`, to: `${out}/${p.to}`, mode: 'rename' }))
        )
        const outDirs = Object.fromEntries(outPlan.map((p) => [p.key, p.to]))
        outMoves.forEach((p, i) => {
          if (outRes[i].ok) return
          outDirs[p.key] = p.dir
          fail(`Couldn't rename output folder ${p.dir} to ${p.to}`, outRes[i].error)
        })

        workflows.push({ ...w, dir, outDirs })
      }
      folders.push({ ...f, dataName, workflows })
    }
    set({ folders })
    return warnings
  })
}
