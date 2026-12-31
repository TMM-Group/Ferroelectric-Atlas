"""Build the Bath, BFMTO and La:HfO2 CC BY 4.0 data shards. Python 3.10+."""
from collections import Counter
from pathlib import Path
from urllib.request import urlopen
from xml.etree import ElementTree as ET
from zipfile import ZipFile
import argparse
import hashlib
import io
import json
import math
import re
import time

INPUTS = json.loads(Path(__file__).with_name("inputs.json").read_text())
LICENSE = "https://creativecommons.org/licenses/by/4.0/"


def source(name, folder, download):
    path = folder / name
    record = INPUTS[name]
    if not path.exists() and download:
        for i in range(3):
            try:
                with urlopen(record["url"], timeout=55) as response:
                    data = response.read()
                if hashlib.sha256(data).hexdigest() != record["sha256"]:
                    raise ValueError("Unexpected content: " + name)
                path.write_bytes(data)
                break
            except OSError:
                if i == 2:
                    raise
                time.sleep(2 ** i)
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != record["sha256"]:
        raise ValueError("Input changed: " + name)
    return data


def record(name, doi, material, code, title, conditions, points, **fields):
    pv = name.endswith(".dat")
    if len(points) < 30 or any(not math.isfinite(v) for pair in points for v in pair):
        raise ValueError(code)
    for axis in zip(*points):
        if not min(axis) < 0 < max(axis):
            raise ValueError("Missing polarity: " + code)
    return dict(id=code, title=title, material=material, conditions=conditions,
                method="P–V" if pv else "P–E", units=["V" if pv else "kV/cm", "µC/cm²"],
                provenance="Author data", url=INPUTS[name]["url"], doi=doi,
                originalUrl="https://doi.org/" + doi, license="CC BY 4.0", licenseUrl=LICENSE,
                points=[[float(f"{x:.9g}"), float(f"{y:.9g}")] for x, y in points], **fields)


def radiantsheet(content):
    # These .xls members contain OOXML. Read only cell values, no macros or formulas.
    with ZipFile(io.BytesIO(content)) as book:
        strings = [''.join(s.itertext()) for s in ET.fromstring(book.read("xl/sharedStrings.xml"))]
        def cell(c):
            v = c.findtext("{*}v")
            return strings[int(v)] if c.get("t") == "s" else (float(v) if v else None)
        rows = ET.fromstring(book.read("xl/worksheets/sheet1.xml")).findall(".//{*}row")
        data = [{c.get("r")[0]: cell(c) for c in row.findall("{*}c")} for row in rows]
    head = {r["A"]: r.get("B") for r in data if isinstance(r.get("A"), str)}
    labels = next(r for r in data if r.get("A") == "Point")
    if labels["C"] != "Field (kV/cm)" or labels["D"] != "Measured Polarization (µC/cm2)":
        raise ValueError("Unrecognized Radiant export")
    return head, tuple((r["C"], r["D"]) for r in data if isinstance(r.get("C"), float))


def sweep_ok(x, sign):
    values = [v * sign for v in x]
    start = values.index(min(values))
    rotated = values[start:] + values[:start]
    span = max(x) - min(x)
    last = high = rotated[0]
    reverse = 0
    for v in rotated[1:rotated.index(max(values)) + 1]:
        high = max(high, v)
        reverse += max(0, last - v)
        if high - v > .02 * span or reverse > .15 * span:
            return False
        last = v
    return True


def bath(get, omitted):
    seen = {}
    for number, year in [(1625, 2026), (1629, 2025)]:
        name = f"bath{number}.zip"
        with ZipFile(io.BytesIO(get(name))) as z:
            for member in sorted(z.namelist()):
                if not member.endswith(".xls"):
                    continue
                filename = Path(member).name
                h, raw = radiantsheet(z.read(member))
                if raw in seen:
                    omitted[member] = "Duplicate of " + seen[raw]
                    continue
                seen[raw] = member
                thickness = h["Thickness (µm)"]
                volts = h["Max. Volts"]
                field = h["Max. Field (kV/cm)"]
                if not math.isclose(10 * volts / thickness, field, rel_tol=1e-6):
                    raise ValueError("Inconsistent header geometry: " + member)
                # Column C, despite its heading, peaks at the programmed VOLTAGE.
                # Reconstruct the field and cross-check against independent header values.
                pts = [(10 * v / thickness, p) for v, p in raw]
                x, y = zip(*pts)
                area = -sum((a[1] + b[1]) * (b[0] - a[0]) / 2 for a, b in zip(pts, pts[1:]))
                exported = h["A (Loop Area - µC/cm2·Volts)"]
                if h["Data"] != "Valid Data" or h["Profile"] != "Standard Bipolar":
                    omitted[member] = "Instrument status"
                elif any(abs(v / field - 1) > .10 for v in [max(x), -min(x)]):
                    omitted[member] = "Peak drive"
                elif not all(sweep_ok(x, s) for s in [1, -1]):
                    omitted[member] = "Backtracking"
                elif area <= 0 or exported <= 0 or abs(area / exported - 1) > .10:
                    omitted[member] = "Area check"
                elif abs(y[-1] - y[0]) > .2 * (max(y) - min(y)):
                    omitted[member] = "Large polarization gap"
                if member in omitted:
                    continue
                key = re.sub("[_.]", "-", Path(member).stem.lower())
                hz = 1000 / h["Hysteresis Period (ms)"]
                if number == 1625:
                    rate, repeat = Path(member).stem.split("Cmin_")
                    title = f"{rate} °C/min · #{repeat}"
                else:
                    _, group, sample, _ = Path(member).stem.split("_")
                    title = f"{group}-{sample} · {field:g} kV/cm"
                yield record(name, f"10.15125/bath-0{number}", "PZT NCE51",
                             f"bath-{number}-{key}", title,
                             f"{hz:g} Hz · ±{field:g} kV/cm set · {thickness:g} µm",
                             pts, source="University of Bath", formula="Pb(Zr,Ti)O3",
                             figure=filename, year=year,
                             citation=f"Vo-Bui et al., University of Bath {number} ({year})",
                             description="Radiant bipolar scan. Field reconstructed as 10 × column C (V) / thickness (µm), despite the column header. "
                                         "Polarization retained as recorded. Low-field scans may be minor loops. No saturation assumed.",
                             fieldBasis="Reconstructed", thicknessUm=thickness)


