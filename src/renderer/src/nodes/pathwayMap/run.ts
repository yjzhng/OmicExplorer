/** The pathway map's run: the over-representation of each pathway source the genes carry (KEGG,
 *  Reactome) per facet (engine/enrichmentAll, in the worker), each source's maps for the organism
 *  (main/keggMap, main/reactomeMap: their lists, cached), and each facet's maps fetched ahead of
 *  the view — its first few before the run's done, the rest behind it (fetched.ts). The run keeps
 *  none of them: they're kept in the session's fetches and main's disk cache, the view draws
 *  them. */
import {
  type CompareResultRow,
  facetGroupsOf,
  groupMembers,
  holderWhere,
  rowView
} from '../../engine'
import { engine } from '../../engine/client'
import { holderTable } from '../../engine/columns/lazyRows'
import { withoutColumns } from '../../engine/columns/wire'
import { type NodeResult, numericOfResult } from '../../graph/types'
import { factsOf, unmetRequirement } from '../../graph/run/requirements'
import { NotReady } from '../../shared/diagnostics'
import { resultStringTaxon } from '../kit/requirements'
import type { PlotRunContext } from '../runContext'
import { inTurn, keggMapOf, keggProcessesOf, reactomeMapOf } from './fetched'
import { geneReads, mapList } from './maps'
import { columnOf, mapSources } from './spec'

/** How many of each facet's maps (its list's first) the run fetches before it's done; the rest
 *  follow behind it, and a map not yet fetched when it's shown is fetched then. */
const FETCH_FIRST = 5
/** How many of the data's proteins are shown to KEGG to learn their organism. */
const ORG_PROBE = 20
/** A STRING taxon Reactome files under another: a strain under its species. */
const REACTOME_TAXON: Record<number, number> = { 83332: 1773, 83331: 1773, 559292: 4932 }
/** KEGG's organisms Reactome covers, for data without STRING's taxon. */
const KEGG_TAXON: Record<string, number> = {
  hsa: 9606,
  mmu: 10090,
  rno: 10116,
  sce: 4932,
  mtu: 1773,
  dre: 7955,
  dme: 7227,
  cel: 6239
}

export async function run(ctx: PlotRunContext): Promise<NodeResult> {
  const { kind, config, upstream } = ctx
  if (upstream.kind !== 'compare') throw new NotReady('Needs a Compare upstream.')
  const why = unmetRequirement(kind, config, factsOf(upstream))
  if (why) throw new NotReady(why)
  const ann = upstream.annotationMap ?? {}
  const sources = mapSources(ann)
  // (as the enrichment plot's run: no ANOVA term rows, and no curves — never read here)
  const signed = holderWhere(upstream.cmp, 'signed', (c) => !c.term)
  const table = holderTable(signed)
  const rows = table
    ? withoutColumns(table, ['curve', 'rs'])
    : signed.rows.map((r) => (r.curve || r.rs ? { ...r, curve: undefined, rs: undefined } : r))
  const facets = await engine.enrichmentAll(rows, {
    numericConditions: upstream.numericConditions ?? [],
    annotationMap: ann,
    displayMap: upstream.displayMap,
    keggCategories: upstream.keggCategories ?? {},
    sources,
    methods: ['ora']
  })
  const out: Extract<NodeResult, { kind: 'enrich' }> = { kind: 'enrich', facets }
  if (sources.includes('kegg')) {
    // the organism: from a few of the proteins KEGG annotated
    const probe: string[] = []
    for (const uid in ann) {
      if (!ann[uid].KEGG) continue
      for (const acc of groupMembers(uid)) if (!probe.includes(acc)) probe.push(acc)
      if (probe.length >= ORG_PROBE) break
    }
    const kg = await window.api.keggPathways(probe)
    if (kg.org && kg.maps) out.kegg = { org: kg.org, maps: kg.maps }
    else out.keggError = kg.error ?? 'No KEGG maps'
  }
  if (sources.includes('reactome')) {
    const t = resultStringTaxon(ann)
    const taxon = REACTOME_TAXON[t] ?? (t || (out.kegg ? (KEGG_TAXON[out.kegg.org] ?? 0) : 0))
    const rc = taxon
      ? await window.api.reactomePathways(taxon)
      : { error: 'No species detected for Reactome' }
    if (rc.species && rc.maps) out.reactome = { species: rc.species, maps: rc.maps }
    else out.reactomeError = rc.error ?? 'No Reactome pathways'
  }
  // fetch each facet's maps ahead of the view: the first few now, the rest behind
  const first = new Map<string, () => Promise<unknown>>()
  const rest = new Map<string, () => Promise<unknown>>()
  const v = rowView(upstream.cmp)
  const [uid, fc, sig] = ['uniqID', 'log2FC', 'signf'].map((k) => v.col(k))
  for (const g of facetGroupsOf(upstream.cmp, numericOfResult(upstream), (c) => !c.term)) {
    const rowsOf: CompareResultRow[] = []
    for (let k = 0; k < g.idx.length; k++) {
      const r = g.idx[k]
      rowsOf.push({ uniqID: uid(r), log2FC: fc(r), signf: sig(r) } as unknown as CompareResultRow)
    }
    const reads = geneReads(rowsOf)
    for (const source of sources) {
      const maps = source === 'kegg' ? out.kegg?.maps : out.reactome?.maps
      if (!maps) continue
      const list = mapList({
        enrich: facets[g.key]?.[`ora|${source}`],
        maps,
        reads,
        ann,
        column: columnOf(source)
      })
      list.picks.forEach((m, k) => {
        const key = `${source}|${m.id}`
        const job =
          source === 'kegg'
            ? () =>
                Promise.all([keggMapOf(out.kegg!.org, m.id), keggProcessesOf(out.kegg!.org, m.id)])
            : () => reactomeMapOf(m.id)
        if (k < FETCH_FIRST) {
          first.set(key, job)
          rest.delete(key)
        } else if (!first.has(key)) rest.set(key, job)
      })
    }
  }
  await inTurn([...first.values()])
  void inTurn([...rest.values()])
  return out
}
