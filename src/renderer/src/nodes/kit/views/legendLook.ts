/** The plots' chip legends' shared look (the enrichment plot's categories and modules, the STRING
 *  network's modules): the gap between chips, the longest a chip's name runs, a legend line's
 *  height, the room a legend leaves either side of the figure, and how faint a chip goes while
 *  another is active. */
import { PLOT_TEXT } from '../../../ui/app/theme'

/** The gap between chips side by side on a line, px — past a chip's bold width, so a chip at rest
 *  (not bold) sits a little further off still. */
export const CHIP_GAP = 24
/** The gap between a legend's heading column ("categories", "modules") and its chips, px. */
export const HEAD_GAP = 14
/** The longest a chip's name runs, px, before it's cut with "…" (a gene module is named after a term,
 *  and a long one took a legend line to itself); the full name stays in the hover. */
export const CHIP_MAX = 240
/** One legend line's height, px. */
export const legendRow = (): number => PLOT_TEXT.legend + 4
/** The figure's width less the room the legend leaves: the 20px it starts in from the left edge
 *  (labels.ts CONTAINER_PAD) and a little clear of the right. */
export const LEGEND_INSET = 28
/** How faint a chip (or a term, a square) is while another is hovered, or left out by a filter. */
export const LEGEND_FADE = 0.3
