/** The STRING network's hover highlight, imperative: a hovered or selected gene (in any view)
 *  lights its node, its neighbours' links and its cluster's legend chip, over the dimmed network —
 *  by restyle and overlay traces, so it never re-renders or resets the pan-zoom. Also keeps the
 *  edges trimmed to the node rims as the scale changes. StringView mounts it on the chart. */
import Plotly from 'plotly.js-strict-dist-min'
import type { PlotlyGraphDiv } from 'plotly.js-strict-dist-min'
import { useSelection } from '../../ui/plot/useSelection'
import { PLOT_TEXT } from '../../ui/app/theme'
import {
  EDGE_DIM_OPACITY,
  EDGE_OPACITY,
  type HoverInfo,
  NODE_DIM_OPACITY,
  NODE_INSET
} from './chrome'

/** Mount the highlight on `el` for the network `h`; returns the unmount. `moreOpenRef` says
 *  whether the "+N more" list is open; `legendRefresh` is set to the legend's re-text. */
export function mountHoverHighlight(
  el: PlotlyGraphDiv,
  h: HoverInfo,
  moreOpenRef: { readonly current: boolean },
  legendRefresh: { current: (() => void) | null }
): (unmounting?: boolean) => void {
  const P = Plotly as unknown as {
    restyle: (el: PlotlyGraphDiv, u: Record<string, unknown>, idx?: number[]) => Promise<unknown>
    addTraces: (el: PlotlyGraphDiv, t: unknown[]) => Promise<unknown>
    deleteTraces: (el: PlotlyGraphDiv, idx: number[]) => Promise<unknown>
  }
  const clearOverlay = (): void => {
    const live = (el as unknown as { data?: { __oeHoverOverlay?: boolean }[] }).data ?? []
    const idxs: number[] = []
    live.forEach((t, i) => {
      if (t?.__oeHoverOverlay) idxs.push(i)
    })
    if (idxs.length) {
      try {
        void P.deleteTraces(el, idxs)
      } catch {
        /* cosmetic */
      }
    }
  }
  const dim = (on: boolean): void => {
    try {
      void P.restyle(el, { opacity: on ? NODE_DIM_OPACITY : 1 }, [h.nodeIdx])
      if (h.edgeIdxs.length)
        void P.restyle(el, { opacity: on ? EDGE_DIM_OPACITY : EDGE_OPACITY }, h.edgeIdxs)
    } catch {
      /* cosmetic */
    }
  }
  // Pixels-per-data-unit → data-units-per-pixel (0 until the plot has a computed scale). x and y
  // share it (scaleanchor + scaleratio 1), so the x-axis slope covers both.
  const pxPerData = (): number => {
    const ax = (el as unknown as { _fullLayout?: { xaxis?: { _m?: number } } })._fullLayout?.xaxis
    const m = Math.abs(ax?._m ?? 0)
    return m > 0 ? 1 / m : 0
  }
  // Trim an edge back at each end by that node's radius (converted to data units), so the line
  // stops at the node rim instead of crossing through the transparent fills. Null when the two
  // nodes overlap (no visible edge between them).
  const trimSeg = (
    a: number,
    b: number,
    pxToData: number
  ): [number, number, number, number] | null => {
    const ax = h.x[a]
    const ay = h.y[a]
    const bx = h.x[b]
    const by = h.y[b]
    const dx = bx - ax
    const dy = by - ay
    const d = Math.hypot(dx, dy)
    if (!(d > 0)) return null
    const ux = dx / d
    const uy = dy / d
    const rA = (h.size[a] / 2 + NODE_INSET) * pxToData
    const rB = (h.size[b] / 2 + NODE_INSET) * pxToData
    if (rA + rB >= d) return null
    return [ax + ux * rA, ay + uy * rA, bx - ux * rB, by - uy * rB]
  }
  // Re-lay the base edge traces with each segment trimmed to the node radius at the live scale.
  // ONE restyle over every edge trace: each restyle of x/y redraws the whole figure, and a
  // network has up to 15 edge traces (one per line width).
  const trimEdges = (): void => {
    const pd = pxPerData()
    if (!pd || h.edgeIdxs.length === 0) return
    const allX: (number | null)[][] = []
    const allY: (number | null)[][] = []
    h.edgeIdxs.forEach((_, bi) => {
      const xs: (number | null)[] = []
      const ys: (number | null)[] = []
      for (const [a, b] of h.edgeBuckets[bi] ?? []) {
        const s = trimSeg(a, b, pd)
        if (s) {
          xs.push(s[0], s[2], null)
          ys.push(s[1], s[3], null)
        } else {
          xs.push(null)
          ys.push(null)
        }
      }
      allX.push(xs)
      allY.push(ys)
    })
    try {
      void P.restyle(el, { x: allX, y: allY }, h.edgeIdxs)
    } catch {
      /* cosmetic */
    }
  }
  const relayout = (u: Record<string, unknown>): void => {
    try {
      void (
        P as unknown as {
          relayout: (el: PlotlyGraphDiv, u: Record<string, unknown>) => Promise<unknown>
        }
      ).relayout(el, u)
    } catch {
      /* cosmetic */
    }
  }
  // Bold the given module(s)' chips (fade the rest); −1 / empty clears. Each chip is its own
  // annotation, so only its text is rewritten — nothing moves.
  const boldLegend = (active: number | Set<number>): void => {
    if (!h.chips.length) return
    const set =
      typeof active === 'number'
        ? active < 0
          ? null
          : new Set([active])
        : active.size
          ? active
          : null
    const u: Record<string, unknown> = {}
    h.chips.forEach((c, k) => {
      // "+N more", list closed, folding active clusters → "… n modules", highlighted
      const nOn =
        c.ci < 0 && !moreOpenRef.current ? h.restCis.filter((ci) => set?.has(ci)).length : 0
      u[`annotations[${k}].text`] = nOn
        ? h.moreActiveText(nOn)
        : h.chipText(c, set?.has(c.ci) ?? false, !!set)
    })
    relayout(u)
  }
  // Overlay a set of nodes (bright markers, a 1px outline) + the given edge segments, over the
  // dimmed base.
  const overlay = (idxs: number[], ex: (number | null)[], ey: (number | null)[]): void => {
    clearOverlay()
    dim(true)
    // the nodes with a label placed (the shared layer's, tagged with the node's id)
    const anns = (el as unknown as { layout?: { annotations?: { __oeLabelId?: string }[] } }).layout
      ?.annotations
    const labelled = new Set((anns ?? []).map((a) => a.__oeLabelId).filter(Boolean))
    try {
      void P.addTraces(el, [
        {
          __oeHoverOverlay: true,
          type: 'scatter',
          mode: 'lines',
          x: ex,
          y: ey,
          hoverinfo: 'skip',
          opacity: 0.55,
          line: { color: h.hi, width: 2 }
        },
        {
          __oeHoverOverlay: true,
          type: 'scatter',
          // A lit node keeps its own label where it sits, bold (labelsInPlace); one with none
          // placed — an interactor, or a gene crowded out — is named here, over it.
          mode: 'markers+text',
          x: idxs.map((i) => h.x[i]),
          y: idxs.map((i) => h.y[i]),
          text: idxs.map((i) => (labelled.has(h.focusId[i]) ? '' : `<b>${h.name[i]}</b>`)),
          textposition: 'top center',
          textfont: { size: PLOT_TEXT.label, color: h.ink, family: 'system-ui, sans-serif' },
          hoverinfo: 'skip',
          marker: {
            size: idxs.map((i) => h.size[i]),
            color: idxs.map((i) => h.color[i]),
            colorscale: h.colorscale,
            cmid: 0,
            cmin: h.cmin,
            cmax: h.cmax,
            opacity: 1,
            line: { width: 1, color: '#000000' }
          }
        }
      ])
    } catch {
      /* cosmetic */
    }
  }
  // Highlight the given nodes — only them, never their neighbours (a lit neighbour reads as
  // the gene itself) — and their edges, bolding every involved module. `spread` = the nodes
  // whose every edge lights (a
  // hovered or selected gene); the rest (a hovered GROUP's members — an enrichment term's
  // genes, a cluster) light just the links among them: all of theirs would light most of the
  // network.
  const highlightNodes = (ks: number[], spread: Set<number>): void => {
    const inSet = new Set<number>(ks)
    const ex: (number | null)[] = []
    const ey: (number | null)[] = []
    const pd = pxPerData()
    for (const k of ks) {
      for (const j of h.adj[k] ?? []) {
        if (!spread.has(k) && !inSet.has(j)) continue
        const s = pd ? trimSeg(k, j, pd) : null
        if (s) {
          ex.push(s[0], s[2], null)
          ey.push(s[1], s[3], null)
        } else {
          ex.push(h.x[k], h.x[j], null)
          ey.push(h.y[k], h.y[j], null)
        }
      }
    }
    overlay([...inSet], ex, ey)
    const mods = new Set<number>()
    for (const k of ks) {
      const m = h.moduleByNode[k] ?? -1
      if (m >= 0) mods.add(m)
    }
    boldLegend(mods)
  }
  const clear = (): void => {
    clearOverlay()
    dim(false)
    boldLegend(-1)
  }
  // React to the SHARED hover (from any view): highlight the node for the hovered gene.
  let last = '\u0000'
  const applyFocus = (): void => {
    const { hoverId, hoverMembers, pinnedIds } = useSelection.getState()
    const ids = new Set<string>(pinnedIds)
    if (hoverId) ids.add(hoverId)
    // a group hovered elsewhere (an enrichment term): its member genes, as hovered genes
    for (const g of hoverMembers) ids.add(g)
    const sig = [...ids].sort().join('|')
    if (sig === last) return
    last = sig
    const at = (id: string): number[] => h.indexByFocus.get(id) ?? []
    const pinIdx = [...pinnedIds].flatMap(at)
    const hovIdx = hoverId != null ? at(hoverId) : []
    const memIdx = hoverMembers.flatMap(at)
    const idxs = [...pinIdx, ...hovIdx, ...memIdx]
    if (idxs.length === 0) return clear()
    // A hovered group (its members carried with it, or a hull's own id) lights only itself; a
    // hovered or selected gene lights its neighbourhood as well.
    const group = hoverMembers.length > 0
    const spread = new Set([...pinIdx, ...(group ? [] : hovIdx)])
    highlightNodes(idxs, spread)
  }
  trimEdges()
  applyFocus()
  // the re-text the "+N more" list calls as it opens or closes
  legendRefresh.current = () => {
    last = ' '
    applyFocus()
  }
  const unsub = useSelection.subscribe(applyFocus)
  // Re-trim the edges to the node radius whenever the axis scale changes — zoom/pan (relayout)
  // or a tile resize (Plotly.Plots.resize doesn't re-run this mount, so observe directly).
  let trimRaf = 0
  const scheduleTrim = (): void => {
    cancelAnimationFrame(trimRaf)
    trimRaf = requestAnimationFrame(trimEdges)
  }
  // Only on a real size change: an observer reports once as soon as it starts observing, which
  // re-trimmed (a full redraw) right after the trim above.
  const box = el as unknown as Element
  let seen = `${box.clientWidth}x${box.clientHeight}`
  const ro =
    typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => {
          const now = `${box.clientWidth}x${box.clientHeight}`
          if (now === seen) return
          seen = now
          scheduleTrim()
        })
      : null
  ro?.observe(box)
  // Broadcast this network's node hover to the shared store (round-trips to applyFocus above).
  const onHover = (e: { points?: { curveNumber?: number; pointNumber?: number }[] }): void => {
    const pt = e.points?.[0]
    if (!pt || pt.curveNumber !== h.nodeIdx || pt.pointNumber == null) return
    const k = h.nodeOrder[pt.pointNumber] // trace point → logical node index
    if (k != null) useSelection.getState().setHover(h.focusId[k])
  }
  const onUnhover = (): void => useSelection.getState().clearHover()
  const ev = el as unknown as {
    on: (e: string, cb: (...a: unknown[]) => void) => void
    removeListener?: (e: string, cb: (...a: unknown[]) => void) => void
  }
  const onRelayout = (ed: Record<string, unknown>): void => {
    const keys = Object.keys(ed ?? {})
    // Only the range keys (zoom/pan/autorange) change the scale — ignore our own cosmetic writes.
    if (keys.some((k) => k.includes('range'))) scheduleTrim()
    // The labels were (re)placed: the lit nodes' names follow (a lit node whose label is gone
    // is named by the overlay, one that gained a label isn't).
    if (keys.includes('annotations')) {
      last = ' '
      applyFocus()
    }
  }
  ev.on('plotly_hover', onHover as (...a: unknown[]) => void)
  ev.on('plotly_unhover', onUnhover)
  ev.on('plotly_relayout', onRelayout as (...a: unknown[]) => void)
  return (unmounting?: boolean) => {
    legendRefresh.current = null
    unsub()
    // before a redraw, the highlight goes; a chart going away has nothing to restyle
    if (!unmounting) clear()
    cancelAnimationFrame(trimRaf)
    ro?.disconnect()
    ev.removeListener?.('plotly_hover', onHover as (...a: unknown[]) => void)
    ev.removeListener?.('plotly_unhover', onUnhover)
    ev.removeListener?.('plotly_relayout', onRelayout as (...a: unknown[]) => void)
  }
}
