/**
 * Reactome pathway diagrams, for the pathway map plot: a species' pathways (stable id and name),
 * and one pathway's curated diagram, cut down to what the plot draws — its compartments, its
 * entities (where Reactome places each, and the UniProt accessions inside it: a complex's or a
 * set's members' too), its reactions (what goes in and out, what catalyses, activates or inhibits
 * them) and its subpathways (named, with their reactions). A pathway with no diagram of its own is
 * shown in its nearest ancestor's, itself named as the process to light. Fetched when first asked
 * for, then kept in the reference cache:
 *
 *   <userData>/reference-cache/reactome/species.json           ContentService species/main
 *   <userData>/reference-cache/reactome/pathways.tsv           ReactomePathways.txt
 *   <userData>/reference-cache/reactome/relations.tsv          ReactomePathwaysRelation.txt
 *   <userData>/reference-cache/reactome/<stId>.ancestors.json  ContentService event ancestors
 *   <userData>/reference-cache/reactome/<stId>.json            diagram layout
 *   <userData>/reference-cache/reactome/<stId>.graph.json      diagram's entity graph
 */
import { ipcMain } from 'electron'
import { join } from 'path'
import { cacheRoot } from './cache'
import {
  MAP_SERVERS,
  mapFile,
  mapJson as json,
  message,
  type MapEntry,
  type MapPlace
} from './mapFetch'

const REACTOME = MAP_SERVERS.Reactome
const dir = (): string => join(cacheRoot(), 'reactome')

interface Species {
  displayName: string
  taxId: string
  abbreviation: string
}

export interface ReactomeNode {
  id: number
  kind: 'gene' | 'compound' | 'map'
  label: string
  x: number
  y: number
  w: number
  h: number
  /** UniProt accessions inside it */
  accs: string[]
}

export interface ReactomeReaction {
  /** its Reactome id (a subpathway lists its reactions by it) */
  rid: number
  name: string
  /** where Reactome draws its reaction square */
  x: number
  y: number
  inputs: number[]
  outputs: number[]
  catalysts: number[]
  activators: number[]
  inhibitors: number[]
}

export interface ReactomeMapReply {
  /** the pathway whose diagram it is */
  diagram?: string
  title?: string
  compartments?: { name: string; x: number; y: number; w: number; h: number }[]
  nodes?: ReactomeNode[]
  reactions?: ReactomeReaction[]
  /** its subpathways, by stable id: name and reactions */
  processes?: { id: string; name: string; reactions: number[] }[]
  /** the pathway asked for, where it's a subpathway of the diagram shown */
  focus?: string
  error?: string
}

interface DiagramNode {
  id: number
  reactomeId: number
  displayName: string
  renderableClass: string
  prop: { x: number; y: number; width: number; height: number }
}
interface DiagramEdge {
  reactomeId: number
  displayName: string
  renderableClass: string
  position: { x: number; y: number }
  reactionShape?: { centre?: { x: number; y: number } }
  inputs?: { id: number }[]
  outputs?: { id: number }[]
  catalysts?: { id: number }[]
  activators?: { id: number }[]
  inhibitors?: { id: number }[]
}
interface Diagram {
  displayName: string
  nodes: DiagramNode[]
  edges: DiagramEdge[]
  compartments: {
    displayName: string
    prop: { x: number; y: number; width: number; height: number }
  }[]
}
interface GraphNode {
  dbId: number
  identifier?: string
  referenceType?: string
  children?: number[]
}
interface Graph {
  nodes: GraphNode[]
  subpathways?: { stId: string; displayName: string; events?: number[] }[]
}

const GENE_CLASSES = new Set([
  'Protein',
  'Complex',
  'EntitySet',
  'Gene',
  'RNA',
  'ComplexDrug',
  'EntitySetDrug',
  'ProteinDrug'
])
const COMPOUND_CLASSES = new Set(['Chemical', 'ChemicalDrug'])
const MAP_CLASSES = new Set(['ProcessNode', 'EncapsulatedNode'])

/** The diagram cut down: its entities with their accessions, its reactions, compartments and
 *  subpathways. */
export function trim(d: Diagram, g: Graph): Omit<ReactomeMapReply, 'diagram' | 'focus' | 'error'> {
  const byId = new Map(g.nodes.map((n) => [n.dbId, n]))
  const memo = new Map<number, string[]>()
  const accsOf = (dbId: number, seen = new Set<number>()): string[] => {
    const hit = memo.get(dbId)
    if (hit) return hit
    if (seen.has(dbId)) return []
    seen.add(dbId)
    const n = byId.get(dbId)
    if (!n) return []
    const own =
      n.identifier && /GeneProduct|Isoform|UniProt/i.test(n.referenceType ?? '')
        ? [n.identifier.replace(/-\d+$/, '')]
        : []
    const out = [...new Set([...own, ...(n.children ?? []).flatMap((c) => accsOf(c, seen))])]
    memo.set(dbId, out)
    return out
  }
  const nodes: ReactomeNode[] = []
  for (const n of d.nodes) {
    const kind = GENE_CLASSES.has(n.renderableClass)
      ? 'gene'
      : COMPOUND_CLASSES.has(n.renderableClass)
        ? 'compound'
        : MAP_CLASSES.has(n.renderableClass)
          ? 'map'
          : null
    if (!kind || !n.prop) continue
    nodes.push({
      id: n.id,
      kind,
      label: n.displayName,
      x: n.prop.x,
      y: n.prop.y,
      w: n.prop.width,
      h: n.prop.height,
      accs: kind === 'gene' ? accsOf(n.reactomeId) : []
    })
  }
  const ids = (l?: { id: number }[]): number[] => (l ?? []).map((p) => p.id)
  const reactions: ReactomeReaction[] = d.edges
    .filter((e) => (e.inputs?.length || e.outputs?.length) && !/Link$/.test(e.renderableClass))
    .map((e) => ({
      rid: e.reactomeId,
      name: e.displayName,
      x: e.reactionShape?.centre?.x ?? e.position.x,
      y: e.reactionShape?.centre?.y ?? e.position.y,
      inputs: ids(e.inputs),
      outputs: ids(e.outputs),
      catalysts: ids(e.catalysts),
      activators: ids(e.activators),
      inhibitors: ids(e.inhibitors)
    }))
  return {
    title: d.displayName,
    compartments: d.compartments
      .filter((c) => c.prop)
      .map((c) => ({
        name: c.displayName,
        x: c.prop.x,
        y: c.prop.y,
        w: c.prop.width,
        h: c.prop.height
      })),
    nodes,
    reactions,
    processes: (g.subpathways ?? []).map((sp) => ({
      id: sp.stId,
      name: sp.displayName,
      reactions: sp.events ?? []
    }))
  }
}

