/**
 * KEGG pathway maps, for the pathway map plot: which organism the data's proteins are, that
 * organism's maps (id and name), and one map's topology — its KGML (its genes, compounds and the
 * relations and reactions between them), which UniProt accessions its genes are and its compounds'
 * names. Fetched from KEGG's REST service when first asked for, then kept in the reference cache
 * (served offline after):
 *
 *   <userData>/reference-cache/kegg/<org>/pathways.tsv    list/pathway/<org>
 *   <userData>/reference-cache/kegg/<org>/uniprot.tsv     conv/uniprot/<org>
 *   <userData>/reference-cache/kegg/<org>/<map>.kgml      get/<map>/kgml
 *   <userData>/reference-cache/kegg/<org>/<map>.processes.json  its networks and modules
 *   <userData>/reference-cache/kegg/compound.tsv          list/compound
 *   <userData>/reference-cache/kegg/module.tsv            list/module
 *   <userData>/reference-cache/kegg/brite.txt             get/br:br08901 (the maps' categories)
 *   <userData>/reference-cache/kegg/organisms.json        the organism each probe set was
 *
 * KEGG's terms: free for academic use, its maps not redistributed — fetched on the user's request
 * and kept on their machine only.
 */
import { ipcMain } from 'electron'
import { readFile, writeFile } from 'fs/promises'
import { join } from 'path'
import { keggPathwayNames, parseBrite } from './annotateKegg'
import { cacheRoot, ensureDir } from './cache'
import { MAP_SERVERS, cached, mapFetch, mapFile, message, type MapEntry } from './mapFetch'

const KEGG = MAP_SERVERS.KEGG
/** How many of the data's accessions are asked about to learn its organism. */
const ORG_PROBE = 20

const orgDir = (org: string): string => join(cacheRoot(), 'kegg', org)

/** The KEGG organism most of these accessions are (`conv/genes`), remembered per accession set —
 *  on disk too, so cached maps still open offline. */
const orgMemo = new Map<string, string>()
const orgFile = (): string => join(cacheRoot(), 'kegg', 'organisms.json')
async function organismOf(accessions: string[]): Promise<string> {
  const probe = [...new Set(accessions)].slice(0, ORG_PROBE)
  const key = probe.join(',')
  const hit = orgMemo.get(key)
  if (hit) return hit
  let known: Record<string, string> = {}
  try {
    known = JSON.parse(await readFile(orgFile(), 'utf8')) as Record<string, string>
  } catch {
    /* none yet */
  }
  let res: Response
  try {
    res = await mapFetch(`${KEGG}/conv/genes/${probe.map((a) => `uniprot:${a}`).join('+')}`)
  } catch (e) {
    if (known[key]) return known[key]
    throw e
  }
  const tally = new Map<string, number>()
  for (const line of (await res.text()).split('\n')) {
    const org = line.split('\t')[1]?.split(':')[0]?.trim()
    if (org) tally.set(org, (tally.get(org) ?? 0) + 1)
  }
  const org = [...tally].sort((a, b) => b[1] - a[1])[0]?.[0]
  if (!org) throw new Error('KEGG has none of these proteins')
  orgMemo.set(key, org)
  try {
    await ensureDir(join(orgFile(), '..'))
    await writeFile(orgFile(), JSON.stringify({ ...known, [key]: org }))
  } catch {
    /* best-effort: asked again next time */
  }
  return org
}

/** KEGG gene id → its UniProt accessions, for one organism. */
const convMemo = new Map<string, Map<string, string[]>>()
async function uniprotOf(org: string): Promise<Map<string, string[]>> {
  const hit = convMemo.get(org)
  if (hit) return hit
  const text = (
    await mapFile(join(orgDir(org), 'uniprot.tsv'), `${KEGG}/conv/uniprot/${org}`)
  ).toString('utf8')
  const out = new Map<string, string[]>()
  for (const line of text.split('\n')) {
    const [gene, up] = line.split('\t')
    const acc = up?.trim().replace(/^up:/, '')
    if (gene?.trim() && acc) {
      const list = out.get(gene.trim())
      if (list) list.push(acc)
      else out.set(gene.trim(), [acc])
    }
  }
  convMemo.set(org, out)
  return out
}

