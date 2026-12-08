/** What each of a tile's settings is for — the role-based reading of a workflow, whose file keeps
 *  every tile's settings together in one config (that's what drives the analysis). Each kind
 *  classifies every key of its config (nodes/<kind>/roles.ts, on its spec as `roles`); the type
 *  makes the list complete, so a new setting fails the type check until it's given a role.
 *
 *  - data:     which input it reads — files, and what they were when read. Belongs to the data:
 *              never in a template.
 *  - import:   how the input is read into the app's tables (the import mapping, conditions
 *              declared numeric, units).
 *  - analysis: changes what's computed — the results, the calls, a plot's own computation
 *              (clustering, enrichment). What a methods section reports (graph/methods).
 *  - look:     how it's shown — what's drawn, colours, labels, layout. Changes no result.
 *  - structure: what the tile is — a variant's condition (a Response plot over time, not dose), a
 *              group's plots. Part of the workflow itself: a template always keeps it.
 *
 *  Used by templates (graph/project/template.ts: each section keeps settings by role) and
 *  checked against the methods describers (a describer reads only data, import and analysis). */
export type SettingRole = 'data' | 'import' | 'analysis' | 'look' | 'structure'

/** A role for every key of config type `C`, optional keys included. */
export type SettingRoles<C> = { readonly [K in keyof Required<C>]-?: SettingRole }

/** The role of `key` in `roles`; a key the list doesn't know (a file from another version) counts
 *  as analysis — kept wherever analysis is, never dropped as look. */
export const roleOf = (roles: Readonly<Record<string, SettingRole>>, key: string): SettingRole =>
  Object.prototype.hasOwnProperty.call(roles, key) ? roles[key] : 'analysis'

/** `config` with the settings whose role `keep` refuses taken from `fresh` (a new tile's), or
 *  dropped where `fresh` has none. */
export function keepRoles<C extends object>(
  config: C,
  fresh: C,
  roles: Readonly<Record<string, SettingRole>>,
  keep: (role: SettingRole) => boolean
): C {
  const out: Record<string, unknown> = {}
  const keys = new Set([...Object.keys(config), ...Object.keys(fresh)])
  for (const k of keys) {
    const from = (keep(roleOf(roles, k)) ? config : fresh) as Record<string, unknown>
    if (Object.prototype.hasOwnProperty.call(from, k)) out[k] = from[k]
  }
  return out as C
}
