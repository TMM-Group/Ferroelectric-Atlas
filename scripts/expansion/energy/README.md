# NBST–LMT ceramic charge and discharge sweeps

Wenwei Ge (2021), [A strategy to achieve high energy storage performance under a relatively low electric field in NBT-based ceramics](https://doi.org/10.17632/hrvd6h32gw.1), Mendeley Data, version 1. The [repository](https://data.mendeley.com/datasets/hrvd6h32gw/1) and its [DataCite metadata](https://api.datacite.org/dois/10.17632/hrvd6h32gw.1) specify [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [associated study](https://www.sciencedirect.com/science/article/abs/pii/S0925838822012427) defines the NBST–xLMT composition.

## Rebuild

Download [RawData.zip](https://data.mendeley.com/public-files/datasets/hrvd6h32gw/files/459eb8f9-0ac3-4217-823f-32cb509544aa/file_downloaded) and use Python 3.11 or later. The extractor verifies SHA-256 `14c923659d4939c99513b07201b93dd5d2aced86b16a24bd15bc8f005a30fbec`.

```sh
python extract.py RawData.zip output
python check.py RawData.zip output
```

## Transformations and scope

The 15 Radiant Vision polarization files supply 50 distinct unipolar traces. Every trace has 2,001 ordered points at 0.05 ms intervals. The field series has 42 sweeps with x of 0, 0.02, 0.04, 0.06 and 0.08. The temperature series adds eight sweeps for x = 0.06 from 30 to 200 °C. The file names identify the temperatures. Figure 13a in ProcessedData.zip confirms them. The other archive contains plots and no independent numerical traces. No images or unrelated channels are included.

Ferroelectric Atlas converts each voltage to kV/cm with `E = 10 V / thickness_µm` using the specimen thickness in the instrument header (140, 180 or 200 µm). Measured peak fields span 98.62–246.52 kV/cm. Directory names include nominal fields and refer to selected traces only. The output records each original path, trace number and specimen identifier. The independent checker verifies all 100,050 field and polarization pairs against raw rows, plus complete coverage and uniqueness.

The instrument's centering filter places the polarization zero at a relative reference. Polarization in µC/cm² keeps that original offset. The conversion preserves endpoint gaps, small negative voltage excursions, acquisition order and all measured values. Use the measured branches only. Remanent polarization and coercive field are unavailable. For `ge-nbst-x06-t180` and `ge-nbst-x08-e108` the polarization at peak field differs from maximum polarization by over 2% of its range. Keep these measurements viewable with storage metrics suppressed by the analyzer.
