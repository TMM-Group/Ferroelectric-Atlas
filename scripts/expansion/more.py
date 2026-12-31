"""Build the CC BY numeric extensions. See README for source names and checksums."""

import csv, gzip, hashlib, html, io, json, math, re, sys, zipfile
from pathlib import Path
from collections import Counter
import openpyxl

root = Path(sys.argv[1] if len(sys.argv) > 1 else "raw")
output = Path(sys.argv[2] if len(sys.argv) > 2 else "more")
output.mkdir(exist_ok=True)
inputs = json.loads(Path(__file__).with_name("inputs.json").read_text())
checks = {}
records = []


def read(fn):
    raw = (root / fn).read_bytes()
    checks[fn] = hashlib.sha256(raw).hexdigest()
    if checks[fn] != inputs[fn]["sha256"]:
        raise ValueError("Input checksum mismatch for " + fn)
    return raw


def put(k, id, material, code, authors, year, title, condition, fig, desc, points=None, **other):
    doi = "10.5281/zenodo." + code if code.isdigit() else code
    provider = {"10.5281": "Zenodo", "10.17632": "Mendeley Data", "10.20350": "DIGITAL.CSIC"}.get(
        doi.split("/")[0], "Starrydata"
    )
    method = {"loops": "P–E", "spec": "SS-PFM", "pv": "P–V", "archive": "Digitized", "pr": "E–Pᵣ"}[k]
    d = dict(
        id=id,
        kind=k,
        material=material,
        formula=material,
        source=authors + " · " + provider,
        doi=doi,
        url="https://doi.org/" + doi,
        originalUrl="https://doi.org/" + doi,
        year=year,
        citation=f"{authors} ({year}), {provider}. {doi}",
        title=title,
        conditions=condition,
        figure=fig,
        description=desc,
        method=method,
        provenance="Author data",
        license="CC BY 4.0",
        licenseUrl="https://creativecommons.org/licenses/by/4.0/",
    )
    if points is not None:
        d["points"] = points
    if k == "spec":
        d["units"] = {"bias": "V", "amplitude": "a.u.", "phase": "°"}
    d.update(other)
    for field in ("points", "amplitude", "phase"):
        if field in d:
            arr = d[field]
            assert len(arr) > 1 and all(len(p) == 2 and all(math.isfinite(i) for i in p) for p in arr), id
    records.append(d)


# Composition / temperature series. No area, film thickness or P multiplier inferred.
w = openpyxl.load_workbook(
    io.BytesIO(
        zipfile.ZipFile(io.BytesIO(read("PSN.zip"))).read("0. P-V loops dataset/PSN_origin_data.xlsx")
    ),
    read_only=True,
    data_only=True,
)
assert len(w.sheetnames) == 10
for sh in w:
    rows = list(sh.values)
    for j in range(21):
        temp = 175 + 5 * j
        assert str(temp) in rows[0][j * 2]
        points = [row[2 * j : 2 * j + 2] for row in rows[1:]]
        assert len(points) == 101
        put(
            "pv",
            f"psn-{round(float(sh.title) * 1000):03}-{temp}",
            "Pb(Zr₁₋ₓSnₓ)O₃",
            "10.17632/pcc2c4d3rm.1",
            "Zhong et al.",
            2026,
            f"x = {sh.title} · {temp} °C",
            f"{temp} °C · Sn fraction {sh.title}",
            f"PSN_origin_data.xlsx · sheet {sh.title} · pair {j + 1}",
            "Measured polarization–voltage series across the phase diagram. The source table omits the polarization unit. Original numbers retained without rescaling or division by film thickness.",
            points,
            yUnit="source units",
            quality="Native scale",
            formula=f"Pb(Zr{1 - float(sh.title):g}Sn{float(sh.title):g})O3" if float(sh.title) else "PbZrO3",
        )
