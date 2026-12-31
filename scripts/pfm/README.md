# Experimental PZT maps and switching spectroscopy

The web assets in `dist/` are a derivative of [J. C. Agar et al., *Revealing Ferroelectric Switching Character Using Deep Recurrent Neural Networks*, Zenodo v0.2 (2018)](https://doi.org/10.5281/zenodo.1482091). The dataset is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Retain attribution, license, and the description of modifications when reusing the assets.

The accompanying [2019 Nature Communications paper](https://doi.org/10.1038/s41467-019-12750-0) and [authors’ analysis repository](https://github.com/jagar2/Revealing-Ferroelectric-Switching-Character-Using-Deep-Recurrent-Neural-Networks/tree/7c4a86f8b6b18a0eda53d2bcbd44ad29ef03aaf9) describe a 400 nm PbZr₀.₂Ti₀.₈O₃ film on NdScO₃ (110). The input `Data.mat` from the authors’ GitHub repository has MD5 `fd5ef3a9c0dea46f2e40ff8e7cb2a90d`, matching the file deposited on Zenodo. The extractor verifies the SHA-256 digest before processing.

## Reproduction

Run the following commands with Node.js 22 or newer in the directory containing `extract.mjs`. The input file is about 91 MB.

```sh
curl --fail --location --output Data.mat 'https://raw.githubusercontent.com/jagar2/Revealing-Ferroelectric-Switching-Character-Using-Deep-Recurrent-Neural-Networks/7c4a86f8b6b18a0eda53d2bcbd44ad29ef03aaf9/Raw_Data/Data.mat'
node extract.mjs Data.mat
```

Deploy only the contents of `dist/`. All paths in `index.json` are relative to the manifest. Each asset has a SHA-256 digest.

## Static maps

The 11 images are measured channels from one material system. The groups correspond to Fig. J2 (mixed-domain scan, 512 × 512), J4 (before switching, 1024 × 1024) and J5 (after switching, 1024 × 1024) in the authors’ notebook. The [plotting routines](https://github.com/jagar2/Revealing-Ferroelectric-Switching-Character-Using-Deep-Recurrent-Neural-Networks/blob/7c4a86f8b6b18a0eda53d2bcbd44ad29ef03aaf9/codes/viz/plot.py) specify a 2000 nm image width with a 500 nm scale bar and use a transpose followed by a vertical flip. The exported images follow this orientation and have no overlays.

Each PNG uses the full range of one matrix. Decoding an 8-bit gray level `g` gives the approximate display value `min + g * (max - min) / 255`, with at most half a grayscale interval of rounding error. Divide the display value by the metadata field `scale` to recover an estimate in native units. Phase is in degrees with original wrapping. Use circular differences to analyze phase and consider the local signal amplitude. Topography is converted from metres to nanometres. The amplitude display uses relative units with one unit equal to 10⁻¹¹ in the original matrix. The lateral amplitude retains the source's signed values. There is no calibration to a piezoelectric coefficient. Use the original MATLAB data for precision work.

## Switching spectroscopy

The 60 × 60 grid contains 3600 local piezoresponse spectra with 96 voltage samples each. One frame shows the values measured at a given step across all local sweeps. The scan covers a nominal 2 µm square in the original grid orientation. The static PFM maps and this grid have no shared pixel registration in this export. Do not transfer point selections between them.

The `Loopdata_mixed` matrix is stored in `beps.f32` as little-endian single-precision values with the time index changing fastest. For zero-based coordinates use `(y * 60 + x) * 96 + t`. The x-axis is `spectra.voltage` from `Voltagedata_mixed`, with a descending sweep from +16 V followed by a return from −16 V. Preserve acquisition order. Three missing values were encoded as NaN at [y, x, t] positions [2, 29, 0], [2, 31, 0] and [2, 31, 1]. Skip these in statistics and break the plotted line at missing points. No smoothing, interpolation or offset correction was applied.

Piezoresponse is in arbitrary units. These voltage-dependent local signals do not give absolute polarization, macroscopic coercive field or independent sample counts.
