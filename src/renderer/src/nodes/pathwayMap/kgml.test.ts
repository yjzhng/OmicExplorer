import { describe, expect, it } from 'vitest'
import { parseKgml } from './kgml'

const KGML = `<?xml version="1.0"?>
<!DOCTYPE pathway SYSTEM "https://www.kegg.jp/kegg/xml/KGML_v0.7.2_.dtd">
<pathway name="path:hsa04010" org="hsa" number="04010" title="MAPK signaling pathway" image="x.png">
    <entry id="1" name="hsa:5923 hsa:5924" type="gene" link="https://www.kegg.jp/dbget-bin/www_bget?hsa:5923+hsa:5924">
        <graphics name="RASGRF1, CDC25, CDC25L..." fgcolor="#000000" bgcolor="#BFFFBF"
             type="rectangle" x="566" y="221" width="46" height="17"/>
    </entry>
    <entry id="2" name="cpd:C00076" type="compound" link="x">
        <graphics name="C00076" type="circle" x="100" y="100" width="8" height="8"/>
    </entry>
    <entry id="3" name="path:hsa04210" type="map" link="x">
        <graphics name="Apoptosis" type="roundrectangle" x="900" y="500" width="70" height="25"/>
    </entry>
    <entry id="4" name="hsa:1956" type="gene" link="x">
        <graphics name="EGFR, ERBB, ERBB1, HER1" type="rectangle" x="100" y="50" width="46" height="17"/>
        <graphics name="EGFR, ERBB" type="rectangle" x="300" y="50" width="46" height="17"/>
    </entry>
    <entry id="5" name="hsa:1 hsa:2" type="gene">
        <graphics name="A&amp;B" type="line" coords="1,2,3,4"/>
    </entry>
    <entry id="6" name="undefined" type="group">
        <graphics fgcolor="#000000" bgcolor="#FFFFFF" type="rectangle" x="1" y="1" width="2" height="2"/>
        <component id="1"/>
        <component id="4"/>
    </entry>
    <relation entry1="1" entry2="4" type="PPrel"><subtype name="activation" value="--&gt;"/><subtype name="phosphorylation" value="+p"/></relation>
    <relation entry1="1" entry2="3" type="maplink"><subtype name="compound" value="2"/></relation>
    <reaction id="4" name="rn:R00001" type="irreversible">
        <substrate id="2" name="cpd:C00076"/>
        <product id="7" name="cpd:C00002"/>
    </reaction>
</pathway>`

describe('parseKgml', () => {
  it('reads the title, the entries with their kinds and labels, and the relations', () => {
    const k = parseKgml(KGML)
    expect(k.title).toBe('MAPK signaling pathway')
    expect(k.entries.map((e) => [e.id, e.kind, e.label])).toEqual([
      ['1', 'gene', 'RASGRF1'],
      ['2', 'compound', 'C00076'],
      ['3', 'map', 'Apoptosis'],
      ['4', 'gene', 'EGFR'],
      ['5', 'gene', 'A&B'],
      ['6', 'group', '']
    ])
    expect(k.entries[0].names).toEqual(['hsa:5923', 'hsa:5924'])
    expect(k.entries[5].components).toEqual(['1', '4'])
    expect(k.relations).toEqual([
      { from: '1', to: '4', subtypes: ['activation', 'phosphorylation'] }
    ])
    expect(k.reactions).toEqual([
      { enzymes: ['4'], substrates: ['2'], products: ['7'], reversible: false }
    ])
  })
})
