<p align="center">
  <img src="build-resources/icon.png" width="96" alt="OmicExplorer icon">
</p>

<h1 align="center">OmicExplorer</h1>

> **Deprecated (December 9, 2026):** OmicExplorer has been succeeded by [ProteomeFlow](https://github.com/yjzhng/ProteomeFlow).
> Please use the new repository for ongoing development and the latest releases.

<p align="center">
  Open-source desktop app for exploring proteomics and other omic data: build an analysis as a workflow of
  steps, then explore linked, interactive plots instantly.
</p>

<p align="center">
  <a href="https://github.com/yjzhng/OmicExplorer/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/yjzhng/OmicExplorer"></a>
  <img alt="Platforms" src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows-lightgrey">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue"></a>
</p>

<p align="center">
  <img src=".github/screenshots/hero.png" alt="USP7 PROTAC NK250 against its parent inhibitor NK192 in Panc89 cells at 72 h: volcano, time response and bubble plots">
  <br>
  <sub>A USP7 degrader against its parent inhibitor in Panc89 cells: volcano, time response and bubble plots. Data: <a href="#examples">Klink et al. 2026</a>.</sub>
</p>

## Features

- **Workflow editor**: chain steps on a canvas or as a form, e.g. Load data → Clean data →
  Compare → plots. Save the whole analysis in one `.omicexplorer` project file.
- **Import**: read your own data, samplesheet and metadata files, or turn one raw export
  (DIA-NN, Spectronaut, MaxQuant or any matrix) into those files with a guided import. Annotations
  (GO, KEGG, Reactome, COG/KOG, MSigDB, STRING) are fetched for you.
- **Clean data**: filter by missing values, impute, normalise to a reference protein, and correct
  batch effects. Subset and Merge steps pick samples or pool datasets.
- **Statistics**:
  - **Compare**: t-tests, or an ANOVA over any number of conditions.
  - **Contrast**: two comparisons side by side.
  - **Curve fit**: dose and time responses, with 4PL curves, a spline detector, the CurveCurator
    score and two-condition response surfaces.
- **Plots**: volcano, MA, scatter, heatmap, PCA / UMAP / t-SNE, enrichment, KEGG / Reactome
  pathway maps, STRING network, dose/time response, 3-D response surfaces, ANOVA variance and
  interaction, curve potency and metrics, sample QC and correlation.
- **Linked exploration**: hover or pin a gene to highlight it in every plot. Search genes and
  pathways, and save gene groups.
- **Results dashboard**: drag and resize tiles, and switch dose, time or any other condition for
  every plot at once.
- **Export**: plots as SVG, PNG or PDF (vector shapes stay editable in Illustrator), tables as CSV
  or XLSX.
- **Local and fast**: a TypeScript engine runs in the app. No Python, server or account is needed,
  and your data never leaves your machine.

## Examples

The example analyses below were created with published USP7 degrader proteomics data (PRIDE
[PXD063917](https://www.ebi.ac.uk/pride/archive/projects/PXD063917) and
[PXD063920](https://www.ebi.ac.uk/pride/archive/projects/PXD063920)). In that study, Panc89 and
Ma-Mel-47 cancer cells were treated with the USP7 PROTACs NK250 and NK266, the parent USP7
inhibitor NK192, or DMSO for 6, 24 and 72 h, in four replicates.

> Klink N, Urban S, Seier JA, Adhikari B, Schwalm MP, Müller J, Dorsch M, Steinbach P, Jung J,
> Vogt M, Kaschani F, Koch J, Führer S, Kaiser M, Schulze N, Knapp S, Wolf E, Paschen A, Grüner BM,
> Gersch M. Targeted degradation of USP7 in solid cancer cells reveals distinct effects of
> deubiquitinase degraders and inhibitors. _Nat Commun_ **17** (2026).
> [doi:10.1038/s41467-026-72295-x](https://doi.org/10.1038/s41467-026-72295-x)

**Workflow editor.** One dataset cleaned once, then compared and contrasted, each step with its
own plots.

![Workflow canvas](.github/screenshots/workflow.png)

**Data quality.** Clean data's plots: heatmap, a gene across every condition, PCA, per-sample CV,
sample correlation and the table.

![Clean data plots: heatmap, bar, PCA, QC, correlation and data table](.github/screenshots/cleandata.png)

**Contrast.** The degrader against the parent inhibitor, each relative to DMSO, side by side.

![Contrast results: scatter, time response, dumbbell and data table](.github/screenshots/contrast.png)

**Built-in User guide.** Every step and plot explained, and searchable.

![User guide searching for "batch"](.github/screenshots/guide.png)

### Example projects

The Home page's **Example project** button opens a ready-made project, with the analysis and plots
already set up. Each one uses a small cut of published data:

| Example              | Data                                                          | Reference                                                                                                                                                     |
| -------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Basic comparison     | MaxLFQ benchmark: HeLa with an E. coli spike-in               | Cox et al. 2014, _Mol Cell Proteomics_ · [PXD000279](https://www.ebi.ac.uk/pride/archive/projects/PXD000279) · [doi](https://doi.org/10.1074/mcp.M113.031591) |
| Three-factor ANOVA   | Mouse liver, brain and muscle × sex × age                     | Wang et al. 2024, _Nat Commun_ · [PXD041400](https://www.ebi.ac.uk/pride/archive/projects/PXD041400) · [doi](https://doi.org/10.1038/s41467-024-50183-6)      |
| Dose × time response | decryptM: bortezomib, 5 doses × 5 times in RPMI 8226 cells    | Zecha et al. 2023, _Science_ · [PXD037285](https://www.ebi.ac.uk/pride/archive/projects/PXD037285) · [doi](https://doi.org/10.1126/science.ade3925)           |
| Curve fitting        | Kinobeads: dasatinib, imatinib and afatinib, EC50 per protein | Klaeger et al. 2017, _Science_ · [PXD005336](https://www.ebi.ac.uk/pride/archive/projects/PXD005336) · [doi](https://doi.org/10.1126/science.aan4368)         |

## Install

Download the latest installer from
[Releases](https://github.com/yjzhng/OmicExplorer/releases/latest):

| Platform                      | File                                                  |
| ----------------------------- | ----------------------------------------------------- |
| macOS, Apple silicon or Intel | `.dmg`: open it and drag OmicExplorer to Applications |
| Windows                       | `.exe` installer                                      |

Updates install from **Settings → About → Updates**.

The app isn't signed with an Apple Developer ID, so macOS blocks the first launch:

- **macOS 15 or newer**: open the app, then **System Settings → Privacy & Security → Open Anyway**.
- **macOS 14 or older**: right-click the app → **Open** → **Open**.

Or run `xattr -dr com.apple.quarantine /Applications/OmicExplorer.app` once.

### Build from source instead

This needs [git](https://git-scm.com) and [Node.js](https://nodejs.org), and avoids the security
prompt. Run the same command again to update.

```sh
# macOS (installs to /Applications)
git clone https://github.com/yjzhng/OmicExplorer.git ~/OmicExplorer
cd ~/OmicExplorer && ./scripts/install-from-source.sh
```

```powershell
# Windows, in PowerShell (installs for the current user)
git clone https://github.com/yjzhng/OmicExplorer.git $HOME\OmicExplorer
cd $HOME\OmicExplorer; powershell -ExecutionPolicy Bypass -File scripts\install-from-source.ps1
```

## Getting started

1. Put your files in a folder, inside an `input/` subfolder.
2. In the app, choose **＋ New project** and add that folder.
3. Add a **Load data** step and pick your files, or use **Interactive** import on a raw export.
4. Add **Clean data**, then **Compare**, then the plots you want, and press **Run**.

To see a finished analysis first, open an **Example project** from the Home page. The in-app
**User guide** (the book icon in the top bar) covers every step and plot.

## Input data

A project reads three CSV files. Only the data matrix is required.

| File                | Contents                                                                                                                                                                     |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `*_datamatrix.csv`  | Values per feature and sample, either wide (a column per sample) or long (`sample` and `value` columns). Blank, `NA` and `0` mean not measured. Raw or log values both work. |
| `*_samplesheet.csv` | One row per sample: `sample`, plus conditions such as `cell`, `cmpd`, `dose`, `time`, `rep`, or your own.                                                                    |
| `*_metadata.csv`    | One row per protein: `uniqID`, plus an optional `gene` label and annotation columns.                                                                                         |

Protein groups (`Q13547;Q92769-2`), isoforms and FASTA headers are matched to the metadata as
exported. [`templates/`](templates/) has a blank template and a filled example of each file. The
User guide lists every accepted column.

## Development

```sh
npm install
npm run dev          # run the app with hot reload
npm test             # unit tests (Vitest)
npm run lint         # ESLint
npm run typecheck    # TypeScript
npm run package      # build the installer into dist/
```

On macOS you can also double-click `OmicExplorer Dev.app`, which runs `npm run dev`.

- **Code layout**: each step and plot is a module under
  [`src/renderer/src/nodes/`](src/renderer/src/nodes/README.md). The analysis engine is in
  `src/renderer/src/engine/` and runs in a Web Worker.
- **Releases**: pushing a version tag builds the macOS and Windows installers on GitHub Actions
  and attaches them to a release. Notes live in [`releases/`](releases/).
- **App identity**: the name, bundle id and build output all come from `package.json`
  (`name`, `productName`, `appConfig`).

## Contributing

Bug reports and pull requests are welcome. Please open an issue first to discuss larger changes.
In the app, **Help → Copy Diagnostics** copies recent errors with app and system details, ready to
paste into a bug report.

## Built with

[Electron](https://www.electronjs.org) · [React](https://react.dev) ·
[React Flow](https://reactflow.dev) · [Plotly](https://plotly.com/javascript/) ·
[react-grid-layout](https://github.com/react-grid-layout/react-grid-layout) ·
[umap-js](https://github.com/PAIR-code/umap-js) · [ELK](https://eclipse.dev/elk/) ·
[PapaParse](https://www.papaparse.com) ·
[Zustand](https://github.com/pmndrs/zustand) · [Vite](https://vitejs.dev)

## License

[MIT](LICENSE)
