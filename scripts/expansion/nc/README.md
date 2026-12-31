# Nature Communications author data

This release selects 150 records from ten peer-reviewed articles. The selection contains 115,776 numerical pairs. One local PFM record contains two channels. A record represents a reported measurement or paired local spectrum, and does not count as an independent material or publication.

## Rights and attribution

The original authors retain copyright in their contributions. Each selected article carries [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The selected inputs are the authors’ own experimental columns in attachments labelled **Source Data**. The licence check is specific to each article and its linked attachment. Literature comparison tables, computed curves and third-party illustrations are excluded. Keep the article citation, source URL, licence and description of transformations with redistributed records. The authors do not endorse this extraction.

The source manifest in `sources.json` records article titles, first authors, DOI, copyright notice, article XML and workbook URLs, and SHA-256 checksums for both inputs. Each JSON record includes the cited figure, worksheet, cell ranges and any applied scale factors. Source Data are author-supplied numerical series, which may already include processing by the authors. These are distinct from raw instrument files.

| Authors and article | Selected material | Figure | Records |
|---|---|---|---:|
| [Zhang et al., 2026](https://doi.org/10.1038/s41467-026-77914-1) | Sm-modified PMN–PT ceramics | 3a | 8 P–E and 8 normalized I–E |
| [Nouchokgwe et al., 2026](https://doi.org/10.1038/s41467-026-71911-0) | PST with 0, 1, 2 or 4.6% calcium | 1a–d | 20 P–E |
| [Wu et al., 2024](https://doi.org/10.1038/s41467-024-53019-5) | Trilayer NiI₂ | 3a,b | 3 P–E and 3 I–E |
| [Wang et al., 2026](https://doi.org/10.1038/s41467-026-78928-5) | (s-FBDA)PbI₄ thin film | 5c,d | 1 SS-PFM and 1 normalized P–E |
| [Xue et al., 2025](https://doi.org/10.1038/s41467-025-61756-4) | ReSe₂ flakes and vertical devices | 4c,f, S9, 5a | 3 local PFM and 5 P–V |
| [Lin et al., 2024](https://doi.org/10.1038/s41467-024-46894-5) | Modified KNN ceramics | S9a,b and S13a–e | 14 bipolar and 25 low-field P–E |
| [Yu et al., 2023](https://doi.org/10.1038/s41467-023-38847-1) | Ba-substituted HfO₂ and dielectric controls | 3a | 12 P–E |
| [Zhou et al., 2024](https://doi.org/10.1038/s41467-024-47194-8) | HfO₂ and La/Ta-doped films | 3a,b,d | 4 P–E, 4 I–E and 5 PUND |
| [Wang et al., 2025](https://doi.org/10.1038/s41467-025-56443-3) | High-entropy BNT-based ceramics | 1j and 3a | 4 bipolar and 18 unipolar P–E |
| [Du et al., 2022](https://doi.org/10.1038/s41467-022-33917-2) | p-doped SnSe nanosheet | 5e,f | 12 local PFM |

## Reproduction

Use Python 3.10+ and openpyxl 3.1.5 in the directory containing this file. The first command below needs access to the public PubMed Central archive. For a later offline rebuild, omit `--download` and reuse the cache.

```sh
python extract_nc.py --download --cache upstream --out generated
cd generated
sha256sum -c ../SHA256SUMS
```

The script checks pinned XML and workbook digests, DOI, licence, attachment labels, selected cell types, numeric ranges, counts and duplicates. Each point retains its original worksheet order within the stated ranges. The script rounds to ten significant digits and does no digitization, sorting, interpolation, denoising or baseline correction. The checksums apply to the seven generated subsets before they are combined with any existing database.

## Interpretation and exclusions

- Field units are kV/cm. Conversion factors are 10 for kV/mm and 1,000 for MV/cm. Polarization is in µC/cm², with a factor of 100 for C/m². All factors are listed in x,y order in `sourceData.factors`.
- `loops.json` includes 90 bipolar sweeps, of which 25 low-field KNN traces carry `loopType: minor`. The series includes dielectric comparison samples. A measured loop alone cannot establish switchable polarization. The labels R and T denote random and textured ceramics. The T-2BHT label follows the S13 workbook.
- The final PCa2ST trace in Fig. 1c has inconsistent temperature labels of 250 °C and 473 K. It is excluded. Other PST temperatures follow the workbook in °C. The repeated measurements in KNN S10a and repeated 0.8 kV/cm examples in S13 are excluded.
- `current.json` preserves nA for NiI₂, converts A to mA for hafnia and retains I/Imax for Sm-modified PMN–PT. The La/Ta current cell D304 contains a missing-value marker. The affected pair is omitted and the row is recorded. The two field columns of the hafnia sheets serve B and D–F respectively.
- `relative.json` preserves the authors’ normalized P/Pmax for the FPI film, including the original extrema outside ±1. The matching S21 field sweep is excluded. `voltage.json` follows the plotted ReSe₂ voltage in V without assuming a thickness.
- `unipolar.json` contains 18 energy-storage traces. `pund.json` contains five switched-polarization curves reported against field after the authors’ PUND subtraction. Neither group is a standard bipolar P–E sweep.
- `spectra.json` keeps the local phase and amplitude arrays separately. FPI amplitude is a detector output in mV. Other amplitudes are in pm. The bilayer ReSe₂ trace is a negative control. The 10-layer workbook repeats its return branches and each appears once. For SnSe only labels 1–12 present in both worksheets are paired. These labels are workbook identifiers. Each channel keeps its own sweep direction. Do not assume pointwise alignment or a spatial coordinate.
