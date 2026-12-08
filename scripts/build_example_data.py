"""The Home page's example projects' data: small cuts of published, measured proteomics data,
each written as the app's three manual-input files (datamatrix, samplesheet, metadata).

    python3 -I scripts/build_example_data.py

Reads the data matrices the local/test_examples/ builds make (local, gitignored: run their build_*.py
first), and writes src/renderer/src/app/examples/data/<example>/:
    datamatrix.csv   UniProtIDs + one column per sample (the matrix's raw intensities; 0 = not
                     measured, as MaxQuant writes it)
    samplesheet.csv  sample -> its conditions
    metadata.csv     uniqID -> gene (as the deposit names it; plus `organism` for MaxLFQ)

    basic          MaxLFQ benchmark (Cox et al. 2014, MCP; PRIDE PXD000279): HeLa lysate with
                   E. coli lysate at a low (Ecoli10) or 3x higher (Ecoli30) amount, 3 replicates.
                   E. coli proteins should come out ~3x up, HeLa unchanged (`organism`).
    anova          Mouse organs (PRIDE PXD041400; doi:10.1038/s41467-024-50183-6): liver, brain and
                   muscle x sex x age (1, 4, 8 weeks), 5 mice each (brain 1w F: 4), DIA-NN. Organ,
                   sex and age are custom conditions; rep is the mouse. Proteins quantified in
                   under 70% of every organ's samples are left out.
    dose-response  decryptM (Zecha et al. 2023, Science; PRIDE PXD037285): RPMI-8226 myeloma cells,
                   bortezomib at 5 doses (0.1-1000 nM) x 5 times (1-16 h) + DMSO at each time,
                   TMT full proteome, one replicate.
    curve-fitting  Kinobeads (Klaeger et al. 2017, Science; PRIDE PXD005336): a 4-cell-line lysate
                   competed with dasatinib, imatinib and afatinib at 8 doses (3-30000 nM) + each
                   series' own DMSO pulldown (dose 0), one replicate.

Proteins with no value in any kept sample are left out. Gene names come from the deposits'
MaxQuant tables (proteinGroups `Gene names`, decryptM's curves `Gene names`) or DIA-NN's
`Genes`: the first name.
"""

import csv
import os
import re
import sys

csv.field_size_limit(sys.maxsize)
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..')
TEST = os.path.join(ROOT, 'local', 'test_examples')
OUT = os.path.join(ROOT, 'src', 'renderer', 'src', 'app', 'examples', 'data')
SWISSPROT = re.compile(r'^[OPQ][0-9][A-Z0-9]{3}[0-9]$')


def read_matrix(path):
    with open(path, newline='', encoding='utf-8') as fh:
        r = csv.reader(fh)
        header = next(r)
        return header, list(r)


def first(s, sep=';'):
    return next((x for x in s.split(sep) if x), '')


def genes_from_groups(paths, ids_col='Protein IDs', gene_col='Gene names'):
    """accession -> first gene name, over every accession of every group in these tables."""
    out = {}
    for path in paths:
        with open(path, newline='', encoding='utf-8') as fh:
            for g in csv.DictReader(fh, delimiter='\t'):
                gene = first(g.get(gene_col) or '')
                if not gene:
                    continue
                for acc in (g.get(ids_col) or '').split(';'):
                    if acc:
                        out.setdefault(acc, gene)
    return out


def write(example, samples, rows, meta_cols=('gene',)):
    """samples: [(column name, {condition: value})]; rows: [(id, [values], {meta col: value})]."""
    d = os.path.join(OUT, example)
    os.makedirs(d, exist_ok=True)
    conds = list(dict.fromkeys(k for _, c in samples for k in c))
    kept = [(pid, vals, meta) for pid, vals, meta in rows
            if any(float(v or 0) for v in vals)]
    with open(os.path.join(d, 'datamatrix.csv'), 'w', newline='', encoding='utf-8') as fh:
        w = csv.writer(fh, lineterminator='\n')
        w.writerow(['UniProtIDs'] + [s for s, _ in samples])
        for pid, vals, _ in kept:
            w.writerow([pid] + [v if v not in ('', None) else '0' for v in vals])
    with open(os.path.join(d, 'samplesheet.csv'), 'w', newline='', encoding='utf-8') as fh:
        w = csv.writer(fh, lineterminator='\n')
        w.writerow(['sample'] + conds)
        for s, c in samples:
            w.writerow([s] + [c.get(k, '') for k in conds])
    with open(os.path.join(d, 'metadata.csv'), 'w', newline='', encoding='utf-8') as fh:
        w = csv.writer(fh, lineterminator='\n')
        w.writerow(['uniqID'] + list(meta_cols))
        for pid, _, meta in kept:
            w.writerow([pid] + [meta.get(k, '') for k in meta_cols])
    named = sum(1 for _, _, m in kept if m.get('gene'))
    print(f'{example}: {len(kept)} proteins ({named} with a gene name) x {len(samples)} samples'
          f' -> {os.path.relpath(d, ROOT)}')


