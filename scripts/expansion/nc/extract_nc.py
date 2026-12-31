"""Build vetted author-data subsets. Requires Python 3.10+ and openpyxl."""

import argparse
import hashlib
import json
import math
import re
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

import openpyxl
from openpyxl.utils import get_column_letter

HERE = Path(__file__).resolve().parent
SOURCES = json.loads((HERE / "sources.json").read_text("utf-8"))
P = "µC/cm²"
E = "kV/cm"
BY = "https://creativecommons.org/licenses/by/4.0/"


def require(ok, msg):
    if not ok:
        raise ValueError(msg)


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def obtain(src, key, args):
    url = src[key]
    path = args.cache / url.split("/")[-1]
    if not path.exists() and args.download:
        path.parent.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(url, timeout=90) as response:
            blob = response.read()
        require(hashlib.sha256(blob).hexdigest() == src[key + "Sha256"], url)
        path.write_bytes(blob)
    require(sha(path) == src[key + "Sha256"], f"Checksum mismatch: {path}")
    return path


def verify_and_load(src, args):
    xml = ET.parse(obtain(src, "xml", args))
    license_text = "".join(xml.find(".//license").itertext())
    require(
        BY in license_text.replace("http:", "https:")
        and "by-nc" not in license_text
        and src["licenseUrl"] == BY
        and src["license"] == "CC BY 4.0",
        src["doi"],
    )
    require(xml.findtext('.//article-id[@pub-id-type="doi"]') == src["doi"], src["doi"])
    attachments = {
        m.get("{http://www.w3.org/1999/xlink}href")
        for m in xml.findall(".//media")
        if "".join(m.itertext()).strip().lower() == "source data"
    }
    require(src["url"].split("/")[-1] in attachments, src["url"])
    return openpyxl.load_workbook(obtain(src, "url", args), read_only=True, data_only=True)


def metadata(key, series, slug, material, formula, fig, title, conditions, note):
    s = SOURCES[key]
    lead = s["author"] + " et al."
    citation = f"{lead}, Nature Communications {s['volume']}, {s['article']} ({s['year']})"
    return {
        "id": f"nc-{key}-{slug}",
        "seriesId": f"nc-{key}-{series}",
        "material": material,
        "formula": formula,
        "title": title,
        "source": lead + " · Source Data",
        "year": s["year"],
        "url": s["url"],
        "doi": s["doi"],
        "citation": citation,
        "originalUrl": "https://doi.org/" + s["doi"],
        "figure": fig,
        "conditions": conditions,
        "description": f"Fig. {fig}. {note}",
        "provenance": "Author data",
        "license": s["license"],
        "licenseUrl": s["licenseUrl"],
    }


def pairs(rows, x, y, start, n, scale=(1, 1), omit=()):
    # x/y are zero-based column offsets and start is the first Excel row number.
    values = []
    for i in range(start, start + n):
        a, b = rows[i - 1][x], rows[i - 1][y]
        if i in omit:
            require(b == "--", (i, b))
            continue
        require(all(type(v) in (int, float) and math.isfinite(v) for v in (a, b)), (i, x, y, a, b))
        values.append([float(f"{v * factor:.10g}") for v, factor in zip((a, b), scale)])
    label = ", ".join(
        f"{get_column_letter(c + 1)}{start}:{get_column_letter(c + 1)}{start + n - 1}" for c in (x, y)
    )
    return values, label


