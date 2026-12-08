import { describe, expect, it } from 'vitest'

import { keptProvenance, provenanceText } from './provenance'

const P = {
  uniprot: { versions: ['2026_04'], from: '2026-12-01', to: '2026-12-01' },
  kegg: { versions: ['116.0+/12-03'], from: '2026-12-03', to: '2026-12-03' },
  cog: { versions: ['COG2020 (categories COG2024)'], from: '2026-12-01', to: '2026-12-01' },
  reactome: { versions: [], unrecorded: 12 }
}

describe('annotation provenance', () => {
  it('keeps the sources whose columns the annotations still carry', () => {
    expect(Object.keys(keptProvenance(P, ['proteinName', 'KEGG']))).toEqual(['uniprot', 'kegg'])
    expect(keptProvenance(P, [])).toEqual({})
  })
  it('one line: each release, the days fetched, and a note when some were never recorded', () => {
    const t = provenanceText({ provenance: P, fields: ['geneName', 'KEGG', 'COG', 'Reactome'] })
    expect(t?.line).toBe(
      'UniProt 2026_04 · KEGG 116.0+/12-03 · Reactome · COG2020 (categories COG2024) · fetched 2026-12-01 to 2026-12-03 · partly unrecorded'
    )
    expect(t?.title).toContain('Reactome; 12 proteins cached before releases were recorded')
    expect(t?.title).toContain('Re-fetch to record every protein')
  })
  it('nothing recorded: no line', () => {
    expect(provenanceText({ fields: ['geneName'] })).toBeNull()
    expect(provenanceText(undefined)).toBeNull()
  })
})
