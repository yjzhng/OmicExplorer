/** PlotlyChart's link to the shared selection: subscribed once, it restyles the affected traces
 *  on each hover / pin (rAF-coalesced), bolds the ticks and legend entries of the active genes'
 *  rows and adjusts the collision-managed labels in place — without re-rendering the chart. */
import Plotly, { type PlotlyGraphDiv } from 'plotly.js-strict-dist-min'
import { applyHighlight, type OverlayNames, type Trace } from './highlight'
import { labelOpacity, labelText } from './labels'
import { useSelection } from '../useSelection'
import type { ChartRefs } from './chartRefs'

/** Subscribe chart `el` to the selection store; returns the unsubscribe. A chart scrolled out of
 *  view skips the restyle and catches up when it's back. */
export function syncSelection(
  el: PlotlyGraphDiv,
  r: Pick<
    ChartRefs,
    | 'memberIdsOf'
    | 'pinIdsOf'
    | 'data'
    | 'active'
    | 'pinned'
    | 'bases'
    | 'applied'
    | 'guideDim'
    | 'emph'
    | 'boldTicks'
    | 'boldSig'
    | 'baseAnnots'
    | 'labelsInPlace'
  >,
  namesNow: () => OverlayNames
): () => void {
  let raf = 0
  // A chart scrolled out of view skips the restyle (it is a redraw nobody sees) and catches up
  // once it scrolls back in — as applyHighlight skips one in a hidden tab.
  let visible = true
  let stale = false
  const io = new IntersectionObserver((entries) => {
    visible = entries.some((e) => e.isIntersecting)
    if (visible && stale) {
      stale = false
      apply()
    }
  })
  io.observe(el)
  const apply = (): void => {
    const { hoverId, hoverMembers, pinnedIds } = useSelection.getState()
    const active = new Set(pinnedIds)
    if (hoverId) {
      active.add(hoverId)
      // a group of this chart's own marks (a term module) focuses each of them
      for (const m of r.memberIdsOf.current?.(hoverId) ?? []) active.add(m)
    }
    // A hovered group (an enrichment term, a STRING cluster — in this view or another) lights
    // its member genes here as a hovered gene is lit. The bold labels keep to the group itself,
    // so other terms sharing a gene don't bold with it.
    const lit = new Set(active)
    for (const g of hoverMembers) lit.add(g)
    // …and the other way: a mark that stands for genes (an enrichment term — pinIdsOf) is
    // selected while EVERY one of its genes is — what clicking it selects — so a clicked term
    // stays highlighted (its label bold) and the rest fade, as hovering it does; terms that only
    // share some of its genes don't light with it.
    const selectedOwn = new Set<string>()
    const genesOf = r.pinIdsOf.current
    // A gene hovered in ANOTHER view (not one of this chart's own marks) lights the marks that
    // stand for that one gene (a curve QC residual), as it lights a gene's point elsewhere.
    const hoveredGenes = new Set<string>()
    if (hoverId && genesOf?.(hoverId) == null) {
      hoveredGenes.add(hoverId)
      for (const g of hoverMembers) hoveredGenes.add(g)
    }
    if (genesOf && (pinnedIds.size || hoveredGenes.size)) {
      for (const raw of r.data.current) {
        const t = raw as Trace & { __oeOwnIds?: boolean }
        if (!t.__oeOwnIds || !Array.isArray(t.customdata)) continue
        for (const id of t.customdata) {
          if (typeof id !== 'string' || selectedOwn.has(id)) continue
          const genes = genesOf(id)
          if (!genes?.length) continue
          if (
            genes.every((g) => pinnedIds.has(g)) ||
            (genes.length === 1 && hoveredGenes.has(genes[0]))
          )
            selectedOwn.add(id)
        }
      }
    }
    for (const id of selectedOwn) lit.add(id)
    // Bold ticks: a group hovered in ANOTHER view bolds its members' ticks here, as a hovered
    // gene does; one this view owns (its own term) bolds only itself — and the selected terms.
    const ownGroup = !!hoverId && r.pinIdsOf.current?.(hoverId) != null
    const bold = ownGroup ? new Set([...active, ...selectedOwn]) : lit
    // the overlay (enlarged, named points) and labels take the members too
    r.active.current = lit
    r.pinned.current = new Set(pinnedIds)
    cancelAnimationFrame(raf)
    if (!visible) {
      stale = true
      return
    }
    raf = requestAnimationFrame(() => {
      applyHighlight(
        el,
        r.data.current,
        lit,
        r.bases.current,
        r.applied,
        r.guideDim.current,
        r.emph.current,
        namesNow()
      )
      // Bold the y-tick label of any pathway containing an active (hovered/pinned) gene, and (when
      // provided) rebuild the category legend so the active pathways' categories bold too.
      const bt = r.boldTicks.current
      if (bt) {
        const boldRow = bt.genesByTick.map((g) => g.some((x) => bold.has(x)))
        const anyActive = boldRow.some(Boolean)
        const sig = boldRow.map((b) => (b ? '1' : '0')).join('')
        if (sig !== r.boldSig.current) {
          r.boldSig.current = sig
          const tt = boldRow.map((on, i) => bt.tickLabel(i, on, anyActive))
          const update: Record<string, unknown> = { [`${bt.axis ?? 'y'}axis.ticktext`]: tt }
          // Legend: re-text each per-category item (separate annotations, fixed positions) so the
          // active category's entry stands out and the others mute — without shifting them.
          const legendItemText = bt.legendItemText
          if (legendItemText && bt.categoryByTick) {
            const activeCats = new Set<string>()
            boldRow.forEach((b, i) => {
              const c = bt.categoryByTick![i]
              if (b && c) for (const k of typeof c === 'string' ? [c] : c) activeCats.add(k)
            })
            r.baseAnnots.current.forEach((a, idx) => {
              const cat = (a as Record<string, unknown>)?.__oeLegendCat
              if (typeof cat === 'string')
                update[`annotations[${idx}].text`] = legendItemText(
                  cat,
                  activeCats.has(cat),
                  activeCats.size > 0
                )
            })
          }
          try {
            void (
              Plotly as unknown as {
                relayout: (el: PlotlyGraphDiv, u: Record<string, unknown>) => Promise<unknown>
              }
            ).relayout(el, update)
          } catch {
            /* cosmetic */
          }
        }
      }
      // Collision-managed gene labels, adjusted in place (so they don't re-place) by the same
      // rule the placement pass uses (see labelOpacity).
      const liveAnns = (el as unknown as { layout?: { annotations?: unknown[] } }).layout
        ?.annotations
      if (Array.isArray(liveAnns)) {
        const upd: Record<string, unknown> = {}
        liveAnns.forEach((a, i) => {
          const lid = (a as { __oeLabelId?: string }).__oeLabelId
          if (typeof lid !== 'string') return
          const inPlace = r.labelsInPlace.current
          // in place, a hovered group's members keep (and bold) their labels as its genes do
          const on = inPlace ? lit : active
          const op = labelOpacity(lid, on, inPlace)
          // Also write the value onto the live object so a placement that lands between this
          // read and the relayout can't leave the two out of step.
          if ((a as { opacity?: number }).opacity !== op) {
            ;(a as { opacity?: number }).opacity = op
            upd[`annotations[${i}].opacity`] = op
          }
          const base = (a as { __oeLabelText?: string }).__oeLabelText
          const text = base != null ? labelText(base, lid, on, inPlace) : undefined
          if (text != null && (a as { text?: string }).text !== text) {
            ;(a as { text?: string }).text = text
            upd[`annotations[${i}].text`] = text
          }
        })
        if (Object.keys(upd).length) {
          try {
            void (
              Plotly as unknown as {
                relayout: (el: PlotlyGraphDiv, u: Record<string, unknown>) => Promise<unknown>
              }
            ).relayout(el, upd)
          } catch {
            /* cosmetic */
          }
        }
      }
    })
  }
  apply()
  const unsub = useSelection.subscribe(apply)
  return () => {
    cancelAnimationFrame(raf)
    io.disconnect()
    unsub()
  }
}
