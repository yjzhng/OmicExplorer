/** The refs PlotlyChart's once-bound handlers read (see PlotlyChart for what each holds): handed to
 *  the parts in this folder as the SAME ref objects the component keeps, so a handler bound on the
 *  first draw still sees the latest value. */
import type { PlotLabel, LabelInputs } from './labels'
import type { BaseOpacity } from './highlight'
import type { Regions } from './selectRegion'
import type { FitState } from './boxFit'
import type { GuideDrag } from './guides'
import type { ResolvedHighlight } from '../pointStyle'
import type { PlotlyChartProps } from './chartProps'

/** A ref as the handlers use it: read and written through `current`. */
export type Ref<T> = { current: T }

export interface ChartRefs {
  data: Ref<unknown[]>
  bases: Ref<BaseOpacity[]>
  applied: Ref<string[]>
  emph: Ref<ResolvedHighlight>
  active: Ref<Set<string>>
  pinned: Ref<Set<string>>
  guideDim: Ref<boolean>
  hoverSuppressed: Ref<boolean>
  boldTicks: Ref<PlotlyChartProps['boldTicks']>
  boldSig: Ref<string>
  annotationClick: Ref<PlotlyChartProps['onAnnotationClick']>
  pinIdsOf: Ref<PlotlyChartProps['pinIdsOf']>
  memberIdsOf: Ref<PlotlyChartProps['memberIdsOf']>
  linkDelay: Ref<number | undefined>
  regions: Ref<Regions | null>
  guides: Ref<GuideDrag[] | undefined>
  onGuide: Ref<PlotlyChartProps['onGuide']>
  onCamera: Ref<PlotlyChartProps['onCamera']>
  publish: Ref<() => void>
  tip: Ref<HTMLDivElement | null>
  labels: Ref<PlotLabel[] | undefined>
  labelColor: Ref<string | undefined>
  labelsAbove: Ref<boolean | undefined>
  labelsInPlace: Ref<boolean>
  baseAnnots: Ref<unknown[]>
  lastPlaced: Ref<{ inputs: LabelInputs; out: string[] } | null>
  pinnedMargin: Ref<boolean>
  fit: Ref<FitState | null>
  layout: Ref<Record<string, unknown> | undefined>
}
