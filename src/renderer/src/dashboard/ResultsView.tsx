/** The results dashboard: one tab per plot group (see deriveTabs), each a reconfigurable grid
 *  of panel tiles. Replaces the old two-level (section pill → tile tab) OutputDock
 *  that showed a single plot at a time. Grouping is derived from the pipeline DAG;
 *  tile layout is drag/resizable in edit mode (persisted with the workflow later). */
import { Fragment, type ReactNode, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  type AnalysisGroup,
  deriveTabs,
  expandMembers,
  tabTitles,
  topoStepOrder
} from '../graph/results/groups'
import { safeTileName } from '../graph/registry'
import { useGraph } from '../graph/store'
import { isStep, type NodeResult, type PanelLayoutItem } from '../graph/types'
import { useAppSettings } from '../ui/app/useAppSettings'
import { useAppView } from '../ui/app/useAppView'
import { FacetContextBar } from './FacetContextBar'
import { autoLayout, geometryChanged, type PanelLayout, reconcileLayout } from './panels'
import { styles } from './resultsViewStyles'
import { TabChipCue } from './TabChipCue'
import { TabMenu } from './TabMenu'
import { GroupPane } from './GroupPane'

/** The comparison strings a run produced (compare/contrast), else none. */
function groupComparisons(group: AnalysisGroup, results: Record<string, NodeResult>): string[] {
  const r = results[group.rootId]
  if (r?.kind === 'compare') return r.cmp.comparisons
  if (r?.kind === 'contrast') return r.ctr.comparisons
  return []
}

/** Full comparison list for the tab's hover tooltip (the label itself is trimmed). */
function groupTitle(group: AnalysisGroup, results: Record<string, NodeResult>): string {
  const comps = groupComparisons(group, results)
  return comps.length ? comps.join(', ') : group.label
}

