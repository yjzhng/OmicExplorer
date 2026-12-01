import type { ReactNode } from 'react'
import { FacetedPlot } from '../../dashboard/FacetedPlot'
import { SwitchBar, SwitchBarToggle } from '../../dashboard/SwitchBar'
import { type EnrichSource, enrichSourcesPresent } from '../../engine'
import { quickOn } from '../../graph/registry'
import { factsOf, unmetRequirement } from '../../graph/run/requirements'
import type { EnrichMapConfig } from '../../graph/config/enrich'
import { Built, Empty } from '../kit/views/common'
import { type ViewContext } from '../kit/views/context'
import { styles } from '../kit/views/styles'
import { FDR_PRESETS } from '../enrich/termCut'
import { mapInput, type MapBuild } from './input'
import { ChordView } from './ChordView'
import { MapView } from './MapView'
import { DIRECTIONS, MAP_SOURCES, mapCut, mapSources, sourceName } from './terms'
import { StackBody } from '../kit/views/StackBody'

const NO_CATS: Record<string, string> = {}
/** The switch's picks past the single sets: every set the genes carry, and the settings' own pick. */
const ALL = '__all'
const PICKED = '__picked'
/** The enrichment map's result body (nodes/views.ts): the enrichment plot's switches, then a map per
 *  facet. Plain render function (no hooks): MapView holds the chart's own. */
export function enrichMapView(v: ViewContext): ReactNode {
  const { upstream, cfgSource, patchConfig, numeric, facetSel, plotRun, categoricalOf } = v
  if (upstream?.kind !== 'compare')
    return <Empty text="Connect a Compare or Curve fit tile and run it." />
  const cfg = cfgSource as EnrichMapConfig
  const method = cfg.method ?? 'ora'
  const ann = upstream.annotationMap ?? {}
  const cats = upstream.keggCategories ?? NO_CATS
  const sources = enrichSourcesPresent(ann, cats)
  const drawn = mapSources(cfg, sources)
  const source = drawn[0]
  const unmet = unmetRequirement('enrichMap', { ...cfg, source }, factsOf(upstream))
  // the switch: each set alone, all the sets together, and the settings' pick of several
  const together = MAP_SOURCES.filter((s) => sources.includes(s))
  const isAll = drawn.length > 1 && drawn.length === together.length
  const sourceValue = drawn.length === 1 ? source : isAll ? ALL : PICKED
  const sourceOptions = [
    ...sources,
    ...(sourceValue === PICKED ? [PICKED] : []),
    ...(together.length > 1 ? [ALL] : [])
  ]
  const modules = cfg.modules ?? true
  const style = cfg.style ?? 'sankey'
  const direction = cfg.direction ?? 'both'
  // the FDR cut as a switch: none, the presets, and the map's own where it's another
  const cut = mapCut(cfg)
  const fdrOptions = [
    'none',
    ...[...new Set([...FDR_PRESETS, ...(cut.fdr != null ? [cut.fdr] : [])])]
      .sort((a, b) => a - b)
      .map(String)
  ]
  const withBar = (body: ReactNode): ReactNode => (
    <div style={styles.chart}>
      <div style={styles.stack}>
        <div className="oe-switch-row" style={{ display: 'flex', flexWrap: 'wrap' }}>
          {quickOn(cfg, 'method') && (
            <SwitchBar
              label="method"
              value={method}
              options={['ora', 'gsea']}
              onChange={(v) => patchConfig({ method: v })}
            />
          )}
          {quickOn(cfg, 'source') && sources.length > 1 && (
            <SwitchBar
              label="terms"
              value={sourceValue}
              options={sourceOptions}
              optionLabel={(o) =>
                o === ALL
                  ? 'all'
                  : o === PICKED
                    ? drawn.map(sourceName).join(' + ')
                    : sourceName(o as EnrichSource)
              }
              onChange={(v) =>
                v === ALL
                  ? patchConfig({ sources: together })
                  : v !== PICKED && patchConfig({ source: v, sources: undefined })
              }
            />
          )}
          {quickOn(cfg, 'style') && (
            <SwitchBar
              label="layout"
              value={style}
              options={['sankey', 'circos']}
              onChange={(v) => patchConfig({ style: v as EnrichMapConfig['style'] })}
            />
          )}
          {quickOn(cfg, 'termFdr') && (
            <SwitchBar
              label="FDR <"
              value={cut.fdr != null ? String(cut.fdr) : 'none'}
              options={fdrOptions}
              // (a pick replaces an older map's "every significant term")
              onChange={(v) =>
                patchConfig({ termFdr: v === 'none' ? undefined : Number(v), terms: undefined })
              }
            />
          )}
          {quickOn(cfg, 'direction') && (
            <SwitchBar
              label="direction"
              value={direction}
              options={[...DIRECTIONS]}
              onChange={(v) => patchConfig({ direction: v as EnrichMapConfig['direction'] })}
            />
          )}
          {quickOn(cfg, 'overlap') && style === 'sankey' && (
            <SwitchBar
              label="overlap"
              value={cfg.overlap ?? 'stack'}
              options={['stack', 'split']}
              onChange={(v) => patchConfig({ overlap: v as EnrichMapConfig['overlap'] })}
            />
          )}
          {quickOn(cfg, 'modules') && (
            <SwitchBarToggle
              label="modules"
              on={modules}
              onChange={(on) => patchConfig({ modules: on })}
            />
          )}
        </div>
        <StackBody>{body}</StackBody>
      </div>
    </div>
  )
  if (unmet) return withBar(<Empty text={unmet} />)
  const run = plotRun?.kind === 'enrich' ? plotRun : undefined
  return withBar(
    <FacetedPlot numeric={numeric} rows={{ of: upstream.cmp }} facetSel={facetSel}>
      {(_facetRows, facetKey) => (
        <Built
          name="enrichMap"
          build={(): { map: MapBuild | null } => ({
            map: mapInput({
              facet: run?.facets[facetKey],
              method,
              sources: drawn,
              cfg,
              modules,
              ann,
              cats,
              goAncestors: run?.goAncestors
            })
          })}
          deps={[
            run,
            facetKey,
            method,
            drawn.join(),
            cfg.terms,
            cfg.termFdr,
            cfg.topTerms,
            direction,
            modules,
            ann,
            cats
          ]}
        >
          {({ map }) =>
            !map ? (
              <Empty text="No enrichment for these terms here — re-run the plot." />
            ) : map.input.terms.length && style === 'circos' ? (
              <ChordView
                input={map.input}
                groupOrder={map.groupOrder}
                categorical={categoricalOf(cfg)}
                moduleCategorical={categoricalOf({ categorical: cfg.moduleCategorical })}
                displayMap={upstream.displayMap}
              />
            ) : map.input.terms.length ? (
              <MapView
                input={map.input}
                groupOrder={map.groupOrder}
                categorical={categoricalOf(cfg)}
                moduleCategorical={categoricalOf({ categorical: cfg.moduleCategorical })}
                displayMap={upstream.displayMap}
                fallback={cfg.overlap ?? 'stack'}
              />
            ) : (
              <Empty
                text={
                  cut.fdr != null
                    ? `No terms significant at FDR < ${cut.fdr}.`
                    : 'No enriched terms.'
                }
              />
            )
          }
        </Built>
      )}
    </FacetedPlot>
  )
}
