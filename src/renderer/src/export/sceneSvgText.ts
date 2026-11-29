/**
 * Writing a 3-D scene's overlay as SVG (see sceneVector): number and markup formatting, gl-axes'
 * rgba colours as CSS, contrast against the white export ground, Plotly's rich-text subset as
 * tspans, and the rotation gl-axes' text shader gives a label, ported step for step.
 */
import type { Rgba } from './sceneGeometry'

/** Cap height / font size of the fonts plots are set in (Arial, Helvetica ≈ 0.716; Times 0.662 —
 *  the difference is a hair at label sizes). */
export const CAP_RATIO = 0.716
/** The font size, px, in-plane labels are set at before their matrix scales them (see oeText). */
export const TEXT_PX = 100

export const fmt = (n: number): string => (Math.round(n * 100) / 100).toString()
export const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** An rgba array (0–1, gl-axes' colour form) as a CSS colour, through `sub` (dark → light). */
export function cssColor(c: Rgba, sub: Map<string, string>): { color: string; opacity: number } {
  const hex =
    '#' +
    [c[0], c[1], c[2]]
      .map((v) =>
        Math.round(Math.min(1, Math.max(0, v)) * 255)
          .toString(16)
          .padStart(2, '0')
      )
      .join('')
  return { color: sub.get(hex) ?? hex, opacity: c[3] ?? 1 }
}

/** How far a colour is from white, 0–1 (by luminance; 1 for a colour it can't read). The export
 *  ground is white or transparent — over a slide or page, near enough white too. */
export function contrastWithWhite(color: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(color)
  const rgb = m
    ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16))
    : /^rgba?\((\d+),\s*(\d+),\s*(\d+)/i.exec(color)?.slice(1, 4).map(Number)
  if (!rgb) return 1
  return 1 - (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255
}

/** Plotly's rich-text subset in 3-D labels (<sub>, <sup>, <b>, <i>, <br>, entities) as tspans. */
export function richText(raw: string, size: number): string {
  const decode = (s: string): string =>
    s
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
      .replace(/&amp;/g, '&')
  let out = ''
  let shift = 0
  let bold = false
  let italic = false
  let sub = 0
  for (const part of raw.split(/(<\/?(?:sub|sup|b|i)>|<br\s*\/?>)/i)) {
    if (!part) continue
    const tag = part.toLowerCase().replace(/\s/g, '')
    if (tag === '<sub>' || tag === '<sup>' || tag === '</sub>' || tag === '</sup>') {
      sub = tag === '<sub>' ? 1 : tag === '<sup>' ? -1 : 0
      continue
    }
    if (tag === '<b>' || tag === '</b>') {
      bold = tag === '<b>'
      continue
    }
    if (tag === '<i>' || tag === '</i>') {
      italic = tag === '<i>'
      continue
    }
    if (tag.startsWith('<br')) {
      out += ' '
      continue
    }
    const target = sub * 0.3 * size
    const dy = target - shift
    shift = target
    const attrs = [
      dy ? `dy="${fmt(dy)}"` : '',
      sub ? `font-size="${fmt(size * 0.7)}px"` : '',
      bold ? 'font-weight="bold"' : '',
      italic ? 'font-style="italic"' : ''
    ]
      .filter(Boolean)
      .join(' ')
    out += attrs ? `<tspan ${attrs}>${esc(decode(part))}</tspan>` : esc(decode(part))
  }
  return out
}

// gl-axes text shader (lib/shaders/textVert.glsl), ported: the rotation a label is drawn at.
export const HALF_PI = Math.PI / 2
const modPi = (a: number): number => ((a % Math.PI) + Math.PI) % Math.PI
const positiveAngle = (a: number): number => modPi(a < 0 ? a + 2 * Math.PI : a)
const lookUpwards = (a: number): number => {
  const b = positiveAngle(a)
  return b > HALF_PI && b <= 3 * HALF_PI ? b - Math.PI : b
}
export function applyAlignOption(
  option: number,
  raw: number,
  delta: number,
  ratio: number
): number {
  if (option > 2) {
    const div = (2 * Math.PI) / option
    const b = positiveAngle(raw + delta)
    return lookUpwards(div * Math.floor((b + 0.5 * div) / div))
  }
  if (option === 2) {
    const b = positiveAngle(raw + delta)
    return b < ratio * HALF_PI
      ? 0
      : b < (2 - ratio) * HALF_PI
        ? -HALF_PI
        : b < (2 + ratio) * HALF_PI
          ? 0
          : b < (4 - ratio) * HALF_PI
            ? HALF_PI
            : 0
  }
  if (option === 1) return raw + delta
  if (option === 0) return lookUpwards(raw)
  if (option === -1) return 0
  return raw
}
