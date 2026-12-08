import { describe, expect, it, vi } from 'vitest'

vi.mock('./annotateShared', () => ({ fetchT: vi.fn() }))

import { parseKeggRelease, parseReactomeRelease, provenanceOf } from './annotateVersions'

describe('source releases', () => {
  it("reads KEGG's release line", () => {
    const info =
      'kegg             Kyoto Encyclopedia of Genes and Genomes\nkg               Release 116.0+/12-03, Dec 25\n'
    expect(parseKeggRelease(info)).toBe('116.0+/12-03')
    expect(parseKeggRelease('<html>busy</html>')).toBe('')
  })
  it("reads Reactome's bare version number, nothing else", () => {
    expect(parseReactomeRelease('95\n')).toBe('95')
    expect(parseReactomeRelease('<html>95</html>')).toBe('')
  })
})

describe('provenanceOf', () => {
  it('sums each source up over the accessions: releases, first and last day', () => {
    const p = provenanceOf(
      [
        { src: { uniprot: { version: '2026_04', fetched: '2026-12-01' } } },
        {
          src: {
            uniprot: { version: '2026_05', fetched: '2026-12-03' },
            kegg: { fetched: '2026-12-03' }
          }
        }
      ],
      ['uniprot', 'kegg']
    )
    expect(p.uniprot).toEqual({
      versions: ['2026_04', '2026_05'],
      from: '2026-12-01',
      to: '2026-12-03'
    })
    // KEGG: one stamped without a release (offline), one cached before stamps were kept
    expect(p.kegg).toEqual({ versions: [], from: '2026-12-03', to: '2026-12-03', unrecorded: 1 })
  })
  it('names only the sources asked for, and none for no accessions', () => {
    const e = [{ src: { uniprot: { fetched: '2026-12-03' } } }]
    expect(Object.keys(provenanceOf(e, ['uniprot']))).toEqual(['uniprot'])
    expect(provenanceOf([], ['uniprot', 'kegg'])).toEqual({})
  })
  it('an accession cached before stamps counts as unrecorded', () => {
    expect(provenanceOf([{}], ['reactome'])).toEqual({ reactome: { versions: [], unrecorded: 1 } })
  })
})
