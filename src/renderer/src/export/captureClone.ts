/**
 * The graph div a plot capture reads (see plotExport). Every capture is light-on-white and the
 * size the plot is drawn at: a live chart that's already light, all-SVG and flat is read as is;
 * otherwise a hidden clone is re-plotted at the same size, ranges and camera — recoloured from the
 * dark palette, WebGL clouds back as SVG, the gene title shown, room for a long legend and 3-D
 * scenes at the capture's DPI, with a bitmap-only twin for their vector overlay (sceneVector).
 */
import Plotly from 'plotly.js-strict-dist-min'
import { hasGeneTitle, revealGeneTitle } from '../ui/plot/geneTitle'
import { hasGlTraces, sceneCount, toSvgTraces } from '../ui/plot/glTraces'
import { PALETTES } from '../ui/app/theme'
import { useAppSettings } from '../ui/app/useAppSettings'
import { useUiTheme } from '../ui/app/useUiTheme'
import { prepareSceneClone, sceneOverlays, type ScenePlan } from './sceneVector'
import { clipShapesToRanges } from './clipShapes'
import { extendPaperDown, legendOverflow } from './legendOverflow'
import { reportError } from '../shared/diagnostics'

/** Logical layout size (at 96 dpi) each plot is rendered/exported at. DPI scales pixels
 *  on top of this; the physical page size for PDF is derived from it. */
export const BASE_W = 1000
export const BASE_H = 680
export const DPI_BASE = 96

/** Plots.resize is typed for the full dist but not the dist-min bundle. */
const plotlyResize = (Plotly as unknown as { Plots: { resize: (el: unknown) => Promise<unknown> } })
  .Plots.resize

/**
 * Re-fit a live graph div to its container before capture. `liveSize` reads Plotly's own
 * `_fullLayout`, which is only refreshed when a resize actually reaches Plotly — and a resize is
 * SKIPPED while the chart is off-screen (a tile on an inactive tab, or one still laying out). A
 * tile resized in edit mode could therefore keep its old `_fullLayout` size and export at the
 * stale dimensions, however the plot looked on screen. Re-fitting here makes the capture match
 * the tile it was taken from. Hidden divs measure 0, so those keep their last known size.
 */
export async function syncSize(gd: Element): Promise<void> {
  if ((gd as HTMLElement).offsetParent === null) return
  try {
    await plotlyResize(gd)
  } catch {
    // Cosmetic: a failed re-fit just means the previous size is used.
  }
}

/** Every capture is LIGHT, whatever the app's theme: an exported plot lands in a paper, a slide
 *  or a document, not back in the dark UI. Dark-theme charts are recoloured to the light palette
 *  first (see lightCapture) — a white ground alone would leave light ink invisible. The ground is
 *  plain white, or none at all when the export background setting is Transparent. */
export const exportGround = (): string | null =>
  useAppSettings.getState().exportBackground === 'transparent' ? null : '#ffffff'

/** Plotly entry points absent from the dist-min typings. */
const plotlyNewPlot = (
  Plotly as unknown as {
    newPlot: (el: unknown, data: unknown[], layout: unknown, config: unknown) => Promise<unknown>
  }
).newPlot
const plotlyPurge = (Plotly as unknown as { purge: (el: unknown) => void }).purge

/** Dark → light substitutions for the theme colours a chart bakes into its traces and layout.
 *  Anything theme-independent (effect reds/blues, a geneset's own colour, a colourscale) has no
 *  entry and passes through untouched. */
function lightSubstitutions(): Map<string, string> {
  const m = new Map<string, string>()
  const dark = PALETTES.dark as unknown as Record<string, string>
  const light = PALETTES.light as unknown as Record<string, string>
  for (const k of Object.keys(dark))
    if (dark[k] !== light[k]) m.set(dark[k].toLowerCase(), light[k])
  return m
}

/** A deep copy of a Plotly data/layout value with those substitutions applied to every string. */
function recolor<T>(v: T, sub: Map<string, string>): T {
  if (typeof v === 'string') return (sub.get(v.toLowerCase()) ?? v) as T
  // Typed arrays are numbers only: shared as-is (spread into an object they'd stop being data).
  if (ArrayBuffer.isView(v)) return v
  if (Array.isArray(v)) return v.map((x) => recolor(x, sub)) as unknown as T
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, val] of Object.entries(v as Record<string, unknown>))
      // Plotly's private bookkeeping (_fullInput, _expandedInput, …) must not be carried over.
      if (!k.startsWith('_')) out[k] = recolor(val, sub)
    return out as T
  }
  return v
}

