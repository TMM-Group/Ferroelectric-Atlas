# Ferroelectric Atlas

[**Open Ferroelectric Atlas**](https://tmm-group.github.io/Ferroelectric-Atlas/) · [P–E Loop Analyzer](https://tmm-group.github.io/Ferroelectric-Atlas/#loops) · [PFM Studio](https://tmm-group.github.io/Ferroelectric-Atlas/#pfm) · [Experimental Database](https://tmm-group.github.io/Ferroelectric-Atlas/#database) · [Sources & Credits](https://tmm-group.github.io/Ferroelectric-Atlas/#sources)

**[TMM Group](https://tmm-group.github.io/) · v0.1.1**

Ferroelectric Atlas connects published electrical measurements with tools for analyzing polarization hysteresis, imaging contrast and local switching. Try the curated data or analyze a measurement from your lab. Your files are processed in the active browser tab and cleared when you reload.

## Three ways to start

**Compare P–E loops.** Open the [22 °C doped PZT trace](https://tmm-group.github.io/Ferroelectric-Atlas/#loops/sd-23473-103721), choose **Compare** and add a higher temperature from the same series. Read interpolated remanence, coercive fields, imprint, peak magnitude and apparent energy loss. Compare up to four measurements, inspect individual points and export CSV, SVG or high-resolution PNG.

**Measure image contrast.** Open the [PZT phase map](https://tmm-group.github.io/Ferroelectric-Atlas/#pfm/mixed-phase), compare the grayscale, edge and mask views, and adjust the threshold or minimum region area. Choose **Methods** beside **Segmentation** to see the current settings, processing steps and limitations. Download the binary mask, individual region measurements and summary. In [Local spectroscopy](https://tmm-group.github.io/Ferroelectric-Atlas/#pfm/beps), select a pixel and move the bias slider to explore 96 steps on a 60 × 60 grid.

**Inspect experimental records.** Search by composition, technique, author or DOI. Each record carries measurement conditions, source links, licensing and processing notes. Open a trace or map in its analysis tool. Download the filtered catalog as CSV, the structured records as JSON, or a ZIP with the selected data assets.

## Bring your own measurements

| Input | How to prepare it |
| --- | --- |
| P–E or P–V data | Import CSV, TSV, DAT, TXT, XLSX or paste a numeric table. Retain acquisition order. Select the sheet, columns, units and rows for one cycle. Voltage requires film thickness and charge requires electrode area. |
| PFM images | Import PNG, JPG, WebP or BMP. Use unannotated grayscale images with square pixels. Enter the horizontal scan width in μm to convert pixel lengths to physical units. |

The [analysis methods](METHODS.md) document interpolation, closure tolerances, unit conversion, segmentation, limitations and file size limits. Recoverable energy and efficiency require a consistent unipolar cycle. Invalid or ambiguous quantities remain blank. Segmentation identifies contrast regions and does not establish polarization direction or prove ferroelectricity. Static maps and the local spectroscopy grid were acquired separately.

## Data and attribution

Open [Sources & Credits](https://tmm-group.github.io/Ferroelectric-Atlas/#sources) for the original downloads, links to each paper and dataset, and a [BibTeX file](references.bib) with platform, data and method references.

This snapshot contains **80 records**. Each temperature, frequency, cycle count or image channel may contribute a separate record. The spectroscopy grid counts once. The collection includes **55 P–E loops** with 10,927 points, 8 P–V traces, 2 I–E traces, 3 local amplitude/phase data sets, 11 PFM and topography maps and 1 grid of 3,600 local spectra.

| Material | Included measurements | Credit and original data |
| --- | --- | --- |
| Doped PZT ceramic | 24 P–E loops | [Bochenek & Niemiec, Applied Physics A (2018)](https://doi.org/10.1007/s00339-018-2203-3) via [NIMS Starrydata](https://starrydata.github.io/starrydata_datasets/) |
| BNT–KNN | 10 P–E loops | [Chandrasekhar & Kumar, Processing and Application of Ceramics (2016)](https://doi.org/10.2298/PAC1602073C) via NIMS Starrydata |
| Hf₀.₅Zr₀.₅O₂ | 15 P–E loops, 2 I–E and 2 local PFM records | [Shi et al., Nature Communications (2023)](https://doi.org/10.1038/s41467-023-37560-3) |
| DMAGeI₃ | 6 P–E, 8 P–V and 1 lateral PFM record | [Ding et al., Nature Communications (2023)](https://doi.org/10.1038/s41467-023-38590-7) |
| PbZr₀.₂Ti₀.₈O₃ film | 11 maps and one switching spectroscopy grid | [Agar et al., Zenodo (2018)](https://doi.org/10.5281/zenodo.1482091) · [Nature Communications (2019)](https://doi.org/10.1038/s41467-019-12750-0) |

The experimental data and their derivatives are supplied under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Retain citations, credit the original authors, link the license and describe changes. Credit [Katsura et al. and the Starrydata project](https://doi.org/10.1080/27660400.2025.2506976) when using digitized traces. The 34 plot digitizations have lower precision than author-supplied data. Source-specific axis conversions were checked against the papers. Read the [curve provenance and extraction notes](scripts/loops/README.md) and [PFM preparation and calibration notes](scripts/pfm/README.md) before reuse.

## Platform acknowledgment and contact

We thank the researchers and repositories listed above for sharing their experimental results. Please cite the original data you use alongside the software.

> Tang Materials Modeling Group. Ferroelectric Atlas (v0.1.1) [software]. Beijing Institute of Technology. https://tmm-group.github.io/Ferroelectric-Atlas/

[Group website](https://tmm-group.github.io/) · [gtang@bit.edu.cn](mailto:gtang@bit.edu.cn)

## Run locally

Serve this directory with a static HTTP server. No compilation or API keys are required.

```sh
python3 -m http.server 8080
```

Open [localhost](http://localhost:8080/). Run the numerical checks with `node --test tests/*.test.cjs`. Set `CHROME_BIN` for the XLSX browser test. For the optional browser regression suite, install Playwright, point `CHROME_BIN` at Chromium, and run `node tests/browser.cjs`.

The site bundles [Inter](vendor/Inter-LICENSE.txt), [Lucide icons](vendor/lucide-LICENSE.txt) and [fflate](vendor/fflate-LICENSE.txt) locally. The GitHub mark identifies the link to GitHub. Data licensing applies to the data only.
