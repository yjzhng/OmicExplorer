/** The cluster plot's methods rows: how the samples' values are prepared, the embedding and — while
 *  it colours by cluster — the clustering, each default as the engine applies it (engine/plot/cluster.ts,
 *  engine/stats/embed.ts). The look, the plot shown and colouring by condition are left out. */
import { CLUSTER_COLOR } from '../../engine'
import { MIN_COMPLETE_FEATURES } from '../../engine/plot/cluster'
import type { ClusterConfig } from '../../graph/config/cluster'
import { methodRows } from '../../graph/methods/rows'
import type { MethodRow } from '../../graph/methods/types'

const TRANSFORM: Record<string, string> = {
  auto: 'as Clean data',
  log2: 'log₂',
  log10: 'log₁₀',
  none: 'none (linear)'
}
const NORMALIZE: Record<string, string> = {
  median: 'median (each sample’s median subtracted)',
  zscore: 'z-score (each sample centred and scaled to unit SD)',
  quantile: 'quantile (every sample to a common distribution)',
  none: 'none'
}

export function pcaMethods(config: unknown): MethodRow[] {
  const c = config as Partial<ClusterConfig>
  const m = methodRows()
  m.in('Data')
  const transform = c.transform ?? 'auto'
  m.add('transform', TRANSFORM[transform] ?? transform)
  m.add(
    'replicates',
    (c.replicates ?? 'individual') === 'mean' ? 'condition means (replicates averaged)' : 'each'
  )
  m.add(
    'missing values',
    (c.missing ?? 'complete') === 'complete'
      ? `complete cases (genes missing in any sample dropped; the gene mean imputed instead when fewer than ${MIN_COMPLETE_FEATURES} remain)`
      : 'imputed with the gene mean'
  )
  const center = c.center ?? 'none'
  m.add('normalize', NORMALIZE[center] ?? center)
  m.add(
    'gene scaling',
    (c.scale ?? 'none') === 'unit'
      ? 'unit variance (each gene centred and scaled)'
      : 'none (each gene mean-centred)'
  )
  const top = c.topVar ?? 0
  m.add('features', top > 0 ? `the ${top} most variable genes` : 'all')

  m.in('Embedding')
  // embed2D: anything but UMAP / t-SNE is PCA
  const method = c.method === 'umap' || c.method === 'tsne' ? c.method : 'pca'
  if (method === 'umap') {
    m.add('method', 'UMAP (umap-js)')
    m.add('neighbours', '15 (at most the samples − 1)')
    m.add('min distance', 0.1)
    m.add('seed', 42)
  } else if (method === 'tsne') {
    m.add('method', 't-SNE (exact)')
    m.add('perplexity', '30 (at most (samples − 1) / 3, at least 2)')
    m.add('iterations', 500)
    m.add('learning rate', 200)
    m.add('early exaggeration', '4, for the first 100 iterations')
    m.add('seed', 1234)
  } else {
    m.add('method', 'PCA')
    m.add('components', 'PC1 and PC2')
  }

  if (c.colorBy === CLUSTER_COLOR) {
    m.in('Clustering')
    m.add('cluster on', (c.clusterOn ?? 'coords') === 'features' ? 'all features' : 'plotted x/y')
    m.add('method', 'hierarchical, average linkage (UPGMA), euclidean distance')
    const count = c.clusterCount ?? 'fixed'
    m.add(
      'cluster count',
      count === 'conditions'
        ? 'one per condition'
        : count === 'auto'
          ? 'auto (the largest gap in the tree, at most 8)'
          : 'fixed'
    )
    if (count === 'fixed') m.add('clusters', c.clusterK ?? 3)
  }
  return m.rows
}
