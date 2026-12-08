import { describe, expect, it } from 'vitest'

import { SPECS } from '../../nodes/specs'
import type { NodeKind } from '../types'
import { keepRoles, roleOf, type SettingRole } from './roles'

const kinds = Object.keys(SPECS) as NodeKind[]

/** The top-level settings `fn` reads of `config`. */
function readsOf(config: object, fn: (c: unknown) => unknown): Set<string> {
  const read = new Set<string>()
  const watched = new Proxy(config, {
    get(t, k, r) {
      if (typeof k === 'string') read.add(k)
      return Reflect.get(t, k, r)
    }
  })
  fn(watched)
  return read
}

describe('setting roles', () => {
  it('a methods describer reads only data, import and analysis settings', () => {
    const look: string[] = []
    for (const k of kinds) {
      const { methods, roles } = SPECS[k]
      if (!methods) continue
      for (const key of readsOf(SPECS[k].defaultConfig() as object, methods))
        if (roleOf(roles, key) === 'look' || roleOf(roles, key) === 'structure')
          look.push(`${k}.${key}`)
    }
    expect(look).toEqual([])
  })

  it('keepRoles: kept roles from the config, the rest a fresh one’s, absent where it has none', () => {
    const roles: Record<string, SettingRole> = { a: 'analysis', b: 'look', c: 'look', d: 'data' }
    const keepAnalysis = (r: SettingRole): boolean => r === 'analysis'
    expect(
      keepRoles({ a: 1, b: 2, c: 3, d: 4, e: 5 }, { a: 0, b: 0 }, roles, keepAnalysis)
    ).toEqual(
      // e: a key the list doesn't know counts as analysis
      { a: 1, b: 0, e: 5 }
    )
  })
})