def build(args):
    out = {k: [] for k in ["loops", "current", "voltage", "relative", "spectra", "unipolar", "pund"]}
    book = None
    cache = {}

    def select(name):
        nonlocal book
        if book is not None:
            book.close()
        book = verify_and_load(SOURCES[name], args)
        cache.clear()

    def sheet(name):
        if name not in cache:
            cache[name] = list(book[name].values)
        return cache[name]

    def curve(
        item,
        sh,
        c,
        start,
        n,
        scale=(1, 1),
        *,
        y=None,
        omit=(),
        dest="loops",
        method="P–E",
        xunit=E,
        yunit=P,
    ):
        points, cols = pairs(sheet(sh), c, c + 1 if y is None else y, start, n, scale, omit)
        info = {"sheet": sh, "columns": cols, "factors": list(scale)}
        if omit:
            info["omittedRows"] = list(omit)
        item.update(
            points=points, units=[xunit, yunit], xUnit=xunit, yUnit=yunit, method=method, sourceData=info
        )
        out[dest].append(item)

    def spectrum(item, phase, amplitude, start, n, unit="pm", method="PFM"):
        info = {}
        for name, (sh, cols) in [("phase", phase), ("amplitude", amplitude)]:
            item[name] = []
            info[name] = {"sheet": sh, "branches": []}
            for c in cols:
                points, label = pairs(sheet(sh), c, c + 1, start, n)
                item[name].extend(points)
                info[name]["branches"].append(label)
        item.update(units={"bias": "V", "amplitude": unit, "phase": "°"}, method=method, sourceData=info)
        out["spectra"].append(item)

    select("spmnt")
    for j, percent in enumerate(range(8, 23, 2)):
        x = f"{percent / 100:.2f}"
        formula = f"Sm0.025Pb0.9625(Mg1/3Nb2/3){1 - percent / 100:.2f}Ti{x}O3"
        for current in (False, True):
            sh = "I-E loops" if current else "P-E loops"
            require(sheet(sh)[2][j * 2 + 1] == "x=" + x, x)
            note = (
                "Normalized current as supplied by the authors."
                if current
                else "Polarization converted from C/m² to µC/cm²."
            )
            record = metadata(
                "spmnt",
                percent,
                f"{percent}-{'ie' if current else 'pe'}",
                "Sm–PMN–PT",
                formula,
                "3a",
                f"Ti fraction · x = {x}",
                f"x = {x} · 1 Hz · ±20 kV/cm",
                "Sm-modified PMN–PT ceramic. " + note,
            )
            if current:
                curve(
                    record,
                    sh,
                    2 * j,
                    4,
                    601,
                    (10, 1),
                    dest="current",
                    method="I–E (normalized)",
                    yunit="I/Imax",
                )
            else:
                curve(record, sh, 2 * j, 4, 601, (10, 100))

    select("pst")
    for panel, material, ca in zip("abcd", ["PST", "PCa1ST", "PCa2ST", "PCa4.6ST"], [0, 0.01, 0.02, 0.046]):
        sh = "Figure 1" + panel
        head = 0 if panel == "c" else 1
        header = sheet(sh)[head]
        formula = ("Pb" if ca == 0 else f"Pb{1 - ca:g}Ca{ca:g}") + "Sc0.5Ta0.5O3"
        for c, name in enumerate(header):
            if not str(name).startswith("Electrical field"):
                continue
            t = int(re.search(r"-?\d+", str(header[c + 1])).group())
            # The final PCa2ST header says 250 °C while the paper labels the red series 473 K.
            if panel == "c" and t == 250:
                continue
            label = f"{t} °C"
            curve(
                metadata(
                    "pst",
                    panel,
                    panel + "-" + str(t).replace("-", "m"),
                    material,
                    formula,
                    "1" + panel,
                    f"Temperature series · {label}",
                    f"{label} · 1 Hz · {100 * ca:g}% Ca",
                    "Lead scandium tantalate ceramic. Temperature follows the Source Data header.",
                ),
                sh,
                c,
                head + 2,
                400,
            )

    select("nii2")
    for j, hz in enumerate(["6.7", "3.3", "1.3"]):
        for current in (False, True):
            c = 2 * j + (9 if current else 0)
            require(sheet("Fig.3")[1 + current][c + 1] == hz + " Hz", hz)
            item = metadata(
                "nii2",
                j,
                f"{j}-{'ie' if current else 'pe'}",
                "Trilayer NiI₂",
                "NiI2",
                "3b" if current else "3a",
                f"Frequency series · {hz} Hz",
                f"10 K · {hz} Hz · device 1",
                "Trilayer device. Field converted from MV/cm.",
            )
            if current:
                curve(
                    item,
                    "Fig.3",
                    c,
                    5,
                    [1897, 1945, 1983][j],
                    (1000, 1),
                    dest="current",
                    method="I–E",
                    yunit="nA",
                )
            else:
                curve(item, "Fig.3", c, 4, [2005, 2013, 2013][j], (1000, 1))

    select("fpi")
    formula = "(s-FBDA)PbI4"
    spectrum(
        metadata(
            "fpi",
            "film",
            "sspfm",
            formula,
            formula,
            "5c",
            "Thin film · SS-PFM",
            "±11 V · tip bias",
            "Detector response in mV. No displacement calibration applied.",
        ),
        ("Fig. 5", [0]),
        ("Fig. 5", [2]),
        3,
        1024,
        "mV",
        "SS-PFM",
    )
    curve(
        metadata(
            "fpi",
            "film",
            "norm",
            formula,
            formula,
            "5d",
            "Thin film · normalized polarization",
            "FPI thin film · ±10.94 kV/cm",
            "Normalized per the caption and workbook. "
            "The original extrema are retained, including values beyond ±1.",
        ),
        "Fig. 5",
        5,
        3,
        1937,
        dest="relative",
        method="P–E (normalized)",
        yunit="P/Pmax",
    )

    select("rese2")
    for volts, j in [(3, 0), (4, 1), (5, 3), (6, 4), (7, 2)]:
        curve(
            metadata(
                "rese2",
                "device",
                f"{volts}v",
                "ReSe₂",
                "ReSe2",
                "5a",
                f"Voltage series · ±{volts} V",
                f"Au/ReSe₂/Au · ~15.5 nm · ±{volts} V",
                "The published horizontal axis is voltage. No field conversion applied.",
            ),
            "Fig.5a",
            j * 2,
            1,
            2001,
            dest="voltage",
            method="P–V",
            xunit="V",
        )
    for layers, fig, volts, start, n in [(10, "4c", 5, 1, 512), (3, "4f", 3, 2, 256), (2, "S9", 4, 2, 128)]:
        sh = "Fig." + fig
        desc = (
            "Bilayer reference. Authors report no ferroelectric switching."
            if layers == 2
            else "Local PFM bias sweep."
        )
        spectrum(
            metadata(
                "rese2",
                layers,
                f"{layers}l",
                "ReSe₂",
                "ReSe2",
                fig,
                f"{layers} layers · local PFM",
                f"{layers} layers · ±{volts} V",
                desc,
            ),
            (sh, [0] if layers == 10 else [0, 2]),
            (sh, [4] if layers == 10 else [4, 6]),
            start,
            n,
        )

    select("knn")

    def knn(code, fig, field, minor=False):
        texture = "Textured" if code.startswith("T") else "Random"
        label = "minor loop" if minor else "bipolar loop"
        record = metadata(
            "knn",
            code.lower().replace(".", "p"),
            f"{fig.lower()}-{code.lower()}-{field:g}".replace(".", "p"),
            "KNN–BHT",
            code[2:] + " (modified KNN)",
            fig,
            f"{code} · ±{field:g} kV/cm",
            f"{texture} · {label}",
            f"{texture} modified potassium sodium niobate ceramic. "
            + ("Low-field measurement. Treat as a minor loop." if minor else "Composition series."),
        )
        record["loopType"] = "minor" if minor else "bipolar"
        return record

    sh = "Figure S9"
    for fig, offset in [("S9a", 0), ("S9b", 15)]:
        for c in range(offset, offset + 14, 2):
            curve(knn(sheet(sh)[1][c], fig, 30), sh, c, 4, 401)
    sh = "Figure S13"
    for j, panel in enumerate("abcde"):
        code = sheet(sh)[1][15 * j]
        for c in range(15 * j, 15 * j + 10, 2):
            field = float(sheet(sh)[2][c].split()[0])
            curve(knn(code, "S13" + panel, field, True), sh, c, 5, 401)

    select("bho")
    sh = "Fig. 3a"
    for c in range(0, 24, 2):
        code = sheet(sh)[0][c + 1].split("-")[-1]
        percent = int(code[3:])
        formula = f"{percent}% Ba:HfO2" if percent else "HfO2"
        curve(
            metadata(
                "bho",
                code.lower(),
                code.lower(),
                "Ba–Hf–O",
                formula,
                "3a",
                f"{code} · {percent}% Ba",
                f"Pt/BHO/LSMO · {percent}% Ba · 10 kHz",
                "Dielectric energy-storage series including reference films. "
                "A recorded loop alone does not establish switchable ferroelectricity.",
            ),
            sh,
            c,
            2,
            201,
            (1000, 1),
        )

    select("lt")
    for label, code, x, y in [
        ("La:HfO₂ (2%)", "la", 0, 1),
        ("La,Ta:HfO₂ (2%)", "lt", 2, 3),
        ("HfO₂", "pure", 2, 4),
        ("Ta:HfO₂ (2%)", "ta", 2, 5),
    ]:
        for current in (False, True):
            skip = (304,) if current and code == "lt" else ()
            note = "6 nm film. Triangular excitation."
            if skip:
                note += " One unavailable ordinate at workbook row 304 is omitted."
            item = metadata(
                "lt",
                code,
                f"{code}-{'ie' if current else 'pe'}",
                "HfO₂ thin films",
                label.replace("₂", "2"),
                "3b" if current else "3a",
                f"{label} · 6 nm",
                f"{label} · 6 nm · 5 kHz",
                note,
            )
            if current:
                curve(
                    item,
                    "Fig.3 b",
                    x,
                    3,
                    401,
                    (1000, 1000),
                    y=y,
                    omit=skip,
                    dest="current",
                    method="I–E",
                    yunit="mA",
                )
            else:
                curve(item, "Fig.3 a", x, 4, 401, (1000, 1), y=y)
    for j, nm in enumerate([3, 5, 6, 8, 4]):
        require(sheet("Fig.3 d")[2][2 * j + 1] == f"{nm} nm", nm)
        curve(
            metadata(
                "lt",
                f"pund-{nm}",
                f"pund-{nm}",
                "La,Ta:HfO₂",
                "La,Ta:HfO2",
                "3d",
                f"PUND · {nm} nm",
                f"{nm} nm · 5 kHz · La/Ta co-doped",
                "Positive-up-negative-down measurement. The authors subtract non-switching contributions.",
            ),
            "Fig.3 d",
            2 * j,
            4,
            802,
            (1000, 1),
            dest="pund",
            method="PUND",
        )

    select("relaxor")
    samples = {
        "A": "(Bi0.36Na0.34La0.13Sr0.17)(Ti0.86Ta0.01Mg0.08Hf0.05)O3",
        "B": "(Bi0.36Na0.33La0.03Ca0.28)(Ti0.82Zr0.10Mg0.03Hf0.05)O3",
        "C": "(Bi0.37Na0.34La0.14Ca0.15)(Ti0.86Ta0.01Mg0.09Hf0.04)O3",
        "D": "(Bi0.36Na0.33La0.13Sr0.18)(Ti0.86Zr0.01Mg0.08Hf0.05)O3",
    }
    for j, (sample, formula) in enumerate(samples.items()):
        item = metadata(
            "relaxor",
            sample.lower(),
            sample.lower(),
            "High-entropy BNT",
            formula,
            "1j",
            f"Composition · sample {sample}",
            f"Sample {sample} · ±100 kV/cm",
            "Bipolar measurement on a high-entropy relaxor ceramic.",
        )
        curve(item, "Figure 1j", 2 * j, 2, 401, (10, 1))
        ref = sheet("Figure 1k")[j + 1]
        require(ref[0] == sample and abs(max(p[1] for p in item["points"]) - ref[2]) < 0.001, sample)
    for j, peak in enumerate(range(10, 100, 5)):
        item = metadata(
            "relaxor",
            "a",
            f"uni-{peak}",
            "High-entropy BNT",
            samples["A"],
            "3a",
            f"Sample A · {peak * 10} kV/cm",
            f"Unipolar · {peak * 10} kV/cm",
            "Unipolar charging and discharging sweep for energy storage.",
        )
        curve(item, "Figure 3a", 2 * j, 2, 1017, (10, 1), dest="unipolar", method="P–E (unipolar)")
        require(abs(max(p[0] for p in item["points"]) - peak * 10) < 3, peak)

    select("snse")
    for index in range(1, 13):
        # Matching author labels only. Sheet 5f also contains unmatched phase traces.
        a, p = 2 + 4 * (index - 1), 2 + 4 * index
        for name, c in [("Figure 5e", a), ("Figure 5f", p)]:
            require(sheet(name)[4][c + 1] == sheet(name)[4][c + 3] == index, (name, c))
        spectrum(
            metadata(
                "snse",
                "sheet",
                f"pair-{index}",
                "p-doped SnSe",
                "SnSe",
                "5e,f",
                f"Local PFM · pair {index}",
                f"57 nm · ±1 V · workbook label {index}",
                "Nanosheet with a top Au electrode. Matched by identical numeric labels. "
                "Each channel retains its own branch order.",
            ),
            ("Figure 5f", [p, p + 2]),
            ("Figure 5e", [a, a + 2]),
            6,
            512,
        )
    book.close()
    return out


