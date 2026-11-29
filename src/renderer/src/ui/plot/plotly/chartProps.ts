/** PlotlyChart's props: what a view hands the app's one Plotly chart — its figure, labels,
 *  highlight look, bold-on-hover ticks, guides, controls and the callbacks it's told about. */
import type { CSSProperties } from 'react'
import type { PlotlyGraphDiv } from 'plotly.js-strict-dist-min'
import type { ResolvedHighlight } from '../pointStyle'
import type { PlotLabel } from './labels'
import type { GuideDrag } from './guides'
import type { PlotControls } from './chartConfig'

export interface PlotlyChartProps {
  data: unknown[]
  layout?: Record<string, unknown>
  style?: CSSProperties
  /** Points eligible for collision-managed labelling (scatter/volcano/MA significant genes). */
  labels?: PlotLabel[]
  /** Label text colour (the view's theme text colour). */
  labelColor?: string
  /** Look of the selection emphasis (overlay bump/ring/name) and of the dimmed cloud — a point
   *  plot's per-tile highlight config, resolved. Defaults to the shared DEFAULT_HIGHLIGHT. */
  emphasis?: ResolvedHighlight
  /** Restrict collision-managed labels to positions ABOVE the marker (centred / up-left / up-right)
   *  — labels slide sideways but never drop below or beside the dot. Used by the enrichment ridge. */
  labelsAbove?: boolean
  /** An active (hovered/pinned) gene keeps its own collision-managed label where it sits, in bold,
   *  instead of the overlay naming it — for a view that draws its own highlight and opts out of the
   *  overlay (the STRING network). The other labels still hide while anything is active, and a
   *  pinned gene stays a candidate, so the labels sit exactly where they do with nothing active. */
  labelsInPlace?: boolean
  /** y-axis tick labels to bold when a linked-selected (hovered/pinned) gene belongs to that tick.
   *  `genesByTick[i]` are the genes associated with tick i; `ticktext[i]` is its (possibly rich-text)
   *  label. Applied imperatively on hover so it doesn't reset zoom. Optionally also re-texts the
   *  per-category legend items (each a separate annotation tagged `__oeLegendCat`) so the entries for
   *  the active ticks' categories bold: `categoryByTick[i]` is tick i's category, and
   *  `legendItemText(cat, active)` returns one legend item's text. */
  boldTicks?: {
    genesByTick: string[][]
    /** full tick text for tick i given its state: `active` (a hovered gene is in it) and
     *  `anyActive` (something is hovered) — so non-active ticks can be muted while one is active. */
    tickLabel: (index: number, active: boolean, anyActive: boolean) => string
    /** which axis carries the gene ticks (default 'y'; the bubble puts genes on 'x' in landscape). */
    axis?: 'x' | 'y'
    /** tick i's legend entries (one, or several — an enrichment term's category and its module) */
    categoryByTick?: (string | readonly string[] | undefined)[]
    /** one legend item's text for the same state, so the active category's entry stands out. */
    legendItemText?: (category: string, active: boolean, anyActive: boolean) => string
    /** the id a tick's LABEL stands for (an enrichment term's): hovering the label hovers it — the
     *  same focus as hovering its mark — and a click selects it (its genes, through pinIdsOf).
     *  Unset, or null for a tick, = the label is inert. */
    idByTick?: (string | null)[]
  }
  /** Escape hatch for bespoke imperative interactions (e.g. the STRING network's neighbour
   *  highlight): called with the live graph div after each render; return a cleanup run before the
   *  next render and on unmount — told which (`unmounting`): a chart going away needs its listeners
   *  off but nothing redrawn (Plotly would finish that redraw on a purged div, and throw). Prefer
   *  the built-in linked-selection for gene highlighting. */
  onGraphMount?: (el: PlotlyGraphDiv) => ((unmounting?: boolean) => void) | void
  /** A click on an annotation drawn with `captureevents: true` (e.g. a clickable legend chip),
   *  given that annotation's `name`. */
  onAnnotationClick?: (name: string) => void
  /** For a point whose id is its own (an `__oeOwnIds` trace — an enrichment term), the genes it
   *  stands for: a click pins (or unpins) them all, so the selection reaches every plot (an empty
   *  list pins nothing). Unset, or null for an id, = the id itself is pinned. */
  pinIdsOf?: (id: string) => string[] | null | undefined
  /** For an own id that stands for a group of this chart's OWN marks (an enrichment term module —
   *  its terms), those marks' ids: hovering it focuses them all, as hovering one of them does (the
   *  rest fade, their labels bold). Its genes, for a click, are pinIdsOf's. */
  memberIdsOf?: (id: string) => readonly string[] | null | undefined
  /** Plotly's control bar, by what the plot is for (CONTROLS): 'points' (default) zoom, pan, box /
   *  lasso select and reset — a cloud of genes to pick from; 'zoom' zoom, pan and reset — curves,
   *  where the points are samples of a gene already picked; 'none' no bar and no drag — heatmaps,
   *  bars and categories, networks. A 3-D scene shows its own camera tools under 'points' or 'zoom'. */
  controls?: PlotControls
  /** off: no autoscale — the bar's button is gone and a double-click resets to the layout's range.
   *  For a view whose guides run far past its pinned range (so a zoom out still shows them to the
   *  edges), which an autoscale would take in. */
  autoscale?: boolean
  /** ms a hovered gene must stay under the cursor before the OTHER plots light it (the shared
   *  hover). Each one rebuilds and redraws its highlight on a change, so a sweep across a dense
   *  view (a heatmap's thousands of rows) would redraw every open plot per row crossed; held
   *  back, a sweep costs them nothing and a pause still links. This chart's own focus is the
   *  view's (heatmapFocus), immediate. Unset = at once. */
  linkDelay?: number
  /** a 3-D scene's camera, each time the user turns or zooms it (Plotly saves it on mouse-up and
   *  wheel) — so a view that unmounts the chart can put it back as it was */
  onCamera?: (scene: string, camera: Record<string, unknown>) => void
  /** Draggable threshold guides drawn as `layout.shapes`. A custom drag (not Plotly's built-in
   *  shape editing) constrains each guide to ONE axis so a line never slants, shows a resize
   *  cursor on hover, follows the cursor smoothly, and commits the new value via `onGuide`. */
  guides?: GuideDrag[]
  /** Called with a guide's new value ONCE, on release (`done:true`) — the drag itself only moves the
   *  line(s) and previews the value in a tooltip; re-classification happens on this commit. The view
   *  maps `key` to its own threshold field. */
  onGuide?: (key: string, value: number, done: boolean) => void
  /** What the chart says, in place of the figure, when no trace has a point to draw
   *  (hasPlotValues) — default NO_DATA_NOTE; false for a view that writes its own (the enrichment
   *  plot's "No enriched terms"). */
  emptyNote?: string | false
}