/** A species' map catalogue: its pathways down to level 3 — the levels the Reactome annotation
 *  (and so the enrichment) names genes' pathways by — each placed under its top-level pathway and
 *  level-2 group along every path to it. Without the hierarchy (`relations` null): every pathway,
 *  unplaced. */
export function reactomeCatalogue(
  pathways: string,
  relations: string | null,
  prefix: string
): MapEntry[] {
  const name = new Map<string, string>()
  for (const line of pathways.split('\n')) {
    const [id, nm] = line.split('\t')
    if (id?.startsWith(prefix) && nm) name.set(id.trim(), nm.trim())
  }
  if (relations == null) return [...name].map(([id, nm]) => ({ id, name: nm }))
  const parents = new Map<string, string[]>()
  for (const line of relations.split('\n')) {
    const [p, c] = line.split('\t').map((t) => t?.trim())
    if (p && c && name.has(c)) (parents.get(c) ?? parents.set(c, []).get(c)!).push(p)
  }
  // the paths from the top, of at most three steps (deeper ones aren't map entries)
  const paths = (id: string, depth: number): string[][] => {
    const ps = parents.get(id) ?? []
    if (!ps.length) return [[id]]
    if (depth >= 3) return []
    return ps.flatMap((p) => paths(p, depth + 1).map((path) => [...path, id]))
  }
  const out: MapEntry[] = []
  for (const [id, nm] of name) {
    const seen = new Set<string>()
    const places: MapPlace[] = []
    for (const path of paths(id, 1)) {
      const place = {
        cat: name.get(path[0]) ?? path[0],
        grp: path.length === 3 ? (name.get(path[1]) ?? path[1]) : undefined
      }
      const key = `${place.cat}\t${place.grp ?? ''}`
      if (!seen.has(key)) {
        seen.add(key)
        places.push(place)
      }
    }
    if (places.length) out.push({ id, name: nm, places })
  }
  return out
}

const safe = (stId: string): string => {
  if (!/^R-[A-Z]{3,4}-\d+$/.test(stId)) throw new Error(`Not a Reactome pathway: ${stId}`)
  return stId
}

export function registerReactomeMap(): void {
  ipcMain.handle(
    'reactome:pathways',
    async (
      _evt,
      taxon: number
    ): Promise<{ species?: string; maps?: MapEntry[]; error?: string }> => {
      try {
        const species = await json<Species[]>(
          join(dir(), 'species.json'),
          `${REACTOME}/ContentService/data/species/main`
        )
        const sp = species.find((s) => Number(s.taxId) === taxon)
        if (!sp) throw new Error(`Reactome has no pathways for taxon ${taxon}`)
        const text = (
          await mapFile(
            join(dir(), 'pathways.tsv'),
            `${REACTOME}/download/current/ReactomePathways.txt`
          )
        ).toString('utf8')
        // the hierarchy, for the catalogue's categories: best-effort, the maps stand without it
        let relations: string | null = null
        try {
          relations = (
            await mapFile(
              join(dir(), 'relations.tsv'),
              `${REACTOME}/download/current/ReactomePathwaysRelation.txt`
            )
          ).toString('utf8')
        } catch {
          /* unplaced */
        }
        const maps = reactomeCatalogue(text, relations, `R-${sp.abbreviation}-`)
        return { species: sp.displayName, maps }
      } catch (e) {
        return { error: message(e) }
      }
    }
  )
  ipcMain.handle('reactome:map', async (_evt, stId: string): Promise<ReactomeMapReply> => {
    try {
      safe(stId)
      // the pathway's own diagram, else its nearest ancestor's
      const paths = await json<{ stId: string; hasDiagram?: boolean }[][]>(
        join(dir(), `${stId}.ancestors.json`),
        `${REACTOME}/ContentService/data/event/${stId}/ancestors`
      )
      const diagram = paths[0]?.find((e) => e.hasDiagram)?.stId
      if (!diagram) throw new Error('Reactome draws no diagram for this pathway')
      safe(diagram)
      const [d, g] = await Promise.all([
        json<Diagram>(
          join(dir(), `${diagram}.json`),
          `${REACTOME}/download/current/diagram/${diagram}.json`
        ),
        json<Graph>(
          join(dir(), `${diagram}.graph.json`),
          `${REACTOME}/download/current/diagram/${diagram}.graph.json`
        )
      ])
      return { diagram, ...trim(d, g), ...(diagram !== stId ? { focus: stId } : null) }
    } catch (e) {
      return { error: message(e) }
    }
  })
}
