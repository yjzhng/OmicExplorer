/**
 * The pathway map's fetching, one way for every source (KEGG, Reactome): each request through
 * the reference cache — the cached copy while it's young, else the server's (then cached), else,
 * offline or the server down, the old copy — and every failure said the same way: which server
 * couldn't be reached, and that a rerun tries again.
 */
import { readFile, stat, writeFile } from 'fs/promises'
import { join } from 'path'
import { fetchT } from './annotateShared'
import { ensureDir } from './cache'

/** Where a map sits in its source's catalogue: its top-level category and, below that, its group
 *  (KEGG's BRITE pathway category › group; Reactome's top-level pathway › level 2). A Reactome
 *  pathway under two parents sits in both. */
export interface MapPlace {
  cat: string
  grp?: string
}

/** One map of a source's catalogue. */
export interface MapEntry {
  id: string
  name: string
  /** unset: the hierarchy couldn't be fetched */
  places?: MapPlace[]
}

/** The map sources' servers, by URL. */
export const MAP_SERVERS = { KEGG: 'https://rest.kegg.jp', Reactome: 'https://reactome.org' }

/** Fetched again after this long, when asked (the sources update their maps now and then). */
const MAX_AGE_MS = 90 * 24 * 3600 * 1000

const serverOf = (url: string): string =>
  Object.entries(MAP_SERVERS).find(([, base]) => url.startsWith(base))?.[0] ?? 'map'

/** What a source's failure says, whatever went wrong (offline, timed out, the server's error). */
export const unreachable = (server: string): string =>
  `Could not reach the ${server} server. Rerun the step to try again.`

/** A failure's message for the view. */
export const message = (e: unknown): string => (e instanceof Error ? e.message : String(e))

/** A cached file's bytes when it's young enough (or `stale` allows any age), else null. */
export async function cached(path: string, stale = false): Promise<Buffer | null> {
  try {
    const s = await stat(path)
    if (!stale && Date.now() - s.mtimeMs > MAX_AGE_MS) return null
    return await readFile(path)
  } catch {
    return null
  }
}

/** A server's reply, uncached; any failure throws `unreachable`. A 404 is passed back where it
 *  means "nothing found" (`allow404`, KEGG's link lists). */
export async function mapFetch(url: string, allow404 = false): Promise<Response> {
  const fail = (cause: unknown): Error => new Error(unreachable(serverOf(url)), { cause })
  let res: Response
  try {
    res = await fetchT(url)
  } catch (e) {
    throw fail(e)
  }
  if (!res.ok && !(allow404 && res.status === 404)) throw fail(`HTTP ${res.status}`)
  return res
}

/** A server's reply through the cache at `path` (see above). */
export async function mapFile(path: string, url: string): Promise<Buffer> {
  const hit = await cached(path)
  if (hit) return hit
  try {
    const buf = Buffer.from(await (await mapFetch(url)).arrayBuffer())
    await ensureDir(join(path, '..'))
    await writeFile(path, buf)
    return buf
  } catch (e) {
    const old = await cached(path, true)
    if (old) return old
    throw e
  }
}

/** A JSON reply through the cache. */
export const mapJson = async <T>(path: string, url: string): Promise<T> =>
  JSON.parse((await mapFile(path, url)).toString('utf8')) as T