/** A 3-D scene is always a bitmap in Plotly's SVG, drawn at `plotGlPixelRatio` × the on-screen
 *  size (2 by default, ~192 dpi) whatever toImage's `scale` says — jagged in print or when
 *  enlarged. A capture re-plots it at the capture's DPI instead, within WebGL's canvas limits. */
const glPixelRatio = (dpi: number): number => Math.min(8, Math.max(2, dpi / DPI_BASE))

/** The graph div a capture should read: the live one when it's light, all-SVG and has no 3-D
 *  scene, else a hidden clone re-plotted at the same size, ranges, camera and white paper — in
 *  the light palette (dark mode), with any WebGL cloud drawn back as SVG (see toSvgTraces), a gene
 *  title shown (geneTitle) and 3-D scenes at `dpi` (glPixelRatio). A 3-D scene's lines and text
 *  are left out of the clone and come back as vector (`scenes`, see sceneVector). Returns the div
 *  plus a cleanup to run once the capture is done. */
export async function lightCapture(
  gd: Element,
  dpi: number,
  size?: { w: number; h: number }
): Promise<Capture> {
  const live = gd as unknown as {
    data?: unknown[]
    layout?: Record<string, unknown>
    _fullLayout?: Record<string, unknown>
    _fullData?: Parameters<typeof prepareSceneClone>[1]
  }
  const dark = useUiTheme.getState().mode !== 'light'
  const gl = hasGlTraces(live.data ?? [])
  // A single-gene plot's title is hidden under its picker on screen; the capture shows it.
  const geneTitle = hasGeneTitle(live.layout)
  const scenes = sceneCount(live.data ?? []) > 0
  // Guides drawn far past the axes (the volcano's) cut to what shows — else they set the SVG's
  // bounds and an editor pastes the plot far off its page (see clipShapes).
  const shapes = clipShapesToRanges(live.layout?.shapes, live._fullLayout)
  const cut = shapes !== live.layout?.shapes
  // A legend too long for the plot scrolls: the capture gets room under the plot for all of it,
  // the plot itself as drawn (extendPaperDown).
  const grow = legendOverflow(live._fullLayout)
  const { w, h: liveH } = size ?? liveSize(gd)
  if (!dark && !gl && !geneTitle && !scenes && !cut && !grow)
    return { el: gd, sceneEl: null, done: () => {}, scenes: [], w, h: liveH }
  const sub = dark ? lightSubstitutions() : new Map<string, string>()
  // Back to SVG first: recolor drops our private keys, which toSvgTraces still reads.
  let data = recolor(toSvgTraces(live.data ?? []), sub) as Record<string, unknown>[]
  let layout = revealGeneTitle(
    recolor({ ...(live.layout ?? {}), ...(cut ? { shapes } : null) }, sub) as Record<
      string,
      unknown
    >,
    PALETTES.light.text
  )
  // Pin what the live plot actually shows: its size and each axis's drawn range (an autoranged
  // axis would otherwise re-fit, and any zoom would be lost), on white paper.
  for (const key of ['xaxis', 'yaxis'] as const) {
    const liveAx = live._fullLayout?.[key] as { range?: unknown } | undefined
    if (!Array.isArray(liveAx?.range)) continue
    const ax = { ...((layout[key] as Record<string, unknown>) ?? {}) }
    ax.range = [...(liveAx.range as unknown[])]
    ax.autorange = false
    layout[key] = ax
  }
  // …and each 3-D scene's camera as the user last turned it (the scene's own, live).
  for (const [key, fl] of Object.entries(live._fullLayout ?? {})) {
    if (!/^scene\d*$/.test(key)) continue
    const sc = fl as { camera?: unknown; _scene?: { getCamera?: () => unknown } }
    const camera = sc._scene?.getCamera?.() ?? sc.camera
    if (camera) layout[key] = { ...((layout[key] as Record<string, unknown>) ?? {}), camera }
  }
  layout.width = w
  layout.height = liveH
  layout.autosize = false
  // Dark mode prints on the export ground; a light clone (WebGL → SVG only) keeps the live colours.
  if (dark) {
    const ground = exportGround() ?? 'rgba(0,0,0,0)'
    layout.paper_bgcolor = ground
    layout.plot_bgcolor = ground
  }
  // Room for a long legend: the paper runs on under the plot, the plot where it was — margins
  // pinned to the live plot's, so its plot area is exactly the live one plus the room.
  const base = { layout, data }
  const extend = (extra: number): void => {
    layout = { ...base.layout }
    data = [...base.data]
    const m = live._fullLayout?._size as Record<string, number> | undefined
    if (m) layout.margin = { l: m.l, r: m.r, t: m.t, b: m.b, pad: m.p ?? 0, autoexpand: false }
    extendPaperDown(layout, data, live._fullLayout, extra)
    layout.height = liveH + extra
  }
  let room = grow
  if (room) extend(room)
  let h = layout.height as number
  const mounted: HTMLElement[] = []
  const mount = async (d: unknown[], l: Record<string, unknown>): Promise<HTMLElement> => {
    const el = document.createElement('div')
    el.style.cssText = `position:fixed;left:-100000px;top:0;width:${w}px;height:${h}px;pointer-events:none;`
    document.body.appendChild(el)
    mounted.push(el)
    await plotlyNewPlot(el, d, l, {
      staticPlot: true,
      displaylogo: false,
      ...(scenes ? { plotGlPixelRatio: glPixelRatio(dpi) } : {})
    })
    return el
  }
  const done = (): void => {
    for (const el of mounted) {
      try {
        plotlyPurge(el)
      } catch {
        // Nothing to release if the plot never drew.
      }
      el.remove()
    }
  }
  const main = await mount(data as unknown[], layout)
  // Taller, a legend beside the plot may still fall short (the margins can shift as it redraws):
  // grow again until none scrolls.
  for (let i = 0; i < 3 && grow; i++) {
    const more = legendOverflow((main as { _fullLayout?: Record<string, unknown> })._fullLayout)
    if (!more) break
    room += more
    extend(room)
    h = layout.height as number
    main.style.height = `${h}px`
    await plotlyReact(main, data, layout)
  }
  // 3-D scenes: lines and text are redrawn as vector over a bitmap of just the surfaces and
  // markers, read from the live scene (which the clones match: same size, camera, ranges and
  // aspect). That bitmap comes from a second clone with the rest hidden — its plot area pinned to
  // the first's, since hiding a legend's traces would otherwise drop the legend and re-size it —
  // and takes the place of the first clone's scene image (see captureSvg). Any failure leaves the
  // first clone's full bitmap, chrome and all.
  let plans: ScenePlan[] = []
  let sceneEl: HTMLElement | null = null
  if (scenes) {
    try {
      const l2 = { ...layout }
      const d2 = [...(data as Record<string, unknown>[])]
      const drawn = prepareSceneClone(live._fullLayout ?? {}, live._fullData ?? [], l2, d2)
      const got = sceneOverlays(gd, drawn, sub)
      if (got) {
        const size = (main as { _fullLayout?: { _size?: Record<string, number> } })._fullLayout
          ?._size
        l2.showlegend = false
        if (size)
          l2.margin = {
            l: size.l,
            r: size.r,
            t: size.t,
            b: size.b,
            pad: size.p ?? 0,
            autoexpand: false
          }
        sceneEl = await mount(d2, l2)
        plans = got
      }
    } catch (e) {
      reportError(e, { where: 'export-3d-vector' })
    }
  }
  return { el: main, sceneEl, scenes: plans, done, w, h }
}

/** A capture clone: the div to snapshot, and for 3-D scenes the bitmap-only twin and overlays. */
export interface Capture {
  el: Element
  sceneEl: Element | null
  scenes: ScenePlan[]
  done: () => void
  /** the size it's drawn at: the live plot's, taller when a legend needed the room */
  w: number
  h: number
}

const plotlyReact = (
  Plotly as unknown as {
    react: (el: unknown, data: unknown[], layout: Record<string, unknown>) => Promise<unknown>
  }
).react

/** The size a live graph div is drawn at right now (Plotly's full layout, falling back to the
 *  element box). A per-tile copy/download snapshots at THIS size, not a fixed export layout, so
 *  the image is exactly the view on screen: same aspect, axis ranges, zoom, legend state,
 *  highlight/dim opacities, emphasis overlay and collision-placed labels (re-laying out at
 *  another size would move labels and reflow the legend). */
function liveSize(gd: Element): { w: number; h: number } {
  const fl = (gd as { _fullLayout?: { width?: number; height?: number } })._fullLayout
  const w = Math.round(fl?.width ?? (gd as HTMLElement).clientWidth) || BASE_W
  const h = Math.round(fl?.height ?? (gd as HTMLElement).clientHeight) || BASE_H
  return { w, h }
}
