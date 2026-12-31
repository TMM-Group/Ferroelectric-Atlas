# Experimental data expansion · v0.3.0

The release adds 1,915 measurement records and 348 separate digitizations to the original 80 measurements. The five ingestion paths below contribute 2,263 unique identifiers. The browser reads the [manifest](../../data/v3/index.bin) as gzipped UTF-8 JSON. The small normalized previews are display aids only. The full arrays reside in the gzipped file named by each record’s `bundle`, keyed by ID. Maps use the PNG named by `file` inside the ZIP named by `pack` under [data/pfm](../../data/pfm).

| Path | Added | Contents |
| --- | ---: | --- |
| [Laboratory sweeps](bath/README.md) | 412 | 354 field and 58 voltage measurements |
| [Source Data](nc/README.md) | 150 | Author measurements from ten Nature Communications articles |
| [Microscopy](maps/README.md) | 772 | 769 image channels and three local spectra |
| [Unipolar storage](energy/README.md) | 50 | Field and temperature series in NBST–LMT |
| [Additional collections](inputs.json) | 879 | 531 measurement records and 348 archived digitizations |

### Additional collections

The [input inventory](inputs.json) pins the DOI, filename, source address, SHA-256 and license of each input used by [more.py](more.py). See the [source index](../../data/v3/sources.json) and [bibliography](../../references.bib) for creators and titles. Retain this information, the [CC BY 4.0 link](https://creativecommons.org/licenses/by/4.0/) and details of all changes with redistributed material. The microscopy route separately identifies its CC0 records. The 32 external-only references in the source index contain bibliographic metadata only. Availability and licensing are distinct. See the original repository terms before using those files.

- [Zhong et al.](https://doi.org/10.17632/pcc2c4d3rm.1) supply 210 P–V traces of 101 points each, spanning ten Sn fractions at 175–275 °C. The workbook omits an explicit polarization unit. [Tapia Presas et al.](https://doi.org/10.5281/zenodo.23021327) contribute four HZO traces with ambiguous response headings. Six [TiO₂ sweeps](https://doi.org/10.5281/zenodo.25823253) use arbitrary units. Preserve their native ordinates. These groups do not enter quantitative P–E analysis.
- [Checa](https://doi.org/10.5281/zenodo.23988739) contributes 288 bias-off switching spectra from two 6 × 6 grids at four laser positions. These are the underlying amplitude and phase sweeps, not reconstructed polarization vectors. One [SnSe heterostructure](https://doi.org/10.5281/zenodo.17599532) and four [TiO₂](https://doi.org/10.5281/zenodo.25823253) measurements complete this subset of 293 spectra.
- Four [x-cut MgO-doped LiNbO₃ PUND loops](https://doi.org/10.5281/zenodo.23868415) use kV/cm and µC/cm². Multiply the source axes by 10 and 100, respectively. Count identical traces once. Five isolated points exceeded 1,000 µC/cm² in magnitude with both neighbors below 1 µC/cm². The analysis omits only those five specified indices. No replacement numbers are inferred. The `excludedRows` field records each original zero-based index and the removed pair in converted units. Reinsert in ascending index order to restore the input series. The original authors set the polarization offset.
- The [Aurivillius deposit](https://doi.org/10.20350/digitalCSIC/18372) supplies 14 field–remanence sweeps. The 25 and 45 °C headers cover identical arrays, so both were excluded. DAT headers omit units. Neither axis is rescaled.
- [NIMS Starrydata](https://github.com/starrydata/starrydata_datasets/releases/tag/data-20261230) digitizations require paired finite axes, at least 30 points, both signs on both axes and both sweep directions. We retain the original sequence and reject exact duplicates. The two studies already processed in [the original pipeline](../loops/README.md) remain there. The other 348 traces retain the supplied polarization coordinate and its unusual source label `T`. The archived ordinates cannot be treated as calibrated polarization without checking the original paper. Cite [Katsura et al.](https://doi.org/10.1080/27660400.2025.2506976) and the referenced paper.

### Reproduction

Use the environment specified for each collection. Start with a clean working copy. Keep all caches and intermediate files outside version control. Run the commands below from this directory. Create a separate staging directory, assign its absolute path to `STAGE`, and place the inputs listed in `inputs.json` under `$STAGE/raw`, using the JSON keys as local names. The DIGITAL.CSIC link leads to the record where the ZIP is available. Also download the Ge [RawData.zip](energy/README.md) into that folder.

```sh
python more.py "$STAGE/raw" "$STAGE/more"
python bath/extract.py --download --raw "$STAGE/bath-files" --out "$STAGE/bath"
python bath/check.py "$STAGE/bath"
python energy/extract.py "$STAGE/raw/RawData.zip" "$STAGE/energy"
python energy/check.py "$STAGE/raw/RawData.zip" "$STAGE/energy"
python nc/extract_nc.py --download --cache "$STAGE/pmc" --out "$STAGE/nc"
mkdir -p "$STAGE/maps"
cp maps/build.py maps/encode.mjs maps/verify.py maps/inputs.json "$STAGE/maps/"
(cd "$STAGE/maps" && python build.py && python verify.py)
python pack.py "$STAGE" ../../data
(cd ../.. && node --test tests/*.test.cjs)
```

The reviewed bibliographic index is maintained separately from numerical extraction. To extend it, add a unique DOI, title, creators, year, source, URL and license note. Verify the rights for the specific input and keep an input digest before adding any numerical data. Link-only sources are never fetched by the application.
