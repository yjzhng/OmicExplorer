import type { Getter, GraphState, StoreSet } from '../store'
import { canvasWiringSlice } from './canvasWiring'
import { canvasTilesSlice } from './canvasTiles'
import { canvasCopySlice } from './canvasCopy'
import { canvasGroupsSlice } from './canvasGroups'
import { canvasArrangeSlice } from './canvasArrange'

/** Canvas editing: wiring, adding / removing / copying tiles, placeholders, selection, plot groups, frames, tidy. */
export function canvasSlice(
  set: StoreSet,
  get: Getter
): Pick<
  GraphState,
  | 'frameNodes'
  | 'unframeNodes'
  | 'editFrame'
  | 'selectTiles'
  | 'setFrameFolded'
  | 'renameFrame'
  | 'onNodesChange'
  | 'onEdgesChange'
  | 'onConnect'
  | 'onReconnect'
  | 'onEdgesDelete'
  | 'removeEdge'
  | 'isValidConnection'
  | 'addNode'
  | 'addPlaceholder'
  | 'resolvePlaceholder'
  | 'cancelPlaceholder'
  | 'deleteNode'
  | 'duplicateNode'
  | 'duplicateNodes'
  | 'copyTiles'
  | 'copiedHere'
  | 'pasteTiles'
  | 'selectNode'
  | 'selectChildCard'
  | 'setCanvasSelection'
  | 'moveStep'
  | 'moveItem'
  | 'renameNode'
  | 'groupNodes'
  | 'ungroupNodes'
  | 'addGroupChild'
  | 'addGroupChildren'
  | 'removeGroupChildren'
  | 'removeGroupChild'
  | 'moveGroupChild'
  | 'setGroupsCollapsed'
  | 'tidyNodes'
  | 'cascadeNodes'
  | 'changeOp'
> {
  return {
    ...canvasWiringSlice(set, get),
    ...canvasTilesSlice(set, get),
    ...canvasCopySlice(set, get),
    ...canvasGroupsSlice(set, get),
    ...canvasArrangeSlice(set, get)
  }
}