def validate(out):
    ids, hashes = set(), set()
    counts = {
        "loops": 90,
        "current": 15,
        "voltage": 5,
        "spectra": 16,
        "relative": 1,
        "unipolar": 18,
        "pund": 5,
    }
    require({k: len(v) for k, v in out.items()} == counts, {k: len(v) for k, v in out.items()})
    for cat, records in out.items():
        for r in records:
            require(r["id"] not in ids, r["id"])
            ids.add(r["id"])
            traces = [r["phase"], r["amplitude"]] if cat == "spectra" else [r["points"]]
            signature = hashlib.sha256(json.dumps(traces, allow_nan=False).encode()).digest()
            require(signature not in hashes, f"Duplicate: {r['id']}")
            hashes.add(signature)
            for trace in traces:
                x, y = zip(*trace)
                require(max(y) > min(y) and max(x) > 0 and len(trace) >= 200, r["id"])
                if cat != "unipolar":
                    require(min(x) < 0, r["id"])
                else:
                    require(min(x) > -1 and min(y) >= 0, r["id"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--download", action="store_true", help="Fetch missing locked inputs from PMC")
    parser.add_argument("--cache", type=Path, default=HERE / "upstream")
    parser.add_argument("--out", type=Path, default=HERE / "generated")
    args = parser.parse_args()
    datasets = build(args)
    validate(datasets)
    args.out.mkdir(parents=True, exist_ok=True)
    for category, records in datasets.items():
        text = json.dumps(records, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
        path = args.out / (category + ".json")
        path.write_bytes((text + "\n").encode())
        print(f"{category:<12} {len(records):>4}   {sha(path)}")
