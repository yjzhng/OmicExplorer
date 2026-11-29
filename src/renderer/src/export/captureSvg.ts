/**
 * A capture's pixels and markup (see captureClone): Plotly's SVG of the clone with any 3-D scene's
 * bitmap swapped for the chrome-less twin's and its vector lines and text laid over it, and that
 * SVG rasterised to PNG through a canvas (a `data:` image, which the app's CSP allows).
 */
import Plotly from 'plotly.js-strict-dist-min'
import { insertSceneOverlays, type ScenePlan } from './sceneVector'
import { type Capture, exportGround } from './captureClone'

/** toImage is a real Plotly API but absent from the dist-min typings. */
const plotlyToImage = (
  Plotly as unknown as {
    toImage: (
      el: unknown,
      opts: { format: string; width: number; height: number; scale: number }
    ) => Promise<string>
  }
).toImage

/**
 * Rasterise an SVG data URL to a PNG data URL at `w`×`h` device pixels, on `ground` (default:
 * the export ground, see exportGround; null leaves the PNG transparent). We go via SVG (not Plotly's own PNG path)
 * because the app's CSP allows `data:` but not `blob:` images, and Plotly's PNG rasteriser loads
 * the intermediate image from a blob URL — which CSP blocks. A `data:` SVG drawn onto a canvas
 * stays within CSP and, being vector, scales to any DPI crisply.
 */
export function svgUrlToPng(
  svgUrl: string,
  w: number,
  h: number,
  ground: string | null = exportGround()
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        reject(new Error('no 2d context'))
        return
      }
      // A plot's own (opaque) paper colour paints over this; it only shows through where the
      // plot is transparent — which is everywhere for the app's plots, so this IS the background.
      if (ground) {
        ctx.fillStyle = ground
        ctx.fillRect(0, 0, w, h)
      }
      ctx.drawImage(img, 0, 0, w, h)
      resolve(canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, ''))
    }
    img.onerror = () => reject(new Error('svg image load failed'))
    img.src = svgUrl
  })
}

/** A capture's SVG markup at `w`×`h`: Plotly's toImage (a `data:image/svg+xml,<url-encoded>` URL,
 *  decoded) with any 3-D scene's vector lines and text laid over its bitmap. */
export async function captureSvg(cap: Capture, w: number, h: number): Promise<string> {
  const snap = async (el: Element): Promise<string> => {
    const url = await plotlyToImage(el, { format: 'svg', width: w, height: h, scale: 1 })
    return decodeURIComponent(url.slice(url.indexOf(',') + 1))
  }
  const svg = await snap(cap.el)
  if (!cap.sceneEl || !cap.scenes.length) return svg
  let sceneSvg = await snap(cap.sceneEl)
  // On a white ground, the scene's bitmap is flattened onto it: a translucent surface then hides
  // the gridlines layered beneath it (sceneVector's back layer), as it reads on screen, instead
  // of letting them through. (Over white it looks the same; a transparent export keeps its alpha.)
  if (exportGround()) sceneSvg = await flattenSceneImages(sceneSvg)
  const bare = swapSceneImages(svg, sceneSvg, cap.scenes)
  return bare ? insertSceneOverlays(bare, cap.scenes) : svg
}

/** Every embedded PNG in `svg` with its translucent pixels made opaque, as they show over white. */
async function flattenSceneImages(svg: string): Promise<string> {
  const urls = [...svg.matchAll(/(?:xlink:)?href="(data:image\/png;base64,[^"]+)"/g)].map(
    (m) => m[1]
  )
  let out = svg
  for (const url of urls) {
    const img = new Image()
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error('scene image load failed'))
      img.src = url
    })
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) continue
    ctx.drawImage(img, 0, 0)
    const px = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const d = px.data
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3]
      if (a === 0 || a === 255) continue
      const f = a / 255
      d[i] = d[i] * f + 255 * (1 - f)
      d[i + 1] = d[i + 1] * f + 255 * (1 - f)
      d[i + 2] = d[i + 2] * f + 255 * (1 - f)
      d[i + 3] = 255
    }
    ctx.putImageData(px, 0, 0)
    out = out.replace(url, canvas.toDataURL('image/png'))
  }
  return out
}

/** `svg` with each 3-D scene image's pixels taken from `bare`'s (the chrome-less clone), or null
 *  unless every image — and every overlay — lines up box for box. */
function swapSceneImages(svg: string, bare: string, plans: ScenePlan[]): string | null {
  const IMG = /<image\b[^>]*?(?:\/>|>\s*<\/image>)/g
  const box = (img: string): number[] =>
    ['x', 'y', 'width', 'height'].map((a) =>
      parseFloat(new RegExp(`\\s${a}="([-\\d.e]+)"`).exec(img)?.[1] ?? '0')
    )
  const href = (img: string): string | undefined => /(?:xlink:)?href="([^"]+)"/.exec(img)?.[1]
  const from = bare.match(IMG) ?? []
  const to = svg.match(IMG) ?? []
  if (from.length !== to.length || to.length !== plans.length) return null
  for (let i = 0; i < to.length; i++) {
    const a = box(to[i])
    const b = box(from[i])
    if (a.some((v, k) => Math.abs(v - b[k]) > 0.5)) return null
    if (Math.abs(a[2] - plans[i].width) > 1 || Math.abs(a[3] - plans[i].height) > 1) return null
    if (!href(from[i]) || !href(to[i])) return null
  }
  let n = 0
  return svg.replace(IMG, (img) => {
    const src = href(from[n++])!
    return img.replace(/((?:xlink:)?href=")[^"]+"/, `$1${src}"`)
  })
}
export const svgDataUrl = (svg: string): string =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
