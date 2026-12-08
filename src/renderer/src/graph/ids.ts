/** The ids a workflow gives its parts, from its one counter (`nextId`). An id only tells the parts
 *  apart: it never changes with what the part is or is called (a tile changed to another type, or
 *  renamed, keeps its id), so it says neither — its name and type are on the tile.
 *
 *  - tile-N:  a tile on the canvas (a step, or a plot tile — a group of plots)
 *  - plot-N:  a plot in a plot tile; it's addressed under its tile, `tile-4/plot-5` (plotResultKey)
 *  - frame-N: a frame drawn around tiles
 *
 *  Files from before 0.6.2 hold ids in older forms (`pca-5`, `step-7`, `plotGroup-9`, `sub-6`):
 *  they're read as they are — nothing reads what an id says, only the number it ends in (to
 *  carry on the counter). */
export const tileId = (n: number): string => `tile-${n}`
export const plotId = (n: number): string => `plot-${n}`
export const frameId = (n: number): string => `frame-${n}`
