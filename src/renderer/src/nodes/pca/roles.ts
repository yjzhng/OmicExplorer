/** Cluster plot's settings by role (graph/config/roles.ts): how the samples' values are prepared,
 *  the embedding and — colouring by cluster — the clustering are its run's (clusterRunOf; a change
 *  needs another run) — analysis, as is `colorBy`, which turns that clustering on. Colouring by
 *  condition, the plot shown, centroids and outlines, the legend and marker look are look. */
import type { ClusterConfig } from '../../graph/config/cluster'
import type { SettingRoles } from '../../graph/config/roles'

export const pcaRoles: SettingRoles<ClusterConfig> = {
  categorical: 'look',
  method: 'analysis',
  colorBy: 'analysis',
  colorConds: 'look',
  groupConds: 'look',
  colorPicks: 'look',
  fadeCond: 'look',
  clusterOn: 'analysis',
  clusterCount: 'analysis',
  clusterK: 'analysis',
  display: 'look',
  outline: 'look',
  territory: 'look',
  plot: 'look',
  loadings: 'look',
  legend: 'look',
  schemeColor: 'look',
  schemeShade: 'look',
  schemeArrow: 'look',
  markerSize: 'look',
  markerOpacity: 'look',
  centroidSize: 'look',
  centroidOpacity: 'look',
  outlineWidth: 'look',
  outlineColor: 'look',
  arrows: 'look',
  trailWidth: 'look',
  trailOpacity: 'look',
  arrowSize: 'look',
  markersUnderArrows: 'look',
  scale: 'analysis',
  missing: 'analysis',
  center: 'analysis',
  topVar: 'analysis',
  transform: 'analysis',
  replicates: 'analysis',
  quick: 'look',
  axes: 'look',
  axisMode: 'look'
}
