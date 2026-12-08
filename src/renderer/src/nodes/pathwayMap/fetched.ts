/** What the pathway map's run and views share: each map's fetch, kept once a session (the run
 *  fetches ahead, a view takes what's there or fetches it), and the colour scale's end. */
import { useEffect, useState } from 'react'

import type { GeneRead } from './maps'

const kept = new Map<string, Promise<{ error?: string }>>()

/** `fetch()` for `key`, once a session (main caches it on disk past that): the one promise every
 *  asker shares — a view and the run's prefetch alike. A failure is asked again next time. */
export function keep<T extends { error?: string }>(
  key: string,
  fetch: () => Promise<T>
): Promise<T> {
  let p = kept.get(key) as Promise<T> | undefined
  if (!p) {
    p = fetch()
    kept.set(key, p)
    void p.then(
      (r) => r.error && kept.delete(key),
      () => kept.delete(key)
    )
  }
  return p
}

/** A map's fetches, by source: KEGG's topology and its processes, Reactome's diagram. */
export const keggMapOf = (org: string, id: string): ReturnType<typeof window.api.keggMap> =>
  keep(`kegg|${org}|${id}`, () => window.api.keggMap(org, id))
export const keggProcessesOf = (
  org: string,
  id: string
): ReturnType<typeof window.api.keggProcesses> =>
  keep(`keggp|${org}|${id}`, () => window.api.keggProcesses(org, id))
export const reactomeMapOf = (id: string): ReturnType<typeof window.api.reactomeMap> =>
  keep(`reactome|${id}`, () => window.api.reactomeMap(id))

/** Run the jobs a few at a time (KEGG and Reactome are asked gently), every one to its end. */
export async function inTurn(jobs: (() => Promise<unknown>)[], parallel = 3): Promise<void> {
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(parallel, jobs.length) }, async () => {
      while (next < jobs.length)
        await jobs[next++]().catch(() => {
          /* a map that fails is fetched again when it's shown */
        })
    })
  )
}

/** A fetch's reply for `key` (null: nothing to fetch) — null until it's back. Asked again when
 *  `run` changes (a rerun: a failed fetch tries again; a kept one comes straight back). */
export function useFetched<T extends { error?: string }>(
  key: string | null,
  fetch: () => Promise<T>,
  run: unknown
): T | null {
  const [got, setGot] = useState<{ key: string; reply: T } | null>(null)
  useEffect(() => {
    if (!key) return
    let live = true
    void fetch().then((reply) => live && setGot({ key, reply }))
    return () => {
      live = false
    }
    // (the key names what's fetched)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, run])
  return got && got.key === key ? got.reply : null
}

/** The colour scale's end: the facet's 95th-percentile |log₂FC| among called genes (at least 1),
 *  the same over every map so stepping through them compares like with like. */
export function fcEnd(reads: Map<string, GeneRead>): number {
  const a = [...reads.values()]
    .filter((r) => r.signf)
    .map((r) => Math.abs(r.log2FC))
    .sort((x, y) => x - y)
  return a.length ? Math.max(1, a[Math.min(a.length - 1, Math.floor(a.length * 0.95))]) : 1
}