# Interleaved electrical HZO states, literal axis ambiguity retained.
hzo = list(csv.reader(io.StringIO(read("P-V_loops.csv").decode("utf-8-sig")), delimiter=";"))
for i, col in enumerate((0, 3, 7, 11)):
    label = ["Pristine", "Fatigued", "Pristine", "Woken up"][i]
    area = ["100", "200,000"][i // 2]
    p = [(float(r[col]), float(r[col + 1])) for r in hzo[3:] if r and r[col]]
    assert len(p) == 401
    put(
        "pv",
        "hzo-tp-" + str(i),
        "HZO devices",
        "23021327",
        "Tapia Presas et al.",
        2026,
        label + " · " + area + " μm²",
        "Device area " + area + " μm² · " + label,
        "P-V_loops.csv · pair " + str(i + 1),
        "Original voltage and response. The source heading “um/cm2” is ambiguous. No absolute polarization or field calibration assumed.",
        p,
        yUnit="source units",
        quality="Native scale",
    )
# Vector SS-PFM. One record is one location at one laser position, not a new sample.
for mat, slug, stamp in [("PZT [111]", "PZT111", "06"), ("BiFeO₃ [001]", "BFO001", "07")]:
    fn = f"{slug}_map2_2025-11-{stamp}.zip"
    z = zipfile.ZipFile(io.BytesIO(read("23988739_" + fn)))
    for i in range(6):
        for j in range(6):
            for laser in ["Before", "Left", "Past", "Right"]:
                name = f"map2/({i},{j})/OFF_Loops_Map_({i},{j})_{laser}.txt"
                q = [list(map(float, x.split())) for x in z.read(name).splitlines() if x.strip()]
                assert len(q) == 42
                put(
                    "spec",
                    f"vec-{slug.lower()}-{i}{j}-{laser.lower()}",
                    mat,
                    "23988739",
                    "Checa",
                    2026,
                    f"Grid ({i}, {j}) · {laser}",
                    f"6 × 6 grid · laser {laser} · bias off",
                    name,
                    "Bias-off vector switching spectroscopy. Raw lock-in amplitude and phase in acquisition order. Four laser positions probe each site. No vector reconstruction or phase unwrapping.",
                    amplitude=[[x, a] for x, a, p in q],
                    phase=[[x, p] for x, a, p in q],
                    gridIndex=[i, j],
                    laser=laser,
                    acquisitionFile=fn,
                    seriesId=f"vector-{slug.lower()}-{i}{j}",
                )
# Lateral phase and amplitude stored as two opposite bias sweeps.
w = openpyxl.load_workbook(io.BytesIO(read("17599532_fig2-Excel.xlsx")), read_only=True, data_only=True)
r = list(w["fig2A"].values)
assert r[0][:8] == ("V", "phase1", "V", "phase2", "V", "amp1", "V", "amp2")
q = [row[a : a + 2] for a in [0, 2] for row in r[1:]]
v = [row[a : a + 2] for a in [4, 6] for row in r[1:]]
assert [p[0] for p in q] == [p[0] for p in v]
put(
    "spec",
    "snse-nbse2-300k",
    "(SnSe)₁.₁₆(NbSe₂)",
    "17599532",
    "Zhang",
    2025,
    "Lateral PFM · 300 K",
    "300 K · lateral",
    "fig2-Excel.xlsx · fig2A",
    "Original phase and amplitude sweeps appended in source order, branch 1 then branch 2. Amplitude is in instrument units.",
    phase=q,
    amplitude=v,
    method="Lateral PFM",
)


# Source file version 3 includes the corrected 10^4 cycle record.
def ti(name):
    return [
        [float(x), float(y)]
        for x, y in list(csv.reader(io.StringIO(read("25823253_fig" + name + ".csv").decode("utf-8-sig"))))[
            1:
        ]
        if x and y
    ]


for j, (a, b, cond) in enumerate(
    [
        ("3E_1nm", "3G_1nm", "1 nm"),
        ("3E_1p6nm", "3G_1p6nm", "1.6 nm"),
        ("S8B", "S8C", "5 nm"),
        ("S8D", "S8E", "1 nm · after two days"),
    ]
):
    put(
        "spec",
        "tio2-local-" + str(j),
        "TiO₂",
        "25823253",
        "Das",
        2026,
        "PFM · " + cond,
        cond,
        "fig" + a + ".csv, fig" + b + ".csv",
        "V3 phase and amplitude series. Each channel retains its own voltage samples. No interpolation.",
        amplitude=ti(b),
        phase=ti(a),
        quality="Local contrast",
    )
for j, (a, cond) in enumerate(
    [
        ("3F_5nm", "5 nm"),
        ("3F_10nm", "10 nm"),
        ("3H_1.6nm", "1.6 nm"),
        ("3H_S9C_1nm_pristine", "1 nm · pristine"),
        ("S9C_1e4cycles", "1 nm · 10⁴ cycles"),
        ("S9C_1e6cycles", "1 nm · 10⁶ cycles"),
    ]
):
    put(
        "pv",
        "tio2-pv-" + str(j),
        "TiO₂",
        "25823253",
        "Das",
        2026,
        "In-plane · " + cond,
        cond,
        "fig" + a + ".csv",
        "Original in-plane response in arbitrary units. Version 3 incorporates the corrected cycling trace. The pristine file shared by Figs. 3H and S9C appears once.",
        ti(a),
        yUnit="a.u.",
        quality="Native scale",
    )
z = zipfile.ZipFile(io.BytesIO(read("23868415_HysteresisPaper_RawData_Zenodo.zip")))
seen = set()
for name in sorted(z.namelist()):
    if not name.endswith("loop_processed.csv"):
        continue
    rows = z.read(name).decode().splitlines()
    assert "E_kV_per_mm,P_C_per_m2" in rows[1]
    p = tuple(
        (round(float(x) * 10, 10), round(float(y) * 100, 10)) for x, y in csv.reader(rows[2:]) if x and y
    )
    if p in seen:
        continue
    seen.add(p)
    tag, cond = next(
        (t, c)
        for key, t, c in [
            ("Fig05", "a3", "Finger · A3 · 0.3 × 10⁻⁹ m²"),
            ("A1_", "a1", "Finger · A1 · 1.8 × 10⁻⁹ m²"),
            ("A2_", "a2", "Finger · A2 · 0.6 × 10⁻⁹ m²"),
            ("planar", "planar", "Planar electrodes"),
        ]
        if key in name
    )
    # Isolated samples verified against the archived author tables. Preserve the
    # rejected row, including the field, so the original sequence is recoverable.
    drop = {"a1": [3464], "a2": [1017, 3381], "a3": [3416], "planar": [3309]}[tag]
    for i in drop:
        assert abs(p[i][1]) > 1000 and abs(p[i - 1][1]) < 1 and abs(p[i + 1][1]) < 1
    excluded = [dict(index=i, fieldKVcm=p[i][0], polarizationMicroCcm2=p[i][1]) for i in drop]
    trimmed = [v for i, v in enumerate(p) if i not in drop]
    put(
        "loops",
        "mgo-ln-" + tag,
        "MgO:LiNbO₃",
        "23868415",
        "Rüsing",
        2026,
        cond,
        "600 nm · 5 mol% MgO · x-cut",
        name.split("/", 1)[1],
        "Processed PUND loop from Staal et al. Converted kV/mm to kV/cm (×10) and C/m² to μC/cm² (×100). Repeated A3 measurements plotted in Figs. 5, 7 and 8 counted once. The source uses an assigned initial polarization. No artificial closure. Isolated spikes excluded from analysis at zero-based indices "
        + ", ".join(map(str, drop))
        + ". Original excluded rows retained in JSON.",
        trimmed,
        method="P–E · PUND",
        excludedRows=excluded,
        quality="Isolated spikes excluded",
        provenance="Processed data",
    )
assert len(seen) == 4
# Separate remanent loops: DAT headers have no explicit units.
z = zipfile.ZipFile(io.BytesIO(read("spain.zip")))
for name in ["Fig7.dat", "Fig8_left.dat"]:
    rows = list(
        csv.reader(
            io.StringIO(z.read("AEM_AurivFilmsECE_dataset/" + name).decode("latin1").replace(",", ".")),
            delimiter="\t",
        )
    )
    for j in range(0, len(rows[1]), 2):
        # 25 and 45 deg C contain identical coordinates under different labels.
        if name == "Fig8_left.dat" and j in [0, 4]:
            continue
        cond = rows[1][j + 1].strip().replace("º", "°").replace("nm. n_av", "nm · n_av")
        p = [(float(r[j]), float(r[j + 1])) for r in rows[2:] if len(r) > j + 1 and r[j] and r[j + 1]]
        put(
            "pr",
            f"auriv-{name[3]}-{j // 2}",
            "Aurivillius films",
            "10.20350/digitalCSIC/18372",
            "Lafuerza et al.",
            2026,
            cond,
            cond + " · in-plane · 2 kHz",
            name + " · pair " + str(1 + j // 2),
            "Remanent field sweep, separate from full P–E. Decimal commas converted to points. Field and remanence numbers retain their original scale because the DAT headers omit units.",
            p,
            quality="Native scale",
        )


# Native Starrydata archive. Do not apply a polarization conversion to unverified axes.
def table(k):
    return list(
        csv.DictReader(
            io.StringIO(gzip.decompress(read("PiezoelectricMaterials_" + k + ".csv.gz")).decode("utf-8-sig"))
        )
    )


papers = {r["SID"]: r for r in table("papers")}
seen = set()
for r in table("curves"):
    if (r["prop_x"], r["prop_y"]) != ("Electric field", "polarization"):
        continue
    x, y = json.loads(r["x"]), json.loads(r["y"])
    if len(x) < 30 or len(x) != len(y) or not all(map(math.isfinite, x + y)):
        continue
    if not min(x) < 0 < max(x) or not min(y) < 0 < max(y):
        continue
    if not any(u < v for u, v in zip(x, x[1:])) or not any(u > v for u, v in zip(x, x[1:])):
        continue
    p = tuple(zip(x, y))
    if p in seen:
        continue
    seen.add(p)
    sid = r["SID"]
    if sid in ("23473", "23509"):
        continue
    d = papers[sid]
    author = json.loads(d["author"])[0]
    year = json.loads(d["issued"])["date_parts"][0][0]
    title = " ".join(re.sub("<[^>]*>", "", html.unescape(d["title"])).strip('"').split())
    instance = r["sample_id"]
    put(
        "archive",
        f"trace-{sid}-{r['figure_id']}-{instance}",
        r["composition"].strip() or "Unspecified",
        r["DOI"],
        "Katsura et al.",
        year,
        "Fig. " + r["figure_name"] + " · " + instance,
        "SID " + sid + " · sample " + instance,
        r["figure_name"],
        "Digitized coordinates only. The source labels polarization as T. No polarization conversion, interpolation or parameter extraction. Check the original axes before quantitative use. Formula retained as supplied.",
        p,
        provenance="Digitized",
        source="NIMS Starrydata",
        citation=author.get("family", author.get("name", "")) + " et al. (" + str(year) + "). " + title,
        url="https://github.com/starrydata/starrydata_datasets/releases/tag/data-20261230",
        quality="Check axes",
        figureId=r["figure_id"],
        credit="Y. Katsura et al. · NIMS Starrydata, CC BY 4.0 · 10.1080/27660400.2025.2506976",
        xUnit=r["unit_x"],
        yUnit=r["unit_y"],
    )
assert sum(r["kind"] == "archive" for r in records) == 348
assert len(records) == len({r["id"] for r in records})
print(Counter(r["kind"] for r in records))
(output / "records.json").write_text(json.dumps(records, ensure_ascii=False, allow_nan=False))
(output / "CHECKSUMS").write_text("".join(f"{v}  {k}\n" for k, v in sorted(checks.items())))