def bfmto(get):
    for layout, direction in [("MIM", "out-of-plane"), ("IDE", "in-plane")]:
        name = layout + "_configuration.txt"
        lines = get(name).decode().splitlines()
        doses = re.findall(r"dose (\S+)", lines[1])
        table = [l for l in lines[2:] if l.strip()]
        # Adjacent fixed-width cells may touch even when both are positive.
        if len(table) != 401 or any(len(l) != 10 * len(doses) for l in table):
            raise ValueError("Changed fixed-width format")
        for j in range(0, len(doses), 3):
            dose = doses[j]
            if doses[j:j+3] != [dose] * 3:
                raise ValueError("Unmatched dose")
            offset = 10 * j
            pts = [(float(r[offset:offset+10]), float(r[offset+20:offset+30])) for r in table]
            label = "pristine" if dose == "0" else dose.lower() + " He/cm²"
            yield record(name, "10.5281/zenodo.14809349", "BFMTO",
                         f"bfmto-{layout.lower()}-{dose.lower()}", f"{layout} · {label}",
                         f"{direction} · 5 kHz · room temperature · {label}", pts,
                         source="Zenodo · BFMTO", year=2025, formula="BiFeO3 (co-doped)",
                         citation="Toulouse & Guennou, Zenodo (2025)", figure=name,
                         description="Co-doped BiFeO₃ film under He implantation. E and P columns retained. "
                                     "High doses can suppress switching. The paper and archive differ on the dopant label.")


def minho(get, omitted):
    names = {"A231107_01": "0", "A231114_03": "1.2", "A231115_01": "2.3", "A231115_03": "3.5"}
    for name in sorted(n for n in INPUTS if n.endswith(".dat")):
        lines = get(name).decode("latin-1").splitlines()
        head = dict(r.split(": ", 1) for r in lines if ": " in r)
        if "Error" in head or head["Measurement Status"] != "0":
            omitted[name] = "Instrument " + head.get("Error", "error")
            continue
        i = next(j for j, row in enumerate(lines) if row.startswith("Time [s]"))
        labels = lines[i].split("\t")
        vs, ps = labels.index("V+ [V]"), labels.index("P1 [uC/cm2]")
        pts = [(float(row[vs]), float(row[ps])) for row in (r.split() for r in lines[i+1:] if r.strip())]
        if len(pts) != 401 or head["Hysteresis Frequency [Hz]"] != "1000":
            raise ValueError("Unexpected acquisition: " + name)
        for sign, extreme in [("+", max), ("-", min)]:
            v, p = extreme(pts, key=lambda a: a[0])
            if (abs(v - float(head[f"Vmax{sign} [V]"])) > 1e-4 or
                    abs(p - float(head[f"Pvmax{sign} [uC/cm2]"])) > 1e-3):
                raise ValueError("Header mismatch: " + name)
        measurement = re.search("Measurement([0-9]+)", name)
        step = f" · scan {measurement[1]}" if measurement else ""
        device = names[name[:10]] + "AO"
        amplitude = head["Hysteresis Amplitude [V]"]
        fid = INPUTS[name]["url"].split("/")[-1]
        yield record(name, "10.34622/DATAREPOSITORIUM/WGPVIC", "La:HfO2", f"minho-{fid}",
                     f"{device} · {amplitude} V{step}", f"{device}/La:HfO₂ · 1 kHz · triangle{step}",
                     pts, source="University of Minho", year=2026, formula="La:HfO2",
                     citation="Estrócio, Marques & Silva, DataRepositóriUM (2026)", figure=name,
                     description="Dynamic hysteresis, V+ and P1 as exported. Instrument DLCC setting retained. "
                                 "No extra leakage correction or field conversion. Scan numbers are acquisition labels, not cycle counts.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--raw", type=Path, default=Path("raw"))
    parser.add_argument("--out", type=Path, default=Path("."))
    parser.add_argument("--download", action="store_true", help="Retrieve missing inputs from pinned repository links.")
    args = parser.parse_args()
    args.raw.mkdir(parents=True, exist_ok=True)
    args.out.mkdir(parents=True, exist_ok=True)
    def get(name):
        return source(name, args.raw, args.download)
    omitted = {}
    pe = list(bath(get, omitted)) + list(bfmto(get))
    pv = list(minho(get, omitted))
    all_rows = pe + pv
    if len({r["id"] for r in all_rows}) != len(all_rows):
        raise ValueError("Duplicate ID")
    for stem, rows in [("loops", pe), ("voltage", pv), ("omitted", omitted)]:
        (args.out / (stem + ".json")).write_text(json.dumps(rows, ensure_ascii=False, allow_nan=False,
                                                separators=(",", ":")) + "\n", encoding="utf8")
    print(Counter(r["doi"] for r in all_rows))
    print(Counter(v.split()[0] for v in omitted.values()))


if __name__ == "__main__":
    main()
