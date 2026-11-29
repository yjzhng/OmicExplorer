/**
 * The top bar's data-folder chip and workflow chip: each shows the active one and drops a menu to
 * switch, add, rename or delete.
 */
import { useState } from 'react'
import { useGraph } from '../graph/store'
import { IconTrash } from '../ui/controls/icons'
import { StatusIcon, StatusNote } from '../ui/controls/StatusNote'
import { UI } from '../ui/app/theme'
import { styles } from './styles'
import { IconEdit, IconFolder } from './NavIcons'
import { NavCaret, NavMenu } from './NavMenu'

/** The folder chip: shows the active folder and a dropdown to switch/add/delete. */
export function FolderChip() {
  const folders = useGraph((s) => s.folders)
  const activeFolderId = useGraph((s) => s.activeFolderId)
  const dataDirMissing = useGraph((s) => s.dataDirMissing)
  const switchFolder = useGraph((s) => s.switchFolder)
  const addFolder = useGraph((s) => s.addFolder)
  const deleteFolder = useGraph((s) => s.deleteFolder)
  const repathFolder = useGraph((s) => s.repathFolder)
  const moveFolder = useGraph((s) => s.moveFolder)
  const [open, setOpen] = useState(false)
  const active = folders.find((f) => f.id === activeFolderId) ?? null
  const label = active ? (active.path ? active.name : 'Select folder…') : 'no folder'

  return (
    <div style={{ position: 'relative' }}>
      <button
        id="oe-folder-chip"
        data-open={open}
        style={{ ...styles.chipSeg, ...(dataDirMissing ? styles.chipSegWarn : null) }}
        title={dataDirMissing ? `Folder not found: ${active?.path}` : active?.path || 'folder'}
        onClick={() => setOpen((o) => !o)}
      >
        <span style={{ ...styles.chipIcon, ...(dataDirMissing ? { color: UI.warn } : null) }}>
          {dataDirMissing ? <StatusIcon kind="warn" /> : <IconFolder />}
        </span>
        {label}
        <NavCaret open={open} />
      </button>
      {open && <div style={styles.scrim} onClick={() => setOpen(false)} />}
      <NavMenu open={open} style={styles.folderMenu} tour="folder-menu">
        {folders.map((f) => {
          const missing = f.id === activeFolderId && dataDirMissing
          // A path-less folder is an unset placeholder (a new project's first folder): no row of
          // its own — "＋ Add folder…" below sets its path in place (see addFolder).
          if (!f.path && !missing) return null
          return (
            <div
              key={f.id}
              style={{
                ...styles.folderRow,
                background: f.id === activeFolderId ? UI.panelAlt : 'transparent'
              }}
            >
              <button
                style={styles.folderPick}
                title={f.path || 'Select a data folder'}
                onClick={() => {
                  // A missing folder needs a folder picked for it; otherwise just switch to it.
                  if (missing || !f.path) void repathFolder(f.id)
                  else switchFolder(f.id)
                  setOpen(false)
                }}
              >
                {missing ? (
                  <StatusNote kind="warn" style={{ marginTop: 0, fontSize: 12 }}>
                    {f.name} — not found
                  </StatusNote>
                ) : (
                  <span style={styles.folderName}>{f.name}</span>
                )}
                <span style={{ ...styles.folderPath, ...(missing ? styles.pathWarn : null) }}>
                  {f.path || '—'}
                </span>
                {missing && (
                  <StatusNote kind="warn" style={{ marginTop: 2, fontWeight: 600 }}>
                    Click to re-select folder…
                  </StatusNote>
                )}
              </button>
              {!missing && (
                <button
                  style={styles.rowIconBtn}
                  title="Change location… (moves the project data; copies the input files used)"
                  aria-label="Change folder location"
                  onClick={() => {
                    void moveFolder(f.id)
                    setOpen(false)
                  }}
                >
                  <IconEdit />
                </button>
              )}
              <button
                style={{ ...styles.rowIconBtn, color: '#e15759' }}
                title={
                  folders.length > 1 ? 'Delete folder' : 'Delete folder (resets to an empty folder)'
                }
                aria-label="Delete folder"
                onClick={() => deleteFolder(f.id)}
              >
                <IconTrash />
              </button>
            </div>
          )
        })}
        <button
          style={styles.folderAdd}
          onClick={() => {
            void addFolder()
            setOpen(false)
          }}
        >
          ＋ Add folder…
        </button>
      </NavMenu>
    </div>
  )
}
/** Workflow chip: switch/rename/delete workflows in the active folder, or add one. */
export function WorkflowChip() {
  const folders = useGraph((s) => s.folders)
  const activeFolderId = useGraph((s) => s.activeFolderId)
  const activeWorkflowId = useGraph((s) => s.activeWorkflowId)
  const switchWorkflow = useGraph((s) => s.switchWorkflow)
  const addWorkflow = useGraph((s) => s.addWorkflow)
  const renameWorkflow = useGraph((s) => s.renameWorkflow)
  const deleteWorkflow = useGraph((s) => s.deleteWorkflow)
  const [open, setOpen] = useState(false)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameText, setRenameText] = useState('')

  const workflows = folders.find((f) => f.id === activeFolderId)?.workflows ?? []
  const active = workflows.find((w) => w.id === activeWorkflowId) ?? null

  const commitRename = (): void => {
    if (renamingId && renameText.trim()) renameWorkflow(renamingId, renameText.trim())
    setRenamingId(null)
  }

  return (
    <div style={{ position: 'relative' }}>
      <button
        data-open={open}
        style={styles.chipSeg}
        title="Workflow menu"
        onClick={() => setOpen((o) => !o)}
      >
        <span style={styles.chipIcon}>⎇</span>
        {active ? active.name : 'no workflow'}
        <NavCaret open={open} />
      </button>
      {open && (
        <div
          style={styles.scrim}
          onClick={() => {
            setOpen(false)
            setRenamingId(null)
          }}
        />
      )}
      <NavMenu open={open} style={styles.projectMenu}>
        <div style={styles.menuHead}>Workflows</div>
        {workflows.map((w) => (
          <div
            key={w.id}
            style={{
              ...styles.folderRow,
              background: w.id === activeWorkflowId ? UI.panelAlt : 'transparent'
            }}
          >
            {renamingId === w.id ? (
              <input
                autoFocus
                style={styles.renameInput}
                value={renameText}
                onChange={(e) => setRenameText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitRename()
                  else if (e.key === 'Escape') setRenamingId(null)
                }}
                onBlur={commitRename}
              />
            ) : (
              <button
                style={styles.folderPick}
                onClick={() => {
                  switchWorkflow(w.id)
                  setOpen(false)
                }}
              >
                <span style={styles.folderName}>{w.name}</span>
              </button>
            )}
            <button
              style={styles.rowIconBtn}
              title="Rename workflow"
              aria-label="Rename workflow"
              onClick={() => {
                setRenamingId(w.id)
                setRenameText(w.name)
              }}
            >
              <IconEdit />
            </button>
            {workflows.length > 1 && (
              <button
                style={{ ...styles.rowIconBtn, color: '#e15759' }}
                title="Delete workflow"
                aria-label="Delete workflow"
                onClick={() => deleteWorkflow(w.id)}
              >
                <IconTrash />
              </button>
            )}
          </div>
        ))}
        <button
          style={styles.folderAdd}
          onClick={() => {
            addWorkflow()
            setOpen(false)
          }}
        >
          ＋ New workflow
        </button>
      </NavMenu>
    </div>
  )
}
