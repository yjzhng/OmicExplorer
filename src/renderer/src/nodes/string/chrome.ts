/** The STRING network view's shared pieces: the cluster legend's chips and their annotation
 *  names, its text sizes, the edge and node opacities of the hover highlight, and the hover
 *  geometry (HoverInfo) the figure hands the imperative highlight. */
import { PLOT_TEXT } from '../../ui/app/theme'

/** A cluster's own id — its hull's, as the hover and a click's selection see it (apart from any
 *  gene's id). */
export const MODULE_KEY = 'module:'
export const moduleKey = (ci: number): string => `${MODULE_KEY}${ci}`

/** Precomputed geometry/adjacency for the imperative hover neighbour-highlight (see onGraphMount). */
export interface HoverInfo {
  /** trace index of the node markers, and of the edge traces */
  nodeIdx: number
  edgeIdxs: number[]
  /** node-index pairs per edge trace (parallel to edgeIdxs), for re-trimming edges to the node rim */
  edgeBuckets: [number, number][][]
  /** per-node neighbour node indices */
  adj: number[][]
  x: number[]
  y: number[]
  /** per-node log₂FC (marker colour) and marker size, for the highlight overlay */
  color: number[]
  size: number[]
  colorscale: [number, string][]
  cmin: number
  cmax: number
  /** highlight colour for incident edges */
  hi: string
  /** per-node name, and the ink a lit node is named in */
  name: string[]
  ink: string
  /** shared-hover id per node (uniqID for query genes, node key for context) */
  focusId: string[]
  /** shared-hover id → its node indices (a protein group's members are several nodes), for
   *  reacting to hover/selection from other views */
  indexByFocus: Map<string, number[]>
  /** trace point order → node index (context nodes first, query last, so query draw on top) */
  nodeOrder: number[]
  /** module (cluster) index per node, −1 = none; for bolding the cluster legend on hover */
  moduleByNode: number[]
  /** the cluster legend's chips, in annotation order (annotation i = chips[i]) */
  chips: LegChip[]
  /** a chip's text: bold + full colour when active, faded when another is active */
  chipText: (c: LegChip, active: boolean, anyActive: boolean) => string
  /** the folded clusters (behind "+N more") */
  restCis: number[]
  /** "+N more" while `n` of its folded clusters are active (and its list is closed) */
  moreActiveText: (n: number) => string
}

/** One cluster-legend chip: its module (−1 for the "+N more" chip), colour and shown label. */
export interface LegChip {
  ci: number
  color: string
  label: string
  /** "+N more": how many clusters it folds */
  n?: number
}

/** Prefix of a cluster chip's annotation name (the rest is its module index). */
export const CHIP = 'oe-mod:'
/** The "+N more" chip's annotation name: it opens the folded clusters' list. */
export const MORE = 'oe-mod-more'
/** The legend's text size, row height and its most rows: past them the rest fold into a "+N more"
 *  chip, so a long list can't push the network out of the tile. */
export const LEG_FS = PLOT_TEXT.legend
export const LEG_ROW = LEG_FS + 5
export const LEG_MAX_ROWS = 3
export const LEG_FONT = `bold ${LEG_FS}px system-ui, sans-serif`
/** Space between chips. */
export const LEG_PAD = 16

/** Resting opacity of the edge layer — deliberately faint so the network reads as a light mesh
 *  behind the (fully opaque) nodes. */
export const EDGE_OPACITY = 0.15
/** Edge opacity while a node is focused: the base edges recede behind the bright incident ones. */
export const EDGE_DIM_OPACITY = 0.05
/** Base-node opacity while a node is focused, so the rest recede. */
export const NODE_DIM_OPACITY = 0.12
/** Extra px added to a node's radius when trimming edges back, so the line clears the outline. */
export const NODE_INSET = 1

/** `#rrggbb` → `rgba(r,g,b,a)`. */
export function hexA(hex: string, a: number): string {
  const m = hex.replace('#', '')
  return `rgba(${parseInt(m.slice(0, 2), 16)}, ${parseInt(m.slice(2, 4), 16)}, ${parseInt(m.slice(4, 6), 16)}, ${a})`
}
