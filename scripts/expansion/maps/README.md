# Ferroelectric Atlas experimental PFM archive

Eight public deposits contribute 769 distinct image channels across 378 groups and three local switching spectra. A group refers to a scan, orientation or frame. Channels and repeated frames do not represent independent samples. This count excludes the separately processed vector switching-spectroscopy grids.

| Deposit and creators | Included data | Processing and limits |
|---|---|---|
| [Olaniyan, Israel Ibukun (2024), BaTiO₃ nanoislands](https://doi.org/10.5281/zenodo.14007127) | 57 channels and one local spectrum | XYZ coordinates in metres. The horizontal span is pixel pitch × number of columns. Increasing x points right and increasing y points up. Figure S11 preserves the two bias columns and source order. Figure 7a(i) duplicates 3f. Figure 4 at 0° has non-square sampling. The lateral pair at 90° in Figure 4 has unclear phase units. Those entries are omitted. |
| [Uršič, Hana and Suban, Nejc (2025), ceramic powders](https://doi.org/10.5281/zenodo.17377466) | 6 channels and two local spectra | Assigned Image0019 to PMN–35PT and Image0014 to PZT by matching the second phase retrace to the authors’ labeled 4 × 4 µm phase TIFFs. Absolute pixel correlations were approximately 0.85 and 0.91 respectively. Material labels are inferred from those matches. Spectra use BiasOn with AmpOff and PhaseOff in acquisition order. |
| [Rieck, Jan, David Cipollini, Mart Salverda, Cynthia P. Quinteros, Lambert R. B. Schomaker and Beatriz Noheda (2022), BiFeO₃ ferroelastic walls](https://doi.org/10.34894/OYIGPC) | 20 channels | Four scan files with separate vertical and lateral retraces. Height is recorded once per scan. |
| [Checa, Martí (2026), vector switching-spectroscopy maps](https://doi.org/10.5281/zenodo.23988739) | 24 channels | Eight PZT [111] and BiFeO₃ [001] map 2 IBW scans. No registration to the separately processed local spectra is assumed. |
| [Ziatdinov, Maxim, Dohyung Kim, Sabine Neumayer, Rama K. Vasudevan, Liam Collins, Stephen Jesse, Mahshid Ahmadi and Sergei V. Kalinin (2020), BE-PFM of BiFeO₃](https://doi.org/10.5281/zenodo.3667000) | 2 channels | HDF5 SHO Guess estimates in Position_Indices order. Phase is converted from radians to degrees. Treat this as an initial estimate. The 100 nm value describes film thickness. |
| [Ligonde, Gardy Kevin, Kerisha Williams, Iaroslav Gaponenko and Nazanin Bassiri-Gharb (2022), Mask or Enhance](https://doi.org/10.5281/zenodo.7468009) | 2 channels | Surface phase and amplitude datasets from HDF5 in stored order. The PMN–PT assignment follows the [associated secondary dataset](https://doi.org/10.5281/zenodo.15190473). |
| [Ræder, Trygve (2021), BaTiO₃ in-plane switching](https://doi.org/10.5281/zenodo.5529742) | 258 channels | Two normalized fit parameters in stored order for each of 129 frames. Both use `channel=contrast`. Neither parameter supplies a calibrated angle or absolute amplitude. Bias and capacitance come from the corresponding CV.CV sequence. |
| [Proksch, Roger (2026), time-resolved PZT switching](https://doi.org/10.5281/zenodo.23320090) | 400 channels | Paired phase and amplitude in source frame order. CC (81) and DD (80) retain the original 256 × 256 grid. For HH (39), average A·exp(iφ) over each 2 × 2 block of the 512 × 512 grid and save its magnitude and phase, wrapped to [−90°, 270°). This can attenuate oppositely phased domains within the same block. Frame numbers specify index only. |

All seven Zenodo datasets are adapted under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The Rieck et al. deposit on DataverseNL is dedicated under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The source license, credit, DOI, original download address and input SHA-256 accompany every record. Retain the attribution and processing information when redistributing these derivatives. The scientific data have separate terms from the Atlas software.

## Reading the files

- The output contains 249 phase, 243 amplitude, 19 topography and 258 normalized contrast channels. Each full map is an 8-bit grayscale PNG. Recover approximate values as `min + gray × (max − min) / 255`. The quantization error is at most half a step relative to the processed grid. Use the original source for full numerical precision.
- For IBW retraces, the first axis is transposed into image columns and the slow axis increases upward. Width comes from FastScanSize. Height channels are converted from metres to nanometres without leveling. Native amplitude is relative unless the metadata provide a physical unit.
- Use only matched phase and nonnegative amplitude in the same group for amplitude weighting. There are 240 such pairs. Three signed amplitude channels retain their negative values. The `signal` key on a normalized contrast map identifies the original parameter only.
- 507 channels carry a calibrated width. Where `widthNm` is null, report dimensions in pixels unless an independent calibration is supplied. Stored HDF5 and normalized fit grids have no assumed physical scale.
- `pack` names the ZIP and `file` the PNG within it. The same filename in `thumbs.zip` is a quantized preview up to 58 pixels on a side. Use only full maps as analysis inputs. Local spectra preserve separate arrays of [bias, response] pairs.

## Rebuilding and verifying

Run from this directory using Python 3.12 and Node.js 24. The build reads 146 pinned files, downloading missing ones into `work/`. Allow approximately 1 GB of free disk space. Keep the generated data and the input cache outside version control when using this directory as a build tool.

```sh
python -m venv .venv
. .venv/bin/activate
python -m pip install numpy==2.3.5 h5py==3.16.0 igor2==0.5.17
python build.py
python verify.py
```

The SHA-256 of every input must match `inputs.json` before extraction. The Ræder numerical arrays are read at verified offsets in those exact files. No external pickles or notebooks are executed. A rebuild can stop if a repository modifies a file or limits downloads. In that case, cache the original matching files under their keys in `work/`. Preserve the checksum checks.

The build writes `dist/index.json` and `dist/spectra.json` as two arrays for the Atlas maps and spectra collections, plus 28 map packs and one preview archive. Verification checks IDs, source hashes, license fields, dimensions, group alignment, PNG data, ZIP integrity and per-map SHA-256. Different zlib versions can produce different compressed bytes, so publish the index and ZIPs from the same run.
