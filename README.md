# <img src="docs/wordmark.svg" width="324" alt="Ferroelectric Atlas" align="absmiddle" />

[![Ferroelectric Atlas feature map showing database search and local import, P–E Loop Analyzer, PFM Studio, export formats and original sources](docs/overview.svg)](https://tmm-group.github.io/Ferroelectric-Atlas/)

[**Overview**](https://tmm-group.github.io/Ferroelectric-Atlas/#overview) · [P–E Loop Analyzer](https://tmm-group.github.io/Ferroelectric-Atlas/#loops) · [PFM Studio](https://tmm-group.github.io/Ferroelectric-Atlas/#pfm) · [Experimental Database](https://tmm-group.github.io/Ferroelectric-Atlas/#database) · [Sources & Credits](https://tmm-group.github.io/Ferroelectric-Atlas/#sources)

**[TMM Group](https://tmm-group.github.io/) · v0.4.0**

Ferroelectric Atlas connects published electrical measurements with tools for analyzing polarization hysteresis, imaging contrast and local switching. Try the curated data or analyze a measurement from your lab. Your files are processed in the active browser tab and cleared when you reload.

## Read your first loop and image

Start with [Overview](https://tmm-group.github.io/Ferroelectric-Atlas/#overview) or [中文总览](https://tmm-group.github.io/Ferroelectric-Atlas/#overview/zh). Select any measurement type to see its records. **How records are counted** explains which scans, channels and spectra contribute to the total and why the digitized archive is separate.

- **P–E loop** — Switch between remanence, coercive field and energy loss. The dots and shading follow a published PZT ceramic measurement. Open the analyzer to inspect the original trace.
- **PFM images** — Compare two locations on a different PZT film. Click the image or use the arrow keys to move point B. Switch channels to see the phase, amplitude and surface height at the same locations. The phase gap uses the shorter arc around the 360° scale.

Both examples use the same analysis routines as the individual tools. The candidate wall overlay uses phase and amplitude with a confidence threshold of 0.10 and a minimum area of 16 pixels. The colored marks are enlarged for visibility and do not indicate wall thickness.

## Search the collections

Open a long selector to search its options. Try **PZT HH 0032** in [PFM Studio](https://tmm-group.github.io/Ferroelectric-Atlas/#pfm) to find the matching phase and amplitude channels. Search by material, conditions or author in the P–E analyzer. Arrow keys move through matches, Enter confirms and Escape keeps the original selection.

[Sources & Credits](https://tmm-group.github.io/Ferroelectric-Atlas/#sources) groups all studies by data provider. Search for a contributor, material or DOI, then follow the record count to the corresponding measurements. External references and unverified digitizations are listed separately.

## Data coverage

Browse **1,995 measurement records**, compare **571 P–E sweeps** and inspect **780 microscopy channels**. The [study index](https://tmm-group.github.io/Ferroelectric-Atlas/#database/studies) connects sources to their measurements. A separate [digitized archive](https://tmm-group.github.io/Ferroelectric-Atlas/#database/archive) holds 348 curves whose polarization units need verification.

## Three ways to start

**Compare P–E loops.** Open the [22 °C doped PZT trace](https://tmm-group.github.io/Ferroelectric-Atlas/#loops/sd-23473-103721), choose **Compare** and add a higher temperature from the same series. Read interpolated remanence, coercive fields, imprint, peak magnitude and apparent energy loss. Compare up to four measurements, inspect individual points and export CSV, SVG or high-resolution PNG.

**Measure image contrast.** Open the [PZT phase map](https://tmm-group.github.io/Ferroelectric-Atlas/#pfm/mixed-phase), compare the three segmentation modes and inspect the edges, mask and confidence or score map. Choose **Methods** beside **Segmentation** to see the current settings, processing steps and limitations. Download the binary mask, individual region measurements and summary. In [Local spectroscopy](https://tmm-group.github.io/Ferroelectric-Atlas/#pfm/beps), select a pixel and move the bias slider to explore 96 steps on a 60 × 60 grid.

**Inspect experimental records.** Search by composition, technique, author or DOI. Each record carries measurement conditions, source links, licensing and processing notes. Open a trace or map in its analysis tool. Download the filtered catalog as CSV, the structured records as JSON, or a ZIP with the selected data assets.

## PFM Studio

Compare the same PZT scan with [Physics-based](https://tmm-group.github.io/Ferroelectric-Atlas/#pfm/mixed-phase), [Otsu](https://tmm-group.github.io/Ferroelectric-Atlas/#pfm/mixed-phase/otsu), [Adaptive](https://tmm-group.github.io/Ferroelectric-Atlas/#pfm/mixed-phase/adaptive), [Gaussian Mixture](https://tmm-group.github.io/Ferroelectric-Atlas/#pfm/mixed-phase/gmm), [U-Net](https://tmm-group.github.io/Ferroelectric-Atlas/#pfm/mixed-phase/unet) or [Ensemble ResHedNet](https://tmm-group.github.io/Ferroelectric-Atlas/#pfm/mixed-phase/reshed). Links open the method with its default parameters.

| Mode | Use it for | What to check |
| --- | --- | --- |
| **Physics-based** | Calibrated phase maps with two approximately opposite states. This is the default for phase records. The app automatically pairs nonnegative amplitude when available. | Check the reference and the valid pixel fraction. Lowering the confidence limit can recover faint signals and include more noise. The selected class has a negative projected response. |
| **Classical** | A quick contrast measurement on images, using Otsu, an adaptive local threshold, a Gaussian mixture or a manual cutoff. | Check the mask and gray range. These algorithms treat phase as a linear intensity. |
| **AI-powered** | U-Net for bright regions or Ensemble ResHedNet for candidate boundaries. Both run locally in a browser worker. | Inspect scores and ensemble spread. These compact networks were trained on synthetic patterns only. Accuracy on experimental scans has not been established. |

The [training scripts and evaluation](scripts/models/README.md) describe the two tasks, model architectures and test sets. Model weights load on demand from this site. No image leaves the browser. Save the analysis CSV alongside the binary mask and, in physics mode, the validity mask to distinguish weak signals from the opposite class.

## Bring your own measurements

| Input | How to prepare it |
| --- | --- |
| P–E or P–V data | Import CSV, TSV, DAT, TXT, XLSX or paste a numeric table. Retain acquisition order. Select the sheet, columns, units and rows for one cycle. Voltage requires film thickness and charge requires electrode area. |
| PFM images | Import PNG, JPG, WebP or BMP. Use unannotated grayscale images with square pixels. Enter the horizontal scan width in μm to convert pixel lengths to physical units. |
| Phase and amplitude | In **Import image**, choose **Phase + optional amplitude**. Provide a rectangular CSV, TSV, DAT or TXT matrix in degrees without headers, or calibrate the black and white endpoints of a linear grayscale phase image. Add an aligned nonnegative amplitude matrix or a grayscale amplitude image with black at zero. |

The [analysis methods](METHODS.md) document interpolation, closure tolerances, unit conversion, segmentation, limitations and file size limits. Recoverable energy and efficiency require a consistent unipolar cycle. Invalid or ambiguous quantities remain blank. Segmentation identifies contrast regions and does not establish polarization direction or prove ferroelectricity. Static maps and the local spectroscopy grid were acquired separately.

## Data and attribution

Browse the [experimental database](https://tmm-group.github.io/Ferroelectric-Atlas/#database), [digitized archive](https://tmm-group.github.io/Ferroelectric-Atlas/#database/archive) and [study index](https://tmm-group.github.io/Ferroelectric-Atlas/#database/studies). The index lists **121 unique source DOIs**. Of those, 34 supply measurements, 55 supply archived digitizations and 32 link to external studies or repositories. Follow the source links for original files. The collection is selective and versioned.

### Experimental database

The **1,995 records** represent traces, individual map channels and one spectroscopy grid. A specimen can appear many times across frequencies, temperatures, voltage cycles, scan directions and channels. Counts refer to records, not independent specimens.

| Measurement | Records | Example or scope |
| --- | ---: | --- |
| P–E sweeps | 571 | 340,946 ordered points. Includes 68 unipolar sweeps. [Energy storage](https://tmm-group.github.io/Ferroelectric-Atlas/#loops/nc-relaxor-uni-95) · [MgO:LiNbO₃](https://tmm-group.github.io/Ferroelectric-Atlas/#loops/mgo-ln-a1) |
| PFM and AFM channels | 780 | 253 phase, 247 amplitude, 22 topography and 258 normalized contrast channels. [BaTiO₃ nanoisland](https://tmm-group.github.io/Ferroelectric-Atlas/#pfm/bto-island-3-v-phase) |
| Local PFM spectra | 315 | Includes [PZT and BiFeO₃ switching spectra](https://tmm-group.github.io/Ferroelectric-Atlas/#database/vec-pzt111-00-before) with four laser positions per location |
| P–V sweeps | 291 | Includes 210 [Pb(Zr,Sn)O₃ scans](https://tmm-group.github.io/Ferroelectric-Atlas/#database/psn-000-175) over 10 compositions and 21 temperatures |
| I–E traces | 17 | Absolute and normalized responses retain distinct units |
| Remanent field sweeps | 14 | Aurivillius films in the authors’ original units |
| Additional PUND traces | 5 | [La,Ta:HfO₂](https://tmm-group.github.io/Ferroelectric-Atlas/#database/nc-lt-pund-3) |
| Normalized P–E | 1 | Relative polarization, excluded from absolute parameter extraction |
| Spectroscopy grid | 1 | [3,600 PZT locations](https://tmm-group.github.io/Ferroelectric-Atlas/#pfm/beps) with 96 steps each |

The **348 additional digitized traces** in the archive retain their Starrydata coordinates. Their polarization scale needs confirmation against the original figures. They are searchable and downloadable separately and excluded from automatic P–E parameter extraction. The 34 digitizations already verified for the original collection remain in the analyzer.

### Reuse and credits

Retain each record’s source, creators, license and processing notes. The hosted data include [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) and [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) records. Cite the authors and identify changes. The terms apply to the selected data. Check the individual terms of linked articles, figures and external files before reuse.

- [Sources & Credits](https://tmm-group.github.io/Ferroelectric-Atlas/#sources) · [BibTeX](references.bib) · [Source index](data/v3/sources.json).
- [Expansion methods and file checksums](scripts/expansion/README.md) · [Laboratory sweeps](scripts/expansion/bath/README.md) · [Unipolar measurements](scripts/expansion/energy/README.md) · [Nature Communications Source Data](scripts/expansion/nc/README.md) · [PFM collections](scripts/expansion/maps/README.md).
- The overview diagram shows the rescaled 22 °C doped PZT trace by [Bochenek and Niemiec](https://doi.org/10.1007/s00339-018-2203-3) via [Katsura et al., NIMS Starrydata](https://doi.org/10.1080/27660400.2025.2506976) and a colorized PZT vertical phase channel with estimated boundaries from [Agar et al.](https://doi.org/10.5281/zenodo.1482091). Both examples are adapted under CC BY 4.0. The two experiments used different specimens.

### Original collections

| Material | Included measurements | Credit and original data |
| --- | --- | --- |
| Doped PZT ceramic | 24 P–E loops | [Bochenek & Niemiec, Applied Physics A (2018)](https://doi.org/10.1007/s00339-018-2203-3) via [NIMS Starrydata](https://starrydata.github.io/starrydata_datasets/) |
| BNT–KNN | 10 P–E loops | [Chandrasekhar & Kumar, Processing and Application of Ceramics (2016)](https://doi.org/10.2298/PAC1602073C) via NIMS Starrydata |
| Hf₀.₅Zr₀.₅O₂ | 15 P–E loops, 2 I–E and 2 local PFM records | [Shi et al., Nature Communications (2023)](https://doi.org/10.1038/s41467-023-37560-3) |
| DMAGeI₃ | 6 P–E, 8 P–V and 1 lateral PFM record | [Ding et al., Nature Communications (2023)](https://doi.org/10.1038/s41467-023-38590-7) |
| PbZr₀.₂Ti₀.₈O₃ film | 11 maps and one switching spectroscopy grid | [Agar et al., Zenodo (2018)](https://doi.org/10.5281/zenodo.1482091) · [Nature Communications (2019)](https://doi.org/10.1038/s41467-019-12750-0) |

The five original collections above are supplied under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Retain citations, credit the original authors, link the license and describe changes. Credit [Katsura et al. and the Starrydata project](https://doi.org/10.1080/27660400.2025.2506976) when using digitized traces. The 34 plot digitizations have lower precision than author-supplied data. Source-specific axis conversions were checked against the papers. Read the [curve provenance and extraction notes](scripts/loops/README.md) and [PFM preparation and calibration notes](scripts/pfm/README.md) before reuse.

## Platform acknowledgment and contact

We thank the researchers and repositories listed above for sharing their experimental results. Please cite the original data you use alongside the software.

> Tang Materials Modeling Group. Ferroelectric Atlas (v0.4.0) [software]. Beijing Institute of Technology. https://tmm-group.github.io/Ferroelectric-Atlas/

[Group website](https://tmm-group.github.io/) · [gtang@bit.edu.cn](mailto:gtang@bit.edu.cn)

## Run locally

Serve this directory with a static HTTP server. No compilation or API keys are required.

```sh
python3 -m http.server 8080
```

Open [localhost](http://localhost:8080/). Run the numerical checks with `node --test tests/*.test.cjs`. Set `CHROME_BIN` for the XLSX browser test. For the optional browser regression suite, install Playwright, point `CHROME_BIN` at Chromium, and run `node tests/browser.cjs`.

The site bundles [Inter](vendor/Inter-LICENSE.txt), [Lucide icons](vendor/lucide-LICENSE.txt) and [fflate](vendor/fflate-LICENSE.txt) locally. The GitHub mark identifies the link to GitHub. Data licensing applies to the data only.
