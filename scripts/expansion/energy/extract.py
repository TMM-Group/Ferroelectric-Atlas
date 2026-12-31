"""Extract Radiant Vision unipolar P–E sweeps, Ge (2021), Mendeley Data v1.

Python 3.11+. Run python extract.py [RawData.zip] [output_directory].
"""
from decimal import Decimal
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile
import json
import math
import re
import sys

DOI = "10.17632/hrvd6h32gw.1"
URL = "https://data.mendeley.com/public-files/datasets/hrvd6h32gw/files/459eb8f9-0ac3-4217-823f-32cb509544aa/file_downloaded"
SHA = "14c923659d4939c99513b07201b93dd5d2aced86b16a24bd15bc8f005a30fbec"
HEADER = "Point Number\tTime (ms)\t\tVoltage (V)\tPolarization (10^-6C/cm^2)"
ROOT = Path(__file__).resolve().parent


def parse(path, text):
    def field(name):
        return next(l.split("\t")[1] for l in text.splitlines() if l.startswith(name + ":\t"))

    thickness = Decimal(field("Sample Thickness (µm)"))
    assert thickness in {140, 180, 200} and field("Filter Type") == "Centering"
    name = Path(path).name
    temp = int(name.split("-")[1]) if path.startswith("Ferroelectric vs Tem/") else None
    x = name.split("-")[0].removesuffix("LMT")
    code = f"x{int(Decimal(x)*100):02d}"
    formula = "(0.75Na0.5Bi0.5TiO3-0.25SrTiO3)"
    if x != "0":
        formula = f"{1-Decimal(x)}{formula}-{x}La(Mg2/3Ta1/3)O3"
    for index, block in enumerate(text.split("---> Trace: ")[1:], 1):
        lines = block.splitlines()
        assert int(lines[0]) == index and lines[1] == HEADER
        points = []
        for line in lines[2:]:
            if not re.match(r"^\t\d+\t", line):
                break
            n, time, voltage, pol = line.split()
            assert len(points) + 1 == int(n) and Decimal(time) == Decimal(n)/20
            points.append([float(Decimal(voltage) * 10 / thickness), float(pol)])
        assert len(points) == int(field("Max. Number of Data Points")) == 2001
        e, p = zip(*points)
        assert all(map(math.isfinite, e+p))
        peak = max(e)
        assert min(e) > -0.002 * peak and max(abs(e[0]), abs(e[-1])) < 0.02 * peak
        assert 960 < e.index(peak) < 1040 and 98 < peak < 247
        assert max(p) - min(p) > 10 and max(abs(b-a) for a,b in zip(p,p[1:])) < 1
        suffix = f"t{temp:03d}" if temp else f"e{round(peak):03d}"
        label = (f"{temp} °C · " if temp else "") + f"{peak:.1f} kV/cm peak"
        yield dict(
            id=f"ge-nbst-{code}-{suffix}", seriesId=f"ge-nbst-{code}-" + ("temp" if temp else "field"),
            material="NBST–LMT" if x != "0" else "NBST", formula=formula,
            title=f"x = {x} · {label}", source="Ge · Mendeley Data", year=2021,
            url=URL, doi=DOI, originalUrl="https://doi.org/"+DOI,
            citation="Wenwei Ge (2021), Mendeley Data, V1. " + DOI,
            figure=f"{name} · trace {index}",
            conditions=f"Unipolar · {label} · {int(thickness)} µm · 100 ms",
            description="NBST–xLMT ceramic. Field from measured voltage divided by the specimen thickness. "
                        "The Radiant instrument centers polarization. Its zero is relative. "
                        "Only the measured charge and discharge branches are retained.",
            provenance="Author data", license="CC BY 4.0", licenseUrl="https://creativecommons.org/licenses/by/4.0/",
            units=["kV/cm", "µC/cm²"], xUnit="kV/cm", yUnit="µC/cm²", method="P–E (unipolar)",
            quality="Unipolar", inputSha256=SHA,
            sourceData=dict(file=path, trace=index, sample=field("Sample Name"), thicknessUm=int(thickness),
                            areaCm2=float(field("Sample Area (cm2)")), columns=["Voltage (V)", "Polarization (10^-6C/cm^2)"],
                            factors=[10/int(thickness), 1], filter="Centering"), points=points)


def extract(path):
    assert sha256(path.read_bytes()).hexdigest() == SHA
    rows = []
    with ZipFile(path, metadata_encoding="gbk") as z:
        for member in z.namelist():
            if member.startswith("Ferroelectric") and member.endswith(".txt") and not member.endswith("-I.txt"):
                rows.extend(parse(member, z.read(member).decode("latin1")))
    assert len(rows) == len({r["id"] for r in rows}) == len({json.dumps(r["points"]) for r in rows}) == 50
    return sorted(rows, key=lambda r:r["id"])


if __name__ == "__main__":
    rows = extract(Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT.parent / "raw/RawData.zip")
    output = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT
    output.mkdir(parents=True, exist_ok=True)
    (output / "unipolar.json").write_text(json.dumps(rows, ensure_ascii=False, separators=(",", ":"), allow_nan=False)+"\n", encoding="utf-8")
    print(len(rows), "curves,", sum(len(r["points"]) for r in rows), "points")