# ── basic: MaxLFQ ────────────────────────────────────────────────────────────────────────────
def basic():
    header, rows = read_matrix(os.path.join(TEST, 'MaxLFQ', 'MaxLFQ.csv'))
    cols = [i for i, c in enumerate(header) if c.startswith('Intensity_')]
    samples = []
    for i in cols:
        m = re.fullmatch(r'Intensity_([^_]+)_([^_]+)_r(\d+)', header[i])
        samples.append((header[i], {'cell': m[1], 'cmpd': m[2], 'rep': m[3]}))
    ig, io = header.index('Gene'), header.index('Organism')
    out = [(r[0], [r[i] for i in cols], {'gene': first(r[ig]), 'organism': r[io]}) for r in rows]
    write('basic', samples, out, ('gene', 'organism'))


# ── anova: mouse organs ──────────────────────────────────────────────────────────────────────
ORGANS = ('liver', 'brain', 'muscle')


def anova():
    header, rows = read_matrix(os.path.join(TEST, 'MouseOrgans', 'MouseOrgans.csv'))
    pat = re.compile(r'Intensity_([^_]+)_([MF])_(\d+w)_r(\d+)')
    picked = []
    for i, c in enumerate(header):
        m = pat.fullmatch(c)
        if m and m[1] in ORGANS:
            picked.append((i, m))
    picked.sort(key=lambda im: (ORGANS.index(im[1][1]), int(im[1][3][:-1]), im[1][2]))
    samples = [(header[i], {'organ': m[1], 'sex': m[2], 'age': m[3], 'rep': m[4]})
               for i, m in picked]
    ig = header.index('Gene')
    # DIA-NN searched all ten organs together, so many proteins are sparse in these three: keep
    # those quantified in 70% of one organ's samples (what the example's Clean data keeps anyway)
    by_organ = {o: [i for i, m in picked if m[1] == o] for o in ORGANS}
    out = [(r[0], [r[i] for i, _ in picked], {'gene': first(r[ig])}) for r in rows
           if any(sum(1 for i in ix if r[i]) >= 0.7 * len(ix) for ix in by_organ.values())]
    write('anova', samples, out)


# ── dose-response: decryptM bortezomib ───────────────────────────────────────────────────────
def dose_response():
    header, rows = read_matrix(os.path.join(TEST, 'decryptM', 'decryptM_full.csv'))
    pat = re.compile(r'Intensity_RPMI8226_(Bortezomib|DMSO)_([\d.]+)nM_(\d+)min_r(\d+)')
    picked = [(i, pat.fullmatch(c)) for i, c in enumerate(header)]
    picked = [(i, m) for i, m in picked if m]
    # vehicle first, then by time and dose: each time's block reads DMSO, then the doses up
    picked.sort(key=lambda im: (int(im[1][3]), im[1][1] != 'DMSO', float(im[1][2])))
    samples = [(header[i], {'cell': 'RPMI8226', 'cmpd': m[1], 'dose': m[2], 'time': m[3],
                            'rep': m[4]}) for i, m in picked]
    curves = os.path.join(TEST, 'decryptM', 'raw', 'Proteasome_Inhibitors', 'Fullproteome')
    genes = genes_from_groups([os.path.join(curves, f) for f in sorted(os.listdir(curves))
                               if f.startswith('curves_') and f.endswith('.txt')])
    out = [(r[0], [r[i] for i, _ in picked], {'gene': genes.get(r[0], '')}) for r in rows]
    write('dose-response', samples, out)


# ── curve-fitting: kinobeads ─────────────────────────────────────────────────────────────────
KINOBEADS_DRUGS = ('Dasatinib', 'Imatinib', 'Afatinib')


def curve_fitting():
    header, rows = read_matrix(os.path.join(TEST, 'kinobeads', 'kinobeads_selected.csv'))
    pat = re.compile(r'Intensity_4-cell-mix_([^_]+)_([\d.]+)nM_r(\d+)')
    picked = []
    for i, c in enumerate(header):
        m = pat.fullmatch(c)
        if m and m[1] in KINOBEADS_DRUGS:
            picked.append((i, m))
    picked.sort(key=lambda im: (KINOBEADS_DRUGS.index(im[1][1]), float(im[1][2])))
    samples = [(header[i], {'cell': '4-cell-mix', 'cmpd': m[1], 'dose': m[2], 'rep': m[3]})
               for i, m in picked]
    txt = os.path.join(TEST, 'kinobeads', 'raw', 'txt')
    genes = genes_from_groups([os.path.join(txt, f'{d}_proteinGroups.txt') for d in KINOBEADS_DRUGS])
    out = [(r[0], [r[i] for i, _ in picked], {'gene': genes.get(r[0], '')}) for r in rows]
    write('curve-fitting', samples, out)


def main():
    basic()
    anova()
    dose_response()
    curve_fitting()


if __name__ == '__main__':
    sys.exit(main())
