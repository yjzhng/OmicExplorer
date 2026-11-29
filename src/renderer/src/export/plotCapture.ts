/**
 * One live plot out of the app, as drawn on screen: its SVG markup, a PNG at a chosen DPI, the
 * export item a tile's Download writes, and the clipboard copy (Electron's clipboard first, the
 * web Clipboard API as the fallback).
 */
import { plotFontName } from '../ui/app/theme'
import { cleanSvgForEditors } from './svgClean'
import { DPI_BASE, exportGround, lightCapture, syncSize } from './captureClone'
import { captureSvg, svgDataUrl, svgUrlToPng } from './captureSvg'

export interface ExportItem {
  relPath: string
  format: 'png' | 'pdf' | 'svg'
  base64: string
  widthIn: number
  heightIn: number
}

export interface PngResult {
  base64: string
  widthIn: number
  heightIn: number
}

/** The SVG markup of a live graph div, as drawn (see liveSize). Plotly's toImage returns it as a
 *  `data:image/svg+xml,<url-encoded>` URL, decoded here. `dpi` only sets the resolution of a 3-D
 *  scene's bitmap; everything else is vector. */
export async function gdToSvg(gd: Element, dpi: number): Promise<string> {
  return (await gdToSvgSized(gd, dpi)).svg
}

/** gdToSvg, with the size it was drawn at (taller than the view when a legend needed it). */
async function gdToSvgSized(
  gd: Element,
  dpi: number
): Promise<{ svg: string; w: number; h: number }> {
  await syncSize(gd)
  const cap = await lightCapture(gd, dpi)
  const { w, h } = cap
  try {
    // Stripped of Plotly's browser-only scaffolding so it imports cleanly into an editor.
    const svg = cleanSvgForEditors(await captureSvg(cap, w, h), plotFontName())
    // The paper is transparent; on a white ground, give the file a first rect so it reads anywhere.
    const ground = exportGround()
    if (!ground) return { svg, w, h }
    return {
      svg: svg.replace(
        /<svg\b[^>]*>/,
        (open) => `${open}<rect width="100%" height="100%" fill="${ground}"/>`
      ),
      w,
      h
    }
  } finally {
    cap.done()
  }
}

/** base64 of a UTF-8 string (btoa alone chokes on non-Latin-1 glyphs such as ₂ or −). */
export function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

/** Build the export item for one live graph div in the chosen format: SVG markup (as base64, the
 *  main process writes bytes verbatim) or a PNG raster at `dpi` (also what a PDF page wraps). The
 *  physical size is the on-screen size at 96 dpi either way. */
export async function gdToExportItem(
  gd: Element,
  relPath: string,
  format: 'png' | 'pdf' | 'svg',
  dpi: number
): Promise<ExportItem> {
  if (format === 'svg') {
    const { svg, w, h } = await gdToSvgSized(gd, dpi)
    return {
      relPath,
      format,
      base64: utf8ToBase64(svg),
      widthIn: w / DPI_BASE,
      heightIn: h / DPI_BASE
    }
  }
  const png = await rasterizeGd(gd, dpi)
  return { relPath, format, ...png }
}

/**
 * Rasterise a live graph div (a dashboard tile) to PNG bytes, as drawn (see liveSize) and at the
 * given DPI: pixels = on-screen px × dpi/96. Used by the per-panel copy/download, which doesn't
 * need the off-screen re-render path.
 */
export async function rasterizeGd(gd: Element, dpi = 300): Promise<PngResult> {
  await syncSize(gd)
  const cap = await lightCapture(gd, dpi)
  const { w, h } = cap
  try {
    const svgUrl = svgDataUrl(await captureSvg(cap, w, h))
    const scale = dpi / DPI_BASE
    const base64 = await svgUrlToPng(svgUrl, Math.round(w * scale), Math.round(h * scale))
    return { base64, widthIn: w / DPI_BASE, heightIn: h / DPI_BASE }
  } finally {
    cap.done()
  }
}

/**
 * Put one live graph div on the OS clipboard, as drawn: a PNG image at `dpi`, or the SVG markup as
 * text (no OS clipboard has a cross-app SVG image type). Electron's clipboard (via IPC) is the
 * primary path — it has none of the web Clipboard API's focus/permission rules. The web API is
 * the fallback for a dev session whose preload is stale until restart (the IPC method is then
 * absent), or if the IPC throws; when both fail the error carries both reasons.
 */
export async function copyGd(gd: Element, format: 'png' | 'svg', dpi: number): Promise<void> {
  const payload =
    format === 'svg'
      ? ({ format, svg: await gdToSvg(gd, dpi) } as const)
      : ({ format, base64: (await rasterizeGd(gd, dpi)).base64 } as const)
  const why = (e: unknown): string => (e instanceof Error ? e.message : String(e))
  let ipcErr = 'copyPlot IPC unavailable — restart the app to load the update'
  if (typeof window.api.copyPlot === 'function') {
    try {
      await window.api.copyPlot(payload)
      return
    } catch (e) {
      ipcErr = why(e)
    }
  }
  try {
    if (payload.format === 'svg') {
      await navigator.clipboard.writeText(payload.svg)
    } else {
      const bin = atob(payload.base64)
      const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
      await navigator.clipboard.write([
        new ClipboardItem({ 'image/png': new Blob([bytes], { type: 'image/png' }) })
      ])
    }
  } catch (e) {
    // The message carries both reasons (the lib target predates Error `cause`).
    // eslint-disable-next-line preserve-caught-error
    throw new Error(`${ipcErr}; clipboard API: ${why(e)}`)
  }
}
