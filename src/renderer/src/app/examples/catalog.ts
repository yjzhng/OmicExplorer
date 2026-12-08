/**
 * The Home page's example projects: small cuts of published, measured proteomics data
 * (data/, made by scripts/build_example_data.py), each with a ready-made chain — Load → Clean data
 * → its analysis → plots — so Run shows a finished analysis. Each opens as an unsaved project
 * (openExample.ts).
 *
 * The analyses' settings are the ones used on the same data in the test projects (local/test_examples/),
 * so they're known to run.
 */
import type { Edge } from '@xyflow/react'

import type { CompareConfig } from '../../graph/config/compare'
import type { LoadConfig } from '../../graph/config/load'
import type { StandardizeConfig } from '../../graph/config/standardize'
import { estimatedTileHeight, tidyLayout } from '../../graph/canvas/tidy'
import { makeGroupNode, toChildren } from '../../graph/state/canvasHelpers'
import { makeNode, startingConfig } from '../../graph/state/shared'
import type { GraphNode, NodeKind, PlotGroupConfig } from '../../graph/types'

/** One example's input files, fetched when it's opened (the data stay out of the main bundle). */
type Files = () => Promise<{ datamatrix: string; samplesheet: string; metadata: string }>

export interface Example {
  id: string
  /** the picker's line, and the project's name */
  title: string
  /** what it is, in one short line */
  blurb: string
  /** its reference, short (shown in line in the menu) */
  ref: string
  /** where the data are from */
  source: string
  doi: string
  files: Files
  /** units of the numeric conditions */
  units?: LoadConfig['units']
  /** Clean data's settings */
  clean: Partial<StandardizeConfig>
  /** the analysis step and its settings */
  analysis: { kind: 'compare' | 'curveFit'; config: Partial<CompareConfig> }
  /** plots under Clean data, and under the analysis (kind, its settings over the defaults) */
  cleanPlots: Array<[NodeKind, Record<string, unknown>?]>
  plots: Array<[NodeKind, Record<string, unknown>?]>
}

const raw = (m: { default: string }): string => m.default

/** Clean data for raw label-free intensities: log, drop sparse proteins, align the samples. */
const CLEAN_LFQ: Partial<StandardizeConfig> = {
  logTransform: 'log10',
  cleanupEnabled: true,
  minSamplePct: 70,
  normalizeEnabled: true
}

/** CurveCurator's call on raw p with a 2-fold-ish floor — the kinobeads test project's. */
const CURVECURATOR: CompareConfig['threshold'] = {
  type: 'curvecurator',
  fcLow: -0.5,
  fcHigh: 0.5,
  statMin: -Math.log10(0.05),
  b: 1,
  s0: -0.5,
  statType: 'pP',
  ccCallBy: 'fdr',
  ccQMin: -Math.log10(0.2)
}

