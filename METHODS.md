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
- A cycle is treated as closed when both endpoint gaps are at most 2% of the corresponding full axis span. A straight segment joins accepted endpoints. Gaps above 0.1% of the span trigger a warning. Larger gaps disable energy calculations for ordinary cycles and imports. The check tolerates small field noise within each sweep. A reversal above 2% or total backtracking above 15% of the field span invalidates the sweep.
- **Apparent loop loss** is the absolute value of the closed integral ∮ E dP using trapezoids. One (kV/cm) × (µC/cm²) equals 0.001 J/cm³. A negative signed integral prompts a direction and polarity check. Leakage, offsets, dielectric currents and incomplete switching can affect the result.
- **Recoverable density** and **efficiency** are only estimated for consistent unipolar scans starting and returning near zero field. A tolerance of 0.2% of the field span accommodates zero-field noise. The outward sweep gives Win = ∫ E dP. The return sweep gives Wrec = −∫ E dP. Efficiency is 100 × Wrec / Win. Each branch must include a sample at an intermediate field. A nonpositive input, negative recovery, recovery above input or a peak polarization mismatch exceeding 2% of the polarization span suppresses both figures. A bipolar cycle's full loss cannot be substituted for a unipolar charging loss.

These tolerances are implementation choices. A closed loop alone cannot establish
switchable ferroelectric polarization. Use supporting current measurements, PUND
or other controls as appropriate. See [Electrical Energy Storage From First
Principles](https://doi.org/10.3389/femat.2022.869803) for energy conventions.

### Curated unipolar measurements

The 18 explicitly identified charge–discharge traces from [Wang et al., Fig. 3a](https://doi.org/10.1038/s41467-025-56443-3) and 50 unipolar sweeps from [Ge](https://doi.org/10.17632/hrvd6h32gw.1) use a separate protocol. The measured polarization can remain above its starting value when the field returns to zero. The analyzer splits at the maximum field magnitude, integrates only the acquired branches, and reports the loss as Win − Wrec. It never joins the final sample to the first. This protocol leaves remanence, coercivity and imprint blank. It requires an explicit `curatedUnipolar: true` flag. Ordinary imports retain the closure rule above.

Both endpoints must be within 2% of the field span from zero. The field must stay on one side of zero within the 0.2% noise tolerance. Each branch needs an interior sample more than 2% of the span from both extrema. The 2% individual reversal limit still applies. The cumulative allowance is 25% of the field span per branch to accommodate many small reversals in the densely sampled, low-field series. The lowest drive has approximately 23.4% cumulative backtracking on discharge. All input, recovery and polarization peak checks still apply.

The regression test compares all 18 Wang et al. sweeps with the authors’ Fig. 3b results. It allows 0.002 J/cm³ for recoverable density and 0.02 percentage points for efficiency. The workbook reverses the headings of columns C and D. The plot and the ratio of columns B and D identify C as the percentage efficiency.

The Ge series retains the original centering filter. Two sweeps, `ge-nbst-x06-t180` and `ge-nbst-x08-e108`, fail the polarization peak criterion and their storage results stay blank. The 25 explicitly identified KNN minor loops also omit remanence, coercivity and imprint. A crossing on a limited excursion is insufficient to infer the saturation loop.

## Image analysis

Open **Methods** beside **Segmentation** in [PFM Studio](https://tmm-group.github.io/Ferroelectric-Atlas/#pfm) to review the active settings. Calibrated phase maps open in **Physics-based** mode. Other static maps open in **Classical** mode. The local spectroscopy grid is a separate measurement.

### Prepare a scan

Crop out labels, axes, color bars and scale bars. Use a linear grayscale image or a numeric grid. Each file may contain up to 8,388,608 pixels, with at most 8,192 per side and a file size up to 24 MiB.

- **Numeric grids** accept CSV, TSV, TXT or DAT with a rectangular matrix of at least 2 × 2 finite numbers. Separate values with commas, tabs or spaces. Omit headers, coordinates and units. Physics-based analysis uses single-precision matrix values. The display and grayscale methods scale each matrix linearly to 0–255.
- **Images** accept PNG, JPG, WebP or BMP. The browser converts RGB to 8-bit gray using rounded 0.2126 R + 0.7152 G + 0.0722 B. False colors can merge or invert contrast. For a phase image, enter the angles corresponding to black and white. Built-in images use their recorded per-channel ranges to recover approximate values from 8-bit pixels.
- **Paired measurements** require phase in degrees and optional nonnegative amplitude on the same grid. Check the scan, orientation and pixel registration yourself. The app verifies matching dimensions. For amplitude images, black must represent zero. The built-in lateral scan has signed amplitude, so its phase analysis uses unit weights.

### Physics-based

Use this mode for two approximately opposite phase states. Let φ denote phase and A denote amplitude. Turning amplitude off sets A = 1 everywhere, so low-amplitude pixels cannot be detected.

1. **Reference.** The automatic reference is φ₀ = ½ arg Σ A exp(2iφ), expressed in [−90°, 90°). Axis strength is |Σ A exp(2iφ)| / Σ A. Values below 0.2 trigger a warning. Below 10⁻⁸, set the reference manually. The reference is estimated before filtering.
2. **Projection.** The selected class has R = A cos(φ − φ₀) < 0. Adding 360° to a phase leaves R unchanged. Moving the reference by 180° swaps signs. Assigning absolute polarization direction requires independent calibration.
3. **Confidence.** The score C = min(1, A / mean(A)) × |cos(φ − φ₀)| measures relative amplitude and alignment. It is a heuristic, with a default minimum of 0.10. The app excludes pixels below that limit, zero-amplitude pixels and pixels at quadrature (|cos(φ − φ₀)| < 10⁻¹²). These pixels appear gray in **Mask**. Check **Valid pixels** when comparing area fractions.

### Classical

All methods select gray values strictly above a threshold. A phase wrap can create apparent boundaries in a grayscale map.

| Method | Decision rule |
| --- | --- |
| Otsu | Choose a global threshold that maximizes between-class variance. |
| Manual | Use a fixed gray level from 0 to 255. |
| Adaptive | Use the mean in a square of side 2 × radius + 1 pixels, clipped at the image edges, minus the gray-level offset. |
| Gaussian Mixture | Fit two populations to the histogram by expectation maximization with a shared variance. Select the brighter component where its posterior exceeds 0.5. A uniform image cannot support this fit. |

### AI-powered

**These models were trained on synthetic contrast patterns only. Accuracy on experimental PFM scans has yet to be established.** Compare results with independently annotated scans before quantitative use.

The browser loads the selected weights and runs inference locally on one grayscale channel. It clips and rescales intensities at the 2nd and 98th percentiles, using the full range when these coincide. Uniform images are rejected. Tiled inference uses 24 pixels of context and mirrored scan borders. Pixels at or above the score cutoff (default 0.50) enter the mask.

- **U-Net** scores bright regions. Phase wrapping, contrast inversion, noise or changes in spatial scale can alter the result.
- **Ensemble ResHedNet** averages three networks’ boundary scores. **Spread** gives their population standard deviation at each pixel. Low spread indicates agreement, even if all models make the same error. The wall pixel fraction measures the area of candidate bands. A connected trace can include several boundaries. These outputs cannot establish physical wall length or thickness.

### Measurements and exports

Selected pixels sharing a side form a component. Components smaller than the minimum area (default 16 pixels) are removed. The area fraction divides retained pixels by valid pixels. Excluded pixels can split regions. Enter the horizontal scan width in µm to set the pitch, assuming square pixels. Otherwise, lengths use pixels.

For region masks, the mean diameter averages 2√(area/π) across retained components, including those truncated by the frame. Boundary density counts shared sides between opposite valid classes once, multiplies by pixel pitch and divides by valid area. This grid estimate can overestimate oblique lengths. The outer frame and edges next to excluded pixels contribute nothing. A scan can therefore contain retained regions with zero measured boundary density. With no valid pixels, area fraction and density are unavailable.

Save the **Analysis summary** CSV with the masks. The binary PNG shows selected pixels in white. Save the separate **Validity mask** for physics-based analysis to distinguish exclusions from the other class. Confidence and score PNGs map 0–1 to black–white. Ensemble spread uses 0–0.5. These images quantize values to 8 bits.

### References

See [PFM interpretation](https://doi.org/10.1038/s41467-019-09650-8), [Otsu’s criterion](https://doi.org/10.1109/TSMC.1979.4310076), [U-Net](https://arxiv.org/abs/1505.04597), [Holistically-Nested Edge Detection](https://arxiv.org/abs/1504.06375) and [ensemble wall detection in PFM](https://doi.org/10.1002/advs.202203957). The Atlas uses its own compact models and training data. See [scan preparation](scripts/pfm/README.md) and [model training and evaluation](scripts/models/README.md).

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

To check segmentation, open the [PZT vertical phase map](https://tmm-group.github.io/Ferroelectric-Atlas/#pfm/mixed-phase) with amplitude enabled, automatic reference and a minimum area of 16 pixels. At minimum confidence 0.10, the built-in images yield 26 retained regions and 27.21% negative projection among valid pixels. At 0.00 they yield 37 regions and 26.51%. These are regression checks on the 8-bit maps. Original instrument values can give slightly different results.

The numerical tests also check phase wrapping, invalid-pixel handling, each network against a PyTorch reference and tiled inference against whole-image inference. To retrain the networks, follow the [Python setup and training instructions](scripts/models/README.md) in a separate working copy. Training replaces the saved weights, reference fixture and synthetic evaluation results.
