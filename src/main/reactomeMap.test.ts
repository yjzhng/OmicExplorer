import { describe, expect, it } from 'vitest'
import { reactomeCatalogue, trim } from './reactomeMap'

const box = { x: 0, y: 0, width: 10, height: 5 }

describe('trim (Reactome diagram → what the pathway map draws)', () => {
  it("reads each entity's accessions through its complexes and sets, and its reactions", () => {
    const d = {
      displayName: 'RAF activation',
      nodes: [
        {
          id: 1,
          reactomeId: 100,
          displayName: 'RAF:MEK [cytosol]',
          renderableClass: 'Complex',
          prop: box
        },
        {
          id: 2,
          reactomeId: 200,
          displayName: 'ATP [cytosol]',
          renderableClass: 'Chemical',
          prop: box
        },
        { id: 3, reactomeId: 300, displayName: 'Note', renderableClass: 'Note', prop: box }
      ],
      edges: [
        {
          reactomeId: 900,
          displayName: 'RAF phosphorylates MEK',
          renderableClass: 'Reaction',
          position: { x: 5, y: 5 },
          inputs: [{ id: 1 }, { id: 2 }],
          outputs: [{ id: 1 }],
          catalysts: [{ id: 1 }]
        },
        {
          reactomeId: 901,
          displayName: 'link',
          renderableClass: 'EntitySetAndMemberLink',
          position: { x: 0, y: 0 },
          inputs: [{ id: 1 }],
          outputs: [{ id: 2 }]
        }
      ],
      compartments: [{ displayName: 'cytosol', prop: { x: 0, y: 0, width: 50, height: 50 } }]
    }
    const g = {
      nodes: [
        { dbId: 100, children: [101, 102] },
        { dbId: 101, identifier: 'P04049', referenceType: 'ReferenceGeneProduct' },
        { dbId: 102, children: [103] },
        { dbId: 103, identifier: 'Q02750-2', referenceType: 'ReferenceIsoform' },
        { dbId: 200, identifier: '15422', referenceType: 'ReferenceMolecule' }
      ],
      subpathways: [{ stId: 'R-HSA-1', displayName: 'Sub', events: [900] }]
    }
    const t = trim(d, g)
    expect(t.nodes?.map((n) => [n.id, n.kind, n.accs])).toEqual([
      [1, 'gene', ['P04049', 'Q02750']],
      [2, 'compound', []]
    ])
    expect(t.reactions?.map((r) => [r.rid, r.inputs, r.outputs, r.catalysts])).toEqual([
      [900, [1, 2], [1], [1]]
    ])
    expect(t.compartments?.[0].name).toBe('cytosol')
    expect(t.processes).toEqual([{ id: 'R-HSA-1', name: 'Sub', reactions: [900] }])
  })
})

describe("reactomeCatalogue (a species' maps, placed in the hierarchy)", () => {
  const pathways = [
    'R-HSA-1\tSignal Transduction\tHomo sapiens',
    'R-HSA-2\tSignaling by MAPK\tHomo sapiens',
    'R-HSA-3\tRAF activation\tHomo sapiens',
    'R-HSA-4\tRAF dimerisation\tHomo sapiens',
    'R-HSA-5\tDisease\tHomo sapiens',
    'R-MMU-3\tRAF activation\tMus musculus'
  ].join('\n')
  const relations = [
    'R-HSA-1\tR-HSA-2',
    'R-HSA-2\tR-HSA-3',
    'R-HSA-3\tR-HSA-4',
    'R-HSA-5\tR-HSA-3'
  ].join('\n')

  it('lists pathways down to level 3, under each top level and level 2 that reaches them', () => {
    const cat = reactomeCatalogue(pathways, relations, 'R-HSA-')
    expect(Object.fromEntries(cat.map((m) => [m.id, m.places]))).toEqual({
      'R-HSA-1': [{ cat: 'Signal Transduction', grp: undefined }],
      'R-HSA-2': [{ cat: 'Signal Transduction', grp: undefined }],
      // level 3 under one path, level 2 under the other
      'R-HSA-3': [
        { cat: 'Signal Transduction', grp: 'Signaling by MAPK' },
        { cat: 'Disease', grp: undefined }
      ],
      // level 3 under Disease › RAF activation; level 4 under Signal Transduction (not listed there)
      'R-HSA-4': [{ cat: 'Disease', grp: 'RAF activation' }],
      'R-HSA-5': [{ cat: 'Disease', grp: undefined }]
    })
  })

  it('without the hierarchy, every pathway, unplaced', () => {
    expect(reactomeCatalogue(pathways, null, 'R-HSA-').map((m) => m.places)).toEqual(
      Array(5).fill(undefined)
    )
  })
})
