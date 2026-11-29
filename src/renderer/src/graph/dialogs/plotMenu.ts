/** The add-plot menu's contents: the plotting ops a group's plots can be, sorted into the shared
 *  PLOT_SECTIONS (each kind fanned out over the data's conditions), and which of a group's plots
 *  match a menu entry. */
import {
  canConnect,
  CATEGORIES,
  entryKey,
  PLOT_SECTIONS,
  type PlotMenuEntry,
  tileEntryKey
} from '../registry'
import { entriesFor, UNWIRED, type UpstreamFacts } from '../run/requirements'
import type { NodeKind, PlotChild } from '../types'

/** The plotting ops a group subcard can be (everything in the plotting category except
 *  the group container itself — groups don't nest). */
const GROUP_CHILD_OPS: NodeKind[] = CATEGORIES.plotting.ops

/** Sub-groups for the add-plot menu, so the flat plotting list reads as labelled sections by what
 *  each plot shows. Derived from the shared PLOT_SECTIONS (single source of truth, also used by the
 *  new-step TilePicker); each kind fans out over the data's numeric conditions (`axes`) into its
 *  entries (plotEntriesFor: a Response plot per condition and per pair). Any kind not listed falls
 *  into a trailing "Other" section, so new plot kinds are never dropped. */
export function plotMenuGroups(
  facts: UpstreamFacts = UNWIRED
): { label: string; entries: PlotMenuEntry[] }[] {
  const listed = new Set(PLOT_SECTIONS.flatMap((sec) => sec.kinds))
  const groups = PLOT_SECTIONS.map((sec) => ({
    label: sec.label,
    entries: sec.kinds
      .filter((k) => GROUP_CHILD_OPS.includes(k))
      .flatMap((k) => entriesFor(k, facts))
  })).filter((g) => g.entries.length > 0)
  const rest = GROUP_CHILD_OPS.filter((k) => !listed.has(k)).flatMap((k) => entriesFor(k, facts))
  return rest.length ? [...groups, { label: 'Other', entries: rest }] : groups
}
/** The menu section a plot of `kind` sits under (whatever its variant), else "Other". */
export const sectionOfKind = (kind: NodeKind): string =>
  PLOT_SECTIONS.find((sec) => sec.kinds.includes(kind))?.label ?? 'Other'

/** The add-plot menu's sections for a step of `upstreamKind`: only the plots it can feed. */
export function plotMenuGroupsFor(
  upstreamKind: NodeKind
): { label: string; entries: PlotMenuEntry[] }[] {
  return plotMenuGroups()
    .map((g) => ({
      ...g,
      entries: g.entries.filter((e) => canConnect(upstreamKind, e.kind))
    }))
    .filter((g) => g.entries.length > 0)
}

/** True when a subcard is this menu entry — its kind and variant (so each Response plot matches on
 *  its own condition(s) even though they share a kind). */
export const childMatchesEntry = (c: PlotChild, e: PlotMenuEntry): boolean =>
  c.kind === e.kind && tileEntryKey(c.kind, c.config) === entryKey(e)

/** True when the group already contains a subcard matching this entry. */
export const entryPresent = (e: PlotMenuEntry, children: PlotChild[]): boolean =>
  children.some((c) => childMatchesEntry(c, e))

/** How many of the group's subcards fall into this menu section (counts duplicates). */
export const sectionCount = (entries: PlotMenuEntry[], children: PlotChild[]): number =>
  children.filter((c) => entries.some((e) => childMatchesEntry(c, e))).length