export const EXAMPLES: Example[] = [
  {
    id: 'basic',
    title: 'Basic comparison',
    blurb: 'HeLa with an E. coli spike-in, two amounts',
    ref: 'Cox et al. 2014',
    source: 'MaxLFQ benchmark · Cox et al. 2014, Mol Cell Proteomics · PRIDE PXD000279',
    doi: '10.1074/mcp.M113.031591',
    files: async () => ({
      datamatrix: raw(await import('./data/basic/datamatrix.csv?raw')),
      samplesheet: raw(await import('./data/basic/samplesheet.csv?raw')),
      metadata: raw(await import('./data/basic/metadata.csv?raw'))
    }),
    clean: CLEAN_LFQ,
    analysis: {
      kind: 'compare',
      config: {
        analysis: 'compare',
        num: { cmpd: ['Ecoli30'] },
        den: { cmpd: ['Ecoli10'] },
        match: [],
        compared: ['cmpd'],
        pool: []
      }
    },
    cleanPlots: [['qc'], ['pca']],
    plots: [['volcano'], ['heatmap', { capEnabled: false, maxGenes: 50 }]]
  },
  {
    id: 'anova',
    title: 'Three-factor ANOVA',
    blurb: 'Mouse liver, brain, muscle × sex × age',
    ref: 'Wang et al. 2024',
    source: 'Wang et al. 2024, Nat Commun · PRIDE PXD041400',
    doi: '10.1038/s41467-024-50183-6',
    files: async () => ({
      datamatrix: raw(await import('./data/anova/datamatrix.csv?raw')),
      samplesheet: raw(await import('./data/anova/samplesheet.csv?raw')),
      metadata: raw(await import('./data/anova/metadata.csv?raw'))
    }),
    // kept where quantified in 70% of one organ's samples: an organ's own proteins stay
    clean: { ...CLEAN_LFQ, minSamplePctBy: ['@organ'] },
    analysis: {
      kind: 'compare',
      config: {
        analysis: 'anova',
        num: { '@organ': ['brain', 'muscle'], '@sex': ['M'], '@age': ['4w', '8w'] },
        den: { '@organ': ['liver'], '@sex': ['F'], '@age': ['1w'] },
        match: [],
        compared: ['@organ', '@sex', '@age'],
        pool: []
      }
    },
    cleanPlots: [['qc'], ['pca']],
    plots: [
      ['variance', { topGenes: 20 }],
      ['interaction'],
      ['volcano'],
      ['heatmap', { capEnabled: false, maxGenes: 50 }]
    ]
  },
  {
    id: 'dose-response',
    title: 'Dose × time response',
    blurb: 'Bortezomib, 5 doses × 5 times',
    ref: 'Zecha et al. 2023',
    source: 'decryptM · Zecha et al. 2023, Science · PRIDE PXD037285',
    doi: '10.1126/science.ade3925',
    files: async () => ({
      datamatrix: raw(await import('./data/dose-response/datamatrix.csv?raw')),
      samplesheet: raw(await import('./data/dose-response/samplesheet.csv?raw')),
      metadata: raw(await import('./data/dose-response/metadata.csv?raw'))
    }),
    units: { dose: 'nM', time: 'min' },
    clean: {
      logTransform: 'log10',
      cleanupEnabled: true,
      minSamplePct: 90,
      normalizeEnabled: true,
      normalizeSpread: true,
      imputeEnabled: false
    },
    analysis: {
      kind: 'curveFit',
      config: {
        analysis: 'curve_fit',
        curveAxis: 'dose',
        num: { dose: ['0.1', '1', '10', '100', '1000'] },
        den: { dose: ['0'] },
        match: ['cmpd'],
        threshold: {
          type: 'non-linear',
          fcLow: -0.5,
          fcHigh: 0.5,
          statMin: -Math.log10(0.05),
          b: 1,
          s0: -0.5,
          statType: 'pQ'
        },
        detection: 'spline',
        surface: true,
        surfacePair: ['dose', 'time'],
        surfaceIntent: 'shape',
        describeAll: false,
        axisBaseline: { time: 'reference' }
      }
    },
    cleanPlots: [['qc'], ['pca']],
    plots: [
      ['volcano'],
      ['response', { show: 'surface', pair: ['dose', 'time'], dim: '3d' }],
      ['potency', { show: 'all', capEnabled: false, labelTop: 20 }],
      ['heatmap', { capEnabled: false, maxGenes: 50 }]
    ]
  },
  {
    id: 'curve-fitting',
    title: 'Curve fitting',
    blurb: 'Kinase inhibitors, EC50 per protein',
    ref: 'Klaeger et al. 2017',
    source: 'Kinobeads · Klaeger et al. 2017, Science · PRIDE PXD005336',
    doi: '10.1126/science.aan4368',
    files: async () => ({
      datamatrix: raw(await import('./data/curve-fitting/datamatrix.csv?raw')),
      samplesheet: raw(await import('./data/curve-fitting/samplesheet.csv?raw')),
      metadata: raw(await import('./data/curve-fitting/metadata.csv?raw'))
    }),
    units: { dose: 'nM' },
    clean: {
      logTransform: 'log10',
      cleanupEnabled: true,
      minSamplePct: 95,
      normalizeEnabled: true,
      imputeEnabled: true
    },
    analysis: {
      kind: 'curveFit',
      config: {
        analysis: 'curve_fit',
        curveAxis: 'dose',
        num: { dose: ['3', '10', '30', '100', '300', '1000', '3000', '30000'] },
        den: { dose: ['0'] },
        match: ['cell', 'cmpd'],
        threshold: CURVECURATOR,
        interpolation: true,
        detection: '4pl',
        describeAll: true
      }
    },
    cleanPlots: [['qc'], ['pca']],
    plots: [
      ['volcano'],
      ['dr', { axis: 'dose', capEnabled: true, topGenes: 10, view: 'detail' }],
      ['potency', { show: 'all', capEnabled: false, labelTop: 20 }],
      ['curveMad']
    ]
  }
]

