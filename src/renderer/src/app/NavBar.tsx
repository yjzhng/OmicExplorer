import { Panel } from '@xyflow/react'
import { useEffect, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { menuParts, useGeneMenuTabs } from '../dashboard/useGeneMenuTabs'
import { deriveTabs } from '../graph/results/groups'
import { NODE_SPECS } from '../graph/registry'
import { useGraph } from '../graph/store'
import { isStep, type StepNode } from '../graph/types'
import { GeneSelectMenu } from '../ui/genes/GeneSelectMenu'
import { ProjectFolderViewer } from '../ui/app/ProjectFolderViewer'
import { SaveAsMenu } from '../ui/app/SaveAsMenu'
import { StatusIcon, StatusNote } from '../ui/controls/StatusNote'
import { UI } from '../ui/app/theme'
import { useAppView } from '../ui/app/useAppView'
import { RUN_FACES, runButtonStyle, type RunState } from './runFaces'
import { styles } from './styles'
import { IconFolderTree, IconPencil, IconSave } from './NavIcons'
import { NavCaret, NavMenu } from './NavMenu'

/** Top-right button from the canvas to the results dashboard — the way there; the dashboard's
 *  "← Workflow" is the way back. With a plot tile selected, it opens that tile's tab. */
export function ResultsLink() {
  const setView = useAppView((s) => s.setView)
  const open = (): void => {
    const g = useGraph.getState()
    const tabs = new Set(deriveTabs(g.nodes, g.edges).map((t) => t.id))
    // the tile whose settings are open, else the one tile selected on the canvas
    const picked = g.nodes.filter((n) => n.selected && tabs.has(n.id))
    const tab =
      g.selectedId && tabs.has(g.selectedId)
        ? g.selectedId
        : picked.length === 1
          ? picked[0].id
          : null
    if (tab) useAppView.getState().openResultsTab(tab)
    else setView('results')
  }
  return (
    <Panel position="top-right">
      <button
        className="new-step-btn oe-view-btn oe-press"
        data-tour="results"
        style={styles.resultsLink}
        onClick={open}
        title="Open the results dashboard"
      >
        Results →
      </button>
    </Panel>
  )
}
/** The gene selector, in the top nav in both layouts: the selection it drives is shared by every
 *  plot, on the dashboard and in the form alike, so it sits with the app-wide controls rather than
 *  inside one view. */
export function NavGeneSelector() {
  // Only the results' gene names and annotations, so a plot's run (which stores a marker) doesn't
  // rebuild the menu — see menuParts.
  const tabs = useGeneMenuTabs(useGraph(useShallow(menuParts)))
  return <GeneSelectMenu tabs={tabs} />
}
/** Run/Stop the whole pipeline, mirroring a step tile's Run control. */
export function RunButton() {
  const nodes = useGraph((s) => s.nodes)
  const runningAll = useGraph((s) => s.runningAll)
  const runAll = useGraph((s) => s.runAll)
  const stopAll = useGraph((s) => s.stopAll)

  const runnable = nodes.filter((n): n is StepNode => isStep(n) && NODE_SPECS[n.data.kind].hasRun)
  const hasRunnable = runnable.length > 0
  const allDone = hasRunnable && runnable.every((n) => n.data.status === 'done')
  const anyError = runnable.some((n) => n.data.status === 'error')
  const state: RunState = runningAll ? 'stop' : allDone ? 'rerun' : anyError ? 'retry' : 'run'
  const rs = RUN_FACES[state]

  return (
    <>
      {/* While the whole pipeline runs, say so beside its Stop button. Positioned out of the
                row's flow, so it never shifts the centred gene selector. */}
      {runningAll && (
        // zero width, and the header's 12px gap cancelled, so the row lays out as if absent
        <span style={{ position: 'relative', width: 0, marginRight: -12, alignSelf: 'stretch' }}>
          <StatusNote
            kind="progress"
            inline
            style={{
              position: 'absolute',
              right: 6,
              top: '50%',
              transform: 'translateY(-50%)',
              fontSize: 12
            }}
          >
            Running…
          </StatusNote>
        </span>
      )}
      <button
        data-tour="run"
        style={{ ...runButtonStyle(state), opacity: !hasRunnable && !runningAll ? 0.5 : 1 }}
        disabled={!hasRunnable && !runningAll}
        onClick={() => (runningAll ? stopAll() : void runAll())}
        title={rs.title}
        aria-label={rs.title}
      >
        {rs.icon}
      </button>
    </>
  )
}
/** Opens the project-folder viewer on the active data folder; disabled when there's none on disk. */
export function FolderViewerButton() {
  const dataDir = useGraph((s) => s.dataDir)
  const dataDirMissing = useGraph((s) => s.dataDirMissing)
  const [open, setOpen] = useState(false)
  const usable = !!dataDir && !dataDirMissing
  const title = usable ? 'Project folder' : 'No project folder — add one from the folder chip'
  return (
    <>
      <button
        data-open={open}
        style={{ ...styles.navBtn, opacity: usable ? 1 : 0.5 }}
        disabled={!usable}
        onClick={() => setOpen(true)}
        title={title}
        aria-label={title}
      >
        <IconFolderTree />
      </button>
      {open && dataDir && <ProjectFolderViewer root={dataDir} onClose={() => setOpen(false)} />}
    </>
  )
}
/** Project name as a dropdown chip: switch to a recent project, open one, or start new.
 *  With no project open it shows a placeholder; the dropdown still offers open/new. */
export function ProjectMenu() {
  const projectOpen = useGraph((s) => s.projectOpen)
  const projectName = useGraph((s) => s.projectName)
  const projectPath = useGraph((s) => s.projectPath)
  const dirty = useGraph((s) => s.dirty)
  const saving = useGraph((s) => s.saving)
  const recents = useGraph((s) => s.recentProjects)
  const openProject = useGraph((s) => s.openProject)
  const newProject = useGraph((s) => s.newProject)
  const newFromTemplate = useGraph((s) => s.newFromTemplate)
  const forgetRecent = useGraph((s) => s.forgetRecent)
  const [open, setOpen] = useState(false)

  return (
    <div style={{ position: 'relative' }}>
      <button
        data-open={open}
        data-tour="project"
        style={{ ...styles.projectChip, color: projectOpen ? UI.text : UI.textMuted }}
        title="Project menu"
        onClick={() => setOpen((o) => !o)}
      >
        <span style={styles.projectChipName}>{projectOpen ? projectName : 'No project'}</span>
        {projectOpen &&
          (saving ? (
            // While a save is written: the spinner (on the compositor, so it turns regardless).
            <span style={styles.savingIcon} title="Saving…">
              <StatusIcon kind="progress" />
            </span>
          ) : (
            // Green only once the project is on disk with nothing pending: a project never saved
            // (no file yet) is unsaved even before its first edit.
            <span
              style={{
                ...styles.statusDot,
                background: dirty || !projectPath ? '#e2b93b' : '#3fb950'
              }}
              title={
                !projectPath ? 'Not saved yet' : dirty ? 'Unsaved changes' : 'All changes saved'
              }
            />
          ))}
        <NavCaret open={open} />
      </button>
      {open && <div style={styles.scrim} onClick={() => setOpen(false)} />}
      <NavMenu open={open} style={styles.projectMenu}>
        <div style={styles.menuHead}>Recent projects</div>
        {recents.length === 0 ? (
          <div style={styles.menuEmpty}>None yet</div>
        ) : (
          recents.map((r) => (
            <div
              key={r.path}
              style={{
                ...styles.menuRow,
                background: r.path === projectPath ? UI.panelAlt : 'transparent'
              }}
            >
              <button
                title={r.path}
                style={styles.menuRowOpen}
                onClick={() => {
                  void openProject(r.path)
                  setOpen(false)
                }}
              >
                <span style={styles.menuName}>{r.name}</span>
                <span style={styles.menuPath}>{r.path}</span>
              </button>
              <button
                style={styles.recentForget}
                title="Remove from recents"
                onClick={(e) => {
                  e.stopPropagation()
                  forgetRecent(r.path)
                }}
              >
                ✕
              </button>
            </div>
          ))
        )}
        <div style={styles.menuDivider} />
        <button
          style={styles.menuAction}
          onClick={() => {
            void openProject()
            setOpen(false)
          }}
        >
          Open project…
        </button>
        <button
          style={styles.menuAction}
          onClick={() => {
            void newProject()
            setOpen(false)
          }}
        >
          New project
        </button>
        <button
          style={styles.menuAction}
          onClick={() => {
            void newFromTemplate()
            setOpen(false)
          }}
        >
          New project from template…
        </button>
      </NavMenu>
    </div>
  )
}
/** Control chip: save / save-as / undo / redo, one bordered group split by dividers. */
export function ControlChip() {
  // A never-saved project has something to save even before its first edit (its first save
  // writes the file — saveProject routes to save-as).
  const dirty = useGraph((s) => s.dirty || !s.projectPath)
  const saveProject = useGraph((s) => s.saveProject)
  const [saveAsOpen, setSaveAsOpen] = useState(false)
  const canUndo = useGraph((s) => s.past.length > 0)
  const canRedo = useGraph((s) => s.future.length > 0)
  const undo = useGraph((s) => s.undo)
  const redo = useGraph((s) => s.redo)
  const saveError = useGraph((s) => s.saveError)
  const saveWarning = useGraph((s) => s.saveWarning)
  const clearSaveError = useGraph((s) => s.clearSaveError)
  // Cmd/Ctrl+S saves, as the save button does (nothing to save, or a save running → no-op);
  // with Shift it saves as a new project file (the save-as menu's first entry).
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.key.toLowerCase() !== 's') return
      e.preventDefault()
      const s = useGraph.getState()
      if (s.saving) return
      if (e.shiftKey) void s.saveProjectAs()
      else if (s.dirty || !s.projectPath) void s.saveProject()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
  return (
    <div style={{ ...styles.ctrlChip, position: 'relative' }}>
      {/* A failed save says why, just under the controls — as does a save whose folders couldn't
                all be renamed to match. Click to dismiss. */}
      {(saveError || saveWarning) && (
        <div style={styles.saveError} onClick={clearSaveError} title="Dismiss">
          <StatusNote kind={saveError ? 'error' : 'warn'} style={{ margin: 0 }}>
            {saveError ?? saveWarning}
          </StatusNote>
        </div>
      )}
      <button
        data-tour="save"
        style={{
          ...styles.ctrlBtn,
          color: saveError ? UI.err : dirty ? UI.text : UI.textMuted,
          opacity: dirty ? 1 : 0.5,
          cursor: dirty ? 'pointer' : 'default'
        }}
        title={dirty ? 'Save project' : 'All changes saved'}
        disabled={!dirty}
        onClick={() => void saveProject()}
      >
        <IconSave />
      </button>
      {/* Save as: a dropdown — a new project file, or a template (its sections expand in place). */}
      <div style={{ position: 'relative', display: 'flex' }}>
        <button
          style={styles.ctrlBtn}
          title="Save as project or template…"
          onClick={() => setSaveAsOpen((o) => !o)}
        >
          <span style={styles.saveAsWrap}>
            <IconSave />
            <span style={styles.pencilBadge}>
              <IconPencil />
            </span>
          </span>
        </button>
        {saveAsOpen && <div style={styles.scrim} onClick={() => setSaveAsOpen(false)} />}
        <NavMenu open={saveAsOpen} style={styles.saveAsMenu}>
          <SaveAsMenu onClose={() => setSaveAsOpen(false)} />
        </NavMenu>
      </div>
      <button
        style={{ ...styles.ctrlBtn, opacity: canUndo ? 1 : 0.4 }}
        title="Undo"
        disabled={!canUndo}
        onClick={undo}
      >
        ↺
      </button>
      <button
        style={{ ...styles.ctrlBtn, opacity: canRedo ? 1 : 0.4 }}
        title="Redo"
        disabled={!canRedo}
        onClick={redo}
      >
        ↻
      </button>
    </div>
  )
}