/** KEGG compound id (C00031) → its first name ("D-Glucose"), every compound KEGG has. */
let compoundMemo: Map<string, string> | null = null
async function compoundNames(): Promise<Map<string, string>> {
  if (compoundMemo) return compoundMemo
  const text = (
    await mapFile(join(cacheRoot(), 'kegg', 'compound.tsv'), `${KEGG}/list/compound`)
  ).toString('utf8')
  const out = new Map<string, string>()
  for (const line of text.split('\n')) {
    const [id, names] = line.split('\t')
    const name = names?.split(';')[0]?.trim()
    if (id?.trim() && name) out.set(id.trim().replace(/^cpd:/, ''), name)
  }
  compoundMemo = out
  return out
}

/** One named process on a map: a KEGG NETWORK element (human signalling: "EGF-EGFR-RAS-ERK
 *  signaling pathway") or a KEGG MODULE (metabolism: "Glycolysis, core module…"), and its genes
 *  in this organism. */
export interface KeggProcess {
  id: string
  name: string
  kind: 'network' | 'module'
  /** KEGG gene ids ("hsa:1956") */
  genes: string[]
}

/** Every KEGG module's name (M00001 → "Glycolysis (Embden-Meyerhof pathway), glucose =>
 *  pyruvate"). */
let moduleMemo: Map<string, string> | null = null
async function moduleNames(): Promise<Map<string, string>> {
  if (moduleMemo) return moduleMemo
  const text = (
    await mapFile(join(cacheRoot(), 'kegg', 'module.tsv'), `${KEGG}/list/module`)
  ).toString('utf8')
  const out = new Map<string, string>()
  for (const line of text.split('\n')) {
    const [id, name] = line.split('\t')
    if (id?.trim() && name?.trim()) out.set(id.trim().replace(/^md:/, ''), name.trim())
  }
  moduleMemo = out
  return out
}

/** `link` lines as [left, right] pairs. */
const pairs = (text: string): [string, string][] =>
  text
    .split('\n')
    .map((l) => l.split('\t').map((x) => x.trim()) as [string, string])
    .filter(([a, b]) => a && b)

/** KEGG `get` for up to 10 entries at a time. */
async function getEntries(ids: string[]): Promise<string> {
  let out = ''
  for (let i = 0; i < ids.length; i += 10) {
    const res = await mapFetch(`${KEGG}/get/${ids.slice(i, i + 10).join('+')}`)
    out += (await res.text()) + '\n'
  }
  return out
}

/** A map's named processes, fetched once (then cached): its network elements — KEGG NETWORK is
 *  human only, written in human gene numbers — and its modules, with their genes in `org`. */
async function processesOf(org: string, id: string): Promise<KeggProcess[]> {
  const path = join(orgDir(org), `${id}.processes.json`)
  const hit = await cached(path)
  if (hit) return JSON.parse(hit.toString('utf8')) as KeggProcess[]
  const num = id.replace(/^[a-z]+/, '')
  const out: KeggProcess[] = []
  // networks (a failure throws rather than caching an outage as "none"; 404 is KEGG's "none")
  const netRes = await mapFetch(`${KEGG}/link/network/${id}`, true)
  const nets = netRes.ok ? pairs(await netRes.text()).map(([, n]) => n) : []
  if (nets.length) {
    for (const entry of (await getEntries(nets)).split('///')) {
      const eid = /^ENTRY\s+(\S+)/m.exec(entry)?.[1]
      const name = /^NAME\s+(.+)$/m.exec(entry)?.[1]?.trim()
      const block = /^GENE\s+([\s\S]*?)(?=^\S)/m.exec(entry + '\nEND')?.[1] ?? ''
      const genes = [...block.matchAll(/^\s*(\d+)\s/gm)].map((m) => `${org}:${m[1]}`)
      if (eid && name && genes.length) out.push({ id: eid, name, kind: 'network', genes })
    }
  }
  // modules: the reference map's, each one's genes in this organism
  const modRes = await mapFetch(`${KEGG}/link/module/map${num}`, true)
  const mods = modRes.ok ? pairs(await modRes.text()).map(([, m]) => m.replace(/^md:/, '')) : []
  if (mods.length) {
    const names = await moduleNames()
    const genesOf = new Map<string, string[]>()
    for (let i = 0; i < mods.length; i += 10) {
      const q = mods
        .slice(i, i + 10)
        .map((m) => `md:${org}_${m}`)
        .join('+')
      const res = await mapFetch(`${KEGG}/link/${org}/${q}`, true)
      if (!res.ok) continue
      for (const [m, g] of pairs(await res.text())) {
        const key = m.replace(/^md:[a-z]+_/, '')
        genesOf.set(key, [...(genesOf.get(key) ?? []), g])
      }
    }
    for (const m of mods) {
      const genes = genesOf.get(m)
      if (genes?.length) out.push({ id: m, name: names.get(m) ?? m, kind: 'module', genes })
    }
  }
  await ensureDir(orgDir(org))
  await writeFile(path, JSON.stringify(out))
  return out
}

