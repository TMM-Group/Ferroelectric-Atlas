# Laboratory hysteresis data

This subset contains 354 electric-field scans (151,570 points) and 58 voltage scans (23,258 points). Each entry represents one acquired sweep. Repeat measurements on a device, minor loops and scans after irradiation are included. Neither the record count nor the number of conditions measures independent material diversity.

All four data deposits mark the selected files [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Cite the original dataset, its authors and the relevant paper when reusing the data. Preserve attribution, credit the changes described below and provide the license link. Atlas retains the order of measured coordinates and rounds exported values to at most nine significant digits. There is no interpolation, fitting, synthetic closing point or forced centering.

## PZT NCE51 · University of Bath

- Nguyen Vo-Bui, Neamu Khansur, Kyle Webber, Chris Bowen and James Roscow (2026), [freeze-casting rate series](https://doi.org/10.15125/bath-01625), [PE loops.zip](https://researchdata.bath.ac.uk/1625/5/PE%20loops.zip), [paper](https://doi.org/10.1063/5.0319016). Atlas retains 23 of 24 instrument records. Cooling rates and sample labels come from each filename. The reported drive follows the instrument header, including an 11 kV/cm setting for 2Cmin_2.
- Nguyen Vo-Bui, Hamideh Khanbareh, Chris Bowen and James Roscow (2025), [aligned porosity series](https://doi.org/10.15125/bath-01629), [hysteresis data](https://researchdata.bath.ac.uk/1629/7/Hysteresis%20polarisation-field%20data.zip), [paper](https://doi.org/10.1088/1361-6463/ae1d88). Atlas retains 318 of 356 records. Labels such as 20-1 preserve the authors’ group and specimen codes. The archives' finite-element results and simulation code are excluded.

**Field reconstruction.** The Radiant RT66B OOXML exports use the extension .xls. The numeric scale of column C contradicts its “Field (kV/cm)” heading. Over 380 files, the ratio of its positive peak to the programmed Max. Volts ranges from 0.956 to 1.037. Treating C as voltage in volts gives the reconstructed average field

    E [kV/cm] = 10 × C [V] / Thickness [µm].

The same conversion on Max. Volts reproduces Max. Field for every workbook to within 10⁻⁶ relative tolerance. For example, 1.5Cmin_1 has a setting of 2451.996 V across 2043.33 µm, which gives 12 kV/cm. Its positive measured peak is 2436.52 in C. The numerical integral −∫P dE along the recorded path after conversion agrees with the instrument area value with median relative discrepancy 0.077% among retained records. This comparison uses the numerical output as a consistency check only. The area label itself is inconsistent, and neither the area nor the instrument coercive-field summaries are imported. Column D is the instrument's measured polarization in µC/cm². All 341 retained records carry fieldBasis = Reconstructed and the original thickness. This is an inference from multiple internal checks, without independent recalibration.

**Screening.** Reject invalid or non-bipolar status and compare full C/D sequences before rounding. Keep the first occurrence in archive order 1625 then 1629, sorted by member name. Remove 22 exact duplicates. Reject a scan if either peak misses the intended magnitude by more than 10%, if either sweep has more than 2% single or 15% cumulative backtracking relative to field span, if the area is nonpositive or disagrees with its instrument value by over 10%, or if the polarization endpoint difference exceeds 20% of its span. The screen excludes 17 further scans. These are curation thresholds. The analyzer uses its own tighter 2% endpoint threshold for energy, so many measured scans can be inspected but do not qualify for loss estimates. Weak-drive sweeps should not be used as evidence of saturated switching.

## Co-doped BiFeO₃ · Zenodo

Constance Toulouse and Mael Guennou (2025), [data for Giant Strain Tunability in Polycrystalline Ceramic Films via Helium Implantation](https://doi.org/10.5281/zenodo.14809349), [paper](https://doi.org/10.1063/5.0240491), [open manuscript](https://arxiv.org/abs/2409.13505). The electrical series contains six out-of-plane MIM and seven in-plane IDE scans at 5 kHz and room temperature, 401 pairs per scan. Use columns one and three of each fixed-width triplet. Dose labels follow the text files. Both the manuscript and repository give kV/cm and µC/cm² for these columns. The archive's dopant description differs from the manuscript (Mg versus Mn), so Atlas labels the films BFMTO without assigning a dopant stoichiometry. Current columns are withheld because the MIM current scale and the plotted current axis disagree. High doses can suppress switching.

## La:HfO₂ · University of Minho

Nuno Estrócio, Luis Marques and José Silva (2026), [La:HfO₂ thin-film capacitors](https://doi.org/10.34622/DATAREPOSITORIUM/WGPVIC), [paper](https://doi.org/10.1021/acsaelm.6c01341), [sample key](https://datarepositorium.uminho.pt/api/access/datafile/14816). Atlas retains 13 drive-amplitude scans and 45 endurance scans using V+ and P1 from the TFAnalyzer exports. For every accepted 1 kHz scan, voltage extrema and P1 at those extrema agree with both matching Vmax and Pvmax header pairs. The six temperature sweeps report underflow and measurement status 2 and are omitted. The 0AO, 1.2AO, 2.3AO and 3.5AO identifiers follow the supplied sample key. Endurance scan indices are filename labels. The absolute cycle counts need separate confirmation. Atlas preserves device voltage because the voltage drop across each layer is unknown. Instrument leakage compensation remains in the data. No further paper-specific leakage subtraction has been attempted.

## Reproduce

Run with Python 3.10 or later using its standard library in this directory. The [input manifest](inputs.json) pins all 68 files to repository URLs and SHA-256 digests. The [exclusion list](omitted.json) records duplicates and other screening results.

    python extract.py --download --raw raw --out rebuilt
    python check.py rebuilt

Omit --download to use an existing verified input directory. The output files are subsets. Append the arrays to the corresponding website data collections while preserving unique IDs. Do not replace the complete catalog with these subsets.
