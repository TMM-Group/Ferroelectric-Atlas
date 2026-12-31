# Analysis methods

All calculations in `core.js` run on the device. The numerical routines receive
the displayed data and have no network access. Check the measurement protocol,
axes, units, scan scale and any conversion from the original instrument file
before interpreting results.

## Electric hysteresis

Use one scan in acquisition order. The calculation expects field in kV/cm and
polarization in µC/cm². It never sorts points by field. The table reader suggests
columns from header labels. It does not infer the film thickness or electrode
area. A voltage trace requires a field conversion, and charge requires an area
conversion, before it can be used as a P–E trace.

- **Peak magnitude** is the greatest absolute polarization observed. Saturation requires independent verification.
- **Remanent polarization** is obtained at zero field. **Coercive field** is obtained at zero polarization. The two intercepts of each pair retain their signs. The plus label denotes the higher intercept and the minus label the lower one, even for a strongly shifted loop. The displayed imprint is the signed horizontal offset (Ec⁺ + Ec⁻)/2.
- Intercepts use piecewise linear interpolation. On a closed bipolar cycle, the algorithm checks each branch between the two field extrema separately. Missing or multiple crossings, including extended zero plateaus, suppress the affected pair. On an open bipolar trace only a pair of measured sign changes can supply intercepts.
- A cycle is treated as closed when both endpoint gaps are at most 2% of the corresponding full axis span. A straight segment joins accepted endpoints. Gaps above 0.1% of the span trigger a warning. Larger gaps than the 2% limit disable all energy calculations. The check tolerates small field noise within each sweep. A reversal above 2% or total backtracking above 15% of the field span invalidates the sweep.
- **Apparent loop loss** is the absolute value of the closed integral ∮ E dP using trapezoids. One (kV/cm) × (µC/cm²) equals 0.001 J/cm³. A negative signed integral prompts a direction and polarity check. Leakage, offsets, dielectric currents and incomplete switching can affect the result.
- **Recoverable density** and **efficiency** are only estimated for consistent unipolar scans starting and returning near zero field. A tolerance of 0.2% of the field span accommodates zero-field noise. The outward sweep gives Win = ∫ E dP. The return sweep gives Wrec = −∫ E dP. Efficiency is 100 × Wrec / Win. Each branch must include a sample at an intermediate field. A nonpositive input, negative recovery, recovery above input or a peak polarization mismatch exceeding 2% of the polarization span suppresses both figures. A bipolar cycle's full loss cannot be substituted for a unipolar charging loss.

These tolerances are implementation choices. A closed loop alone cannot establish
switchable ferroelectric polarization. Use supporting current measurements, PUND
or other controls as appropriate. See [Electrical Energy Storage From First
Principles](https://doi.org/10.3389/femat.2022.869803) for energy conventions.

## Image analysis

Open **Methods** beside **Segmentation** in [PFM Studio](https://tmm-group.github.io/Ferroelectric-Atlas/#pfm) to inspect the settings applied to the current map.

The image routine uses a two-dimensional, 8-bit grayscale channel. Each built-in map is scaled linearly over its own range. Imported color pixels are converted using rounded 0.2126 R + 0.7152 G + 0.0722 B. The threshold operates on gray levels from 0 to 255 regardless of the display palette. The algorithm does not unwrap phase or exclude low-amplitude pixels.
 Crop out
color bars, axes, timestamps, text and scale bars. Use calibrated monochrome
images where possible. Conversion from false color can merge or invert contrast.
Wrapped phase and near-zero amplitude regions require special care.

1. Select a threshold manually or use Otsu's criterion, which maximizes the between-class variance of the intensity histogram. Values strictly above the threshold belong to the bright class.
2. Label bright regions connected horizontally or vertically. Discard regions with fewer than the selected minimum number of pixels. Bright area fraction is the retained bright pixel count divided by all image pixels, expressed as a percentage.
3. For each retained region of area A, compute an equivalent circular diameter 2√(A/π). The reported mean is the arithmetic mean over regions. Regions intersecting the scan edge are included and may be truncated. If none survive, the mean is unavailable.
4. Count horizontal and vertical pixel pairs with different final labels. Each shared side contributes its length once, excluding the outer scan frame. Dividing this length by the total area gives an interface density. This grid estimate is orientation dependent and can overestimate oblique interfaces. The edge overlay marks adjacent bright pixels and its pixel count differs from the length measurement.
5. A supplied scan width in µm divided by the processed image width in pixels sets the pixel pitch. Square pixels are assumed. Without this calibration, lengths use pixels and densities use inverse pixels.

These descriptors characterize **image contrast**. A bright connected region
can include several physical domains. Neither sign of polarization nor a true
domain wall follows from grayscale alone. See [Piezoresponse force microscopy
and nanoferroic phenomena](https://doi.org/10.1038/s41467-019-09650-8) and
[Otsu's threshold criterion](https://doi.org/10.1109/TSMC.1979.4310076).

## Import limits

The text reader recognizes comma, tab, semicolon and whitespace delimiters.
It returns numeric columns and preserves missing cells as unavailable. Use
explicit field and polarization labels for reliable detection, especially when
a file begins with numeric metadata. Check the selected columns and units.

The local XLSX reader uses saved cell values, including cached formula
results. It does not execute formulas or open linked workbooks. Numeric sheets
are returned in workbook order. A sheet must include at least one row with
two numeric cells. For a workbook containing charts and several measurement
types, select the appropriate P–E sheet and columns explicitly.

Limits are 12 MiB for the uploaded workbook, 12 MiB per extracted XML file,
24 MiB of selected XML in total, 1,000 archive entries and 64 sheets. A sheet
may have up to 100,000 rows and 128 columns. The aggregate caps are 350,000
stored cells, 1.2 million padded cells and 20 Mi characters of cell content.
For larger workbooks, export the selected measurements to a simple CSV.

## Reproducing the checks

Run `node --test tests/*.test.cjs` from the repository root. The spreadsheet
test uses a local Chromium browser. Set `CHROME_BIN` to the Chrome or Chromium
executable if it is outside the standard search paths. The browser test is
skipped when no executable is available.
