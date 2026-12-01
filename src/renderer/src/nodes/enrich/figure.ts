/** The enrichment plot's figure, pure: what every style shares — the theme, the significance
 *  ramps, the groups' and modules' options, and the terms shown with and without a choice in the
 *  legend (termCut.ts) — handed to the style's own builder: the GSEA ridgeline (ridgeFigure) or
 *  the diverging dots / bars (termFigure). EnrichView memoises it on its inputs. */
import type { EnrichData } from '../../engine'
import type { PlotLabel } from '../../ui/plot/PlotlyChart'
import { effectHalves } from '../../ui/color/palettes'
import { PALETTES } from '../../ui/app/theme'
import type { ThemeMode } from '../../ui/app/useUiTheme'
import { emptyLayout, moduleColorStart, type TermGroups, type TermModuleGroups } from './chrome'
import { cutTerms } from './termCut'
import type { groupIndexer } from './groupOrder'
import { ridgeFigure } from './ridgeFigure'
import { termFigure } from './termFigure'

/** What the figure is built from: EnrichView's props and view state (see its props). */
export interface EnrichFigureInput {
  enrich: EnrichData
  style: 'dot' | 'bar' | 'ridge'
  title: string | undefined
  mode: ThemeMode
  /** the legend's wrap width, px */
  legendBudget: number
  /** the tile's height in 10px steps (0 = not measured yet) */
  heightBudget: number
  /** the figure's width for the labels / plot split (0 = not measured yet) */
  figW: number
  onlyCats: string[]
  onlyMods: string[]
  legendOff: boolean
  measure: string
  comparison: string | undefined
  upColor: string
  downColor: string
  noneColor: string
  groupIndex: ReturnType<typeof groupIndexer>
  inGroupOrder: (seen: string[]) => string[]
  categorical: readonly string[]
  byCategory: boolean
  catRank: (c: string | undefined) => number
  modules: ReadonlyMap<string, string> | undefined
  moduleCategorical: readonly string[] | undefined
  groupOrder: readonly string[]
  top: number
  onePerModule: boolean
}

/** The shared pieces every style builds from. */
function figureContext(input: EnrichFigureInput) {
  const {
    enrich,
    mode,
    onlyCats,
    onlyMods,
    legendOff,
    upColor,
    downColor,
    groupIndex,
    inGroupOrder,
    categorical,
    modules,
    moduleCategorical,
    groupOrder,
    top,
    onePerModule
  } = input
  // The dots' significance ramps (faint → strong): each side's own colour, from a pale tint of it
  // to the colour its stems, bars and axis note draw in.
  const halves = effectHalves({ up: upColor, down: downColor })
  const p = PALETTES[mode]
  const gsea = enrich.method === 'gsea'
  // The groups, legend, labels, axes and margins: chrome.ts, the same for every style.
  const groupOpts = { onlyCats, legendOff, categorical, groupIndex, inGroupOrder }
  // …and the modules': their palette, past the categories' colours when it's theirs too
  const modPalette = moduleCategorical ?? categorical
  const modOpts = {
    onlyMods,
    legendOff,
    palette: modPalette,
    offset: moduleColorStart(modPalette, categorical, groupOrder.length)
  }
  // What the plot shows with nothing chosen; and with categories or modules chosen, their own
  // top terms from every one computed (a module chosen: all its terms, not one per module).
  const collapse = onePerModule ? modules : undefined
  const main = cutTerms(enrich, top, undefined, collapse)
  const chosenView = (g: TermGroups, m: TermModuleGroups): EnrichData =>
    g.only.length || m.only.length
      ? cutTerms(enrich, top, (t) => g.keep(t) && m.keep(t), m.only.length ? undefined : collapse)
      : main
  // a list's terms top → bottom, from a stack listed bottom first
  const topFirst = (bottomFirst: readonly string[]): string[] => [...bottomFirst].reverse()
  const nothing = {
    data: [] as Record<string, unknown>[],
    layout: emptyLayout(p),
    labels: [] as PlotLabel[],
    labelColor: p.text,
    boldTicks: undefined,
    genesById: null as Map<string, string[]> | null,
    memberIds: null as Map<string, string[]> | null,
    minWidth: 0,
    minHeight: 0
  }
  return {
    ...input,
    halves,
    p,
    gsea,
    groupOpts,
    modOpts,
    main,
    chosenView,
    topFirst,
    nothing
  }
}

/** The shared pieces a style's builder takes (figureContext's). */
export type FigureContext = ReturnType<typeof figureContext>

/** The plot's traces, layout, labels and highlight wiring for `input`. */
export function enrichFigure(input: EnrichFigureInput) {
  const c = figureContext(input)
  if (c.style === 'ridge' && c.gsea) return ridgeFigure(c)
  return termFigure(c)
}