export function ResultsView(): ReactNode {
  const nodes = useGraph((s) => s.nodes)
  const edges = useGraph((s) => s.edges)
  const results = useGraph((s) => s.results)
  const groupLayouts = useGraph((s) => s.groupLayouts)
  const setGroupLayout = useGraph((s) => s.setGroupLayout)
  const resetGroupLayout = useGraph((s) => s.resetGroupLayout)
  const groupMeta = useGraph((s) => s.groupMeta)
  const reorderGroups = useGraph((s) => s.reorderGroups)
  // Active tab lives in the app-view store (not local state) so it survives Results unmounting
  // when you switch to the canvas — returning lands on the same tab, not the first.
  const activeId = useAppView((s) => s.resultsTab)
  const setResultsTab = useAppView((s) => s.setResultsTab)
  const toWorkflow = useAppView((s) => s.backToWorkflow)
  // Back to the canvas — the counterpart of the canvas's "Results →" button. The tile of the tab
  // you were on gets a cue there, so it's found again in a large workflow.
  const backToWorkflow = (
    <button
      className="oe-view-btn oe-press"
      style={styles.backBtn}
      onClick={toWorkflow}
      title="Back to the workflow canvas"
    >
      ← Workflow
    </button>
  )
  // Tab being dragged (rootId) and the insertion index a drop would land at (0..n), for the live
  // placeholder shown between tabs while dragging.
  const [dragId, setDragId] = useState<string | null>(null)
  const [dropIndex, setDropIndex] = useState<number | null>(null)

  // One tab per plot group, named after it (tabTitles).
  const groups = useMemo(() => {
    const derived = deriveTabs(nodes, edges)
    // Default order follows workflow TOPOLOGY (upstream analyses first, then the plot groups
    // under each), not creation order.
    const topo = topoStepOrder(nodes, edges)
    const rank = new Map(topo.map((id, i) => [id, i]))
    const rankOf = (g: AnalysisGroup): number =>
      (rank.get(g.rootId) ?? Infinity) * 1e6 + (rank.get(g.id) ?? 0)
    // A user-set `order` (from drag-reorder) wins — the tab's own, else (a workflow from before
    // tabs were per plot group) its step's; otherwise the topological rank.
    const orderOf = (g: AnalysisGroup): number =>
      groupMeta[g.id]?.order ?? groupMeta[g.rootId]?.order ?? Infinity
    return derived
      .map((g) => ({ g, rank: rankOf(g), order: orderOf(g) }))
      .sort((a, b) => a.order - b.order || a.rank - b.rank)
      .map((x) => x.g)
  }, [nodes, edges, groupMeta])
  const titles = useMemo(() => tabTitles(groups, nodes), [groups, nodes])

  // Whether the tabs overflow their row: then a menu button at its right end lists every tab, to
  // jump to one or drag it to a new place (TabMenu).
  const tabsRef = useRef<HTMLDivElement>(null)
  const [overflow, setOverflow] = useState(false)
  useLayoutEffect(() => {
    const el = tabsRef.current
    if (!el) return
    const check = (): void => setOverflow(el.scrollWidth > el.clientWidth + 1)
    check()
    const ro = new ResizeObserver(check)
    ro.observe(el)
    return () => ro.disconnect()
  }, [groups, titles])

  // Drop `fromId` into insertion slot `index` (0..n in the current order) and persist.
  const dropTabAt = (fromId: string, index: number): void => {
    const ids = groups.map((g) => g.id)
    const from = ids.indexOf(fromId)
    if (from < 0) return
    ids.splice(from, 1)
    // Removing the dragged tab shifts later slots left by one.
    const to = from < index ? index - 1 : index
    if (to === from) return // no-op (dropped back onto its own slot)
    ids.splice(to, 0, fromId)
    reorderGroups(ids)
  }
  const endDrag = (): void => {
    setDragId(null)
    setDropIndex(null)
  }
  // (A remembered tab from before tabs were per plot group names its step: its first plot group.)
  const active =
    groups.find((g) => g.id === activeId) ??
    groups.find((g) => g.rootId === activeId) ??
    groups[0] ??
    null
  // The open tab's tiles as arranged by hand, if they are: "Reset layout" lays them out again as a
  // new tab would be (`plotsPerRow` across, in member order — and so would follow that setting
  // again).
  const perRow = useAppSettings((s) => s.plotsPerRow)
  const activeSaved = active
    ? ((groupLayouts[active.id] ?? groupLayouts[active.rootId]) as PanelLayout | undefined)
    : undefined
  const activeIds = active ? expandMembers(active.memberIds, nodes) : []
  const arranged =
    !!activeSaved &&
    geometryChanged(reconcileLayout(activeSaved, activeIds, perRow), autoLayout(activeIds, perRow))
  const resetLayout = (): void => {
    if (!active) return
    // Its own layout goes; one it reads from its step (a workflow from before tabs were per plot
    // group, shared with that step's other tabs) is left alone — this tab gets the default instead.
    if (active.rootId !== active.id && groupLayouts[active.rootId])
      setGroupLayout(active.id, autoLayout(activeIds, perRow) as PanelLayoutItem[])
    else resetGroupLayout(active.id)
  }
  // Tabs are kept alive once opened: building a tab's plots costs ~1s, and
  // unmounting on every switch made you pay it again each time you came back.
  // Panes are only created on first visit, so unopened tabs still cost nothing.
  // Results changing (a re-run) flows into the mounted panes as new props, and
  // leaving Results unmounts the lot — so nothing here can go stale.
  const [visited, setVisited] = useState<string[]>([])
  const openTab = (id: string): void => {
    // Remember the tab being left as well as the one being opened, so the pane we are
    // navigating away from stays mounted (that is the whole point of keeping them).
    const keep = [...visited, active?.id, id].filter((v): v is string => !!v)
    setVisited([...new Set(keep)])
    setResultsTab(id)
  }

  const nodeById = useMemo(() => new Map(nodes.filter(isStep).map((n) => [n.id, n])), [nodes])
  // Clicking the open tab again renames it — its plot group's name, the same name the group's
  // canvas tile shows (and its downloads' folder takes). Enter / leaving the field saves, Esc
  // cancels; an empty name goes back to the default (the step it reads from).
  const renameNode = useGraph((s) => s.renameNode)
  // `width`: the tab's own, so the field takes its place without growing the chip.
  const [renaming, setRenaming] = useState<{
    id: string
    draft: string
    width: number
  } | null>(null)
  const commitTabName = (): void => {
    if (renaming) renameNode(renaming.id, safeTileName(renaming.draft).trim())
    setRenaming(null)
  }

  if (groups.length === 0) {
    return (
      <div style={styles.view}>
        <div style={styles.tabRow}>{backToWorkflow}</div>
        <div style={styles.empty}>
          No plots yet. Add a Clean data, Compare, or Contrast step with its plots on the canvas.
        </div>
      </div>
    )
  }

  return (
    <div style={styles.view}>
      <div style={styles.header}>
        <div style={styles.tabRow}>
          {backToWorkflow}
          {/* Named like the condition switchers below ("DOSE", "TIME", …): this row picks the plot
              group. */}
          <span style={styles.tabLabel}>Group</span>
          <div
            ref={tabsRef}
            className="oe-tabscroll"
            style={styles.tabs}
            // A plain mouse wheel only scrolls vertically; turn it sideways here so a long row of
            // tabs can be scrolled without a trackpad or shift. Horizontal input passes through.
            onWheel={(e) => {
              const el = e.currentTarget
              if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && el.scrollWidth > el.clientWidth)
                el.scrollLeft += e.deltaY
            }}
            // Dropping anywhere in the row uses the last-computed insertion index.
            onDragOver={(e) => {
              if (dragId) e.preventDefault()
            }}
            onDrop={(e) => {
              e.preventDefault()
              if (dragId && dropIndex != null) dropTabAt(dragId, dropIndex)
              endDrag()
            }}
          >
            {groups.map((g, i) => {
              const isActive = g.id === active?.id
              return (
                <Fragment key={g.id}>
                  {dropIndex === i && dragId && <div style={styles.dropMark} />}
                  {renaming?.id === g.id ? (
                    <input
                      autoFocus
                      value={renaming.draft}
                      placeholder={titles.get(g.id)}
                      // File-name-safe, like the tile's own rename (the name leads downloads).
                      onChange={(e) =>
                        setRenaming({ ...renaming, draft: safeTileName(e.target.value) })
                      }
                      onFocus={(e) => e.currentTarget.select()}
                      onBlur={commitTabName}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitTabName()
                        else if (e.key === 'Escape') setRenaming(null)
                      }}
                      style={{ ...styles.tab, ...styles.tabInput, width: renaming.width }}
                    />
                  ) : (
                    <button
                      draggable
                      data-tab={g.id}
                      onClick={(e) => {
                        const own = nodeById.get(g.id)
                        if (isActive && own)
                          setRenaming({
                            id: g.id,
                            draft: own.data.name ?? '',
                            width: e.currentTarget.getBoundingClientRect().width
                          })
                        else openTab(g.id)
                      }}
                      onDragStart={(e) => {
                        setDragId(g.id)
                        e.dataTransfer.effectAllowed = 'move'
                      }}
                      onDragOver={(e) => {
                        if (!dragId) return
                        e.preventDefault() // allow the drop
                        e.dataTransfer.dropEffect = 'move'
                        // Insert before this tab or after it, by which half the cursor is over.
                        const r = e.currentTarget.getBoundingClientRect()
                        const after = e.clientX > r.left + r.width / 2
                        const idx = i + (after ? 1 : 0)
                        if (idx !== dropIndex) setDropIndex(idx)
                      }}
                      onDrop={(e) => {
                        e.preventDefault()
                        if (dragId && dropIndex != null) dropTabAt(dragId, dropIndex)
                        endDrag()
                      }}
                      onDragEnd={endDrag}
                      style={{
                        ...styles.tab,
                        ...(isActive ? styles.tabActive : {}),
                        ...(dragId === g.id ? { opacity: 0.4 } : {})
                      }}
                      title={
                        isActive
                          ? `${groupTitle(g, results)} — click to rename`
                          : groupTitle(g, results)
                      }
                    >
                      <TabChipCue id={g.id} />
                      <span style={styles.tabName}>{titles.get(g.id)}</span>
                      {/* Real panel count: plot groups unfold into one panel per subcard, so this
                        matches the tiles actually shown (a folded group is not counted as 1). */}
                      <span style={styles.tabCount}>
                        {expandMembers(g.memberIds, nodes).length}
                      </span>
                    </button>
                  )}
                </Fragment>
              )
            })}
            {dropIndex === groups.length && dragId && <div style={styles.dropMark} />}
          </div>
          {overflow && (
            <TabMenu
              tabs={groups.map((g) => ({
                id: g.id,
                title: titles.get(g.id) ?? g.label,
                tip: groupTitle(g, results),
                count: expandMembers(g.memberIds, nodes).length
              }))}
              activeId={active?.id}
              onOpen={(id) => {
                openTab(id)
                // bring it into view in the row
                tabsRef.current
                  ?.querySelector<HTMLElement>(`[data-tab="${CSS.escape(id)}"]`)
                  ?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
              }}
              onMove={dropTabAt}
            />
          )}
        </div>
        {/* Controls row below the tabs: the shared condition switchers. Kept off the tab row so
            the tabs scroll horizontally on their own when many analyses don't fit. The gene
            selector lives in the top nav, shared with the workflow view. */}
        <div style={styles.controlRow}>
          {active && <FacetContextBar group={active} results={results} />}
          {active && (
            <button
              className="oe-press"
              style={{ ...styles.resetBtn, ...(arranged ? null : styles.resetBtnOff) }}
              disabled={!arranged}
              onClick={resetLayout}
              title={
                arranged
                  ? `Lay this tab's plots out again as new: ${perRow} across, in workflow order`
                  : 'This tab is in its default layout'
              }
            >
              Reset layout
            </button>
          )}
        </div>
      </div>
      <div style={styles.panes}>
        {groups
          .filter((g) => visited.includes(g.id) || g.id === active?.id)
          .map((g) => (
            <div
              key={g.id}
              // `display:none` rather than `visibility:hidden`: it makes the charts
              // inside report `offsetParent === null`, which is how PlotlyChart knows
              // to skip highlight work for a tab nobody is looking at. The grid
              // remembers its measured width across the hide (see DashboardGrid).
              style={{
                ...styles.pane,
                ...(g.id === active?.id ? null : styles.paneHidden)
              }}
              aria-hidden={g.id !== active?.id}
            >
              <GroupPane
                group={g}
                nodeById={nodeById}
                edges={edges}
                results={results}
                // its own layout, else (a workflow from before tabs were per plot group) its
                // step's, which reconcileLayout narrows to this group's panels
                saved={(groupLayouts[g.id] ?? groupLayouts[g.rootId]) as PanelLayout | undefined}
                onLayout={setGroupLayout}
              />
            </div>
          ))}
      </div>
    </div>
  )
}