export interface KeggPathwaysReply {
  org?: string
  /** the organism's maps: id (hsa04010), bare name as the KEGG annotation names them, and its
   *  BRITE category › group */
  maps?: MapEntry[]
  error?: string
}

export interface KeggMapReply {
  /** the map's KGML text */
  kgml?: string
  /** its compounds' names (cpd:C00031 → D-Glucose) */
  compounds?: Record<string, string>
  /** each of its genes' UniProt accessions (KEGG gene id → accessions) */
  uniprot?: Record<string, string[]>
  error?: string
}

export function registerKeggMap(): void {
  ipcMain.handle(
    'kegg:pathways',
    async (_evt, accessions: string[]): Promise<KeggPathwaysReply> => {
      try {
        const org = await organismOf(accessions ?? [])
        const text = (
          await mapFile(join(orgDir(org), 'pathways.tsv'), `${KEGG}/list/pathway/${org}`)
        ).toString('utf8')
        // the catalogue's categories (br08901): best-effort, the maps stand without them
        let brite: ReturnType<typeof parseBrite> = {}
        try {
          brite = parseBrite(
            (
              await mapFile(join(cacheRoot(), 'kegg', 'brite.txt'), `${KEGG}/get/br:br08901`)
            ).toString('utf8')
          )
        } catch {
          /* uncategorised */
        }
        const maps = [...keggPathwayNames(text)].map(([p, name]): MapEntry => {
          const id = p.replace(/^path:/, '')
          const lv = brite[id.replace(/^[a-z]+/, '')]
          return {
            id,
            name,
            ...(lv ? { places: [{ cat: lv.cat, grp: lv.grp || undefined }] } : null)
          }
        })
        return { org, maps }
      } catch (e) {
        return { error: message(e) }
      }
    }
  )
  ipcMain.handle(
    'kegg:processes',
    async (
      _evt,
      org: string,
      id: string
    ): Promise<{ processes?: KeggProcess[]; error?: string }> => {
      try {
        if (!/^[a-z]{2,5}$/.test(org) || !/^[a-z]{2,5}\d{5}$/.test(id))
          throw new Error(`Not a KEGG map: ${id}`)
        return { processes: await processesOf(org, id) }
      } catch (e) {
        return { error: message(e) }
      }
    }
  )
  ipcMain.handle('kegg:map', async (_evt, org: string, id: string): Promise<KeggMapReply> => {
    try {
      if (!/^[a-z]{2,5}$/.test(org) || !/^[a-z]{2,5}\d{5}$/.test(id))
        throw new Error(`Not a KEGG map: ${id}`)
      const dir = orgDir(org)
      const [kgml, conv] = await Promise.all([
        mapFile(join(dir, `${id}.kgml`), `${KEGG}/get/${id}/kgml`),
        uniprotOf(org)
      ])
      const text = kgml.toString('utf8')
      // only this map's genes' accessions go back, not the organism's
      const uniprot: Record<string, string[]> = {}
      for (const m of text.matchAll(/\bname="([^"]+)"[^>]*\btype="gene"/g))
        for (const g of m[1].split(/\s+/)) {
          const accs = conv.get(g)
          if (accs) uniprot[g] = accs
        }
      // its compounds' names — a map without any never asks for KEGG's list
      const compounds: Record<string, string> = {}
      const cpds = [...text.matchAll(/\bname="(cpd:C\d{5})"/g)].map((m) => m[1])
      if (cpds.length) {
        try {
          const names = await compoundNames()
          for (const c of cpds) {
            const n = names.get(c.slice(4))
            if (n) compounds[c] = n
          }
        } catch {
          /* best-effort: compounds go by their ids */
        }
      }
      return { kgml: text, uniprot, compounds }
    } catch (e) {
      return { error: message(e) }
    }
  })
}