/** The tiles' ids (an example's own, never a user's tile's). */
const ID = {
  load: 'ex-load',
  clean: 'ex-clean',
  analysis: 'ex-analysis',
  cleanPlots: 'ex-clean-plots',
  plots: 'ex-plots'
} as const
/** Where every tile starts before the layout (tidyLayout keeps the selection's top-left corner). */
const AT = { x: 0, y: 0 }
/** The first id the project's next tiles take (above every id here). */
export const EXAMPLE_NEXT_ID = 100

/** The example's input files as its Load tile names them. */
export const exampleFileNames = (ex: Example): Record<'data' | 'samplesheet' | 'db', string> => ({
  data: `${ex.id}_datamatrix.csv`,
  samplesheet: `${ex.id}_samplesheet.csv`,
  db: `${ex.id}_metadata.csv`
})

/** The example's ready-made chain. */
export function exampleGraph(ex: Example): { nodes: GraphNode[]; edges: Edge[] } {
  const load = makeNode(ID.load, 'load', AT)
  load.data.config = {
    ...(load.data.config as LoadConfig),
    mode: 'manual',
    ...exampleFileNames(ex),
    ...(ex.units ? { units: ex.units } : null)
  } satisfies LoadConfig
  const clean = makeNode(ID.clean, 'standardize', AT)
  clean.data.config = { ...(clean.data.config as StandardizeConfig), ...ex.clean }
  const analysis = makeNode(ID.analysis, ex.analysis.kind, AT)
  analysis.data.config = { ...(analysis.data.config as CompareConfig), ...ex.analysis.config }
  let id = EXAMPLE_NEXT_ID - 20
  const group = (gid: string, plots: Example['plots']): GraphNode => {
    const children = toChildren(
      plots.map(([kind, over]) => ({ kind, config: startingConfig(kind, over) })),
      id
    )
    id += children.length
    return makeGroupNode(gid, AT, children)
  }
  const cleanPlots = group(ID.cleanPlots, ex.cleanPlots)
  const plots = group(ID.plots, ex.plots)
  const edge = (source: string, target: string): Edge => ({
    id: `ex-e-${source}-${target}`,
    source,
    target
  })
  const nodes = [load, clean, analysis, cleanPlots, plots]
  const edges = [
    edge(ID.load, ID.clean),
    edge(ID.clean, ID.analysis),
    edge(ID.clean, ID.cleanPlots),
    edge(ID.analysis, ID.plots)
  ]
  // Laid out as the canvas's Tidy lays them (each tile's height as Tidy estimates it undrawn).
  const pos = tidyLayout(
    nodes.map((n) => ({
      id: n.id,
      ...AT,
      h: estimatedTileHeight(
        n.data.kind === 'plotGroup' ? (n.data.config as PlotGroupConfig).children.length : 0
      )
    })),
    edges
  )
  return { nodes: nodes.map((n) => ({ ...n, position: pos.get(n.id) ?? n.position })), edges }
}
