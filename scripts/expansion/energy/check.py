"""Check the output against each Radiant text row with independent parsing."""
from collections import Counter
from pathlib import Path
from zipfile import ZipFile
import json
import math
import re
import sys

root = Path(__file__).resolve().parent
archive = Path(sys.argv[1]) if len(sys.argv)>1 else root.parent / "raw/RawData.zip"
output = Path(sys.argv[2]) if len(sys.argv)>2 else root
rows = json.loads((output / "unipolar.json").read_text(encoding="utf-8"))
assert len(rows) == len({r["id"] for r in rows}) == 50
assert Counter(r["seriesId"].split("-")[-1] for r in rows) == {"field":42, "temp":8}
assert len({json.dumps(r["points"]) for r in rows}) == 50
delays = set()
peak_fields = []
with ZipFile(archive, metadata_encoding="gbk") as z:
    trace_keys = set()
    for f in z.namelist():
        if f.startswith("Ferroelectric") and f.endswith(".txt"):
            text = z.read(f).decode("latin1")
            if "Polarization (10^-6C/cm^2)" in text:
                trace_keys.update((f,int(i)) for i in re.findall(r"---> Trace: (\d+)",text))
    for r in rows:
        src = r["sourceData"]
        trace_keys.remove((src["file"],src["trace"]))
        raw = z.read(src["file"]).decode("latin1")
        d = float(re.search(r"Sample Thickness .*?\t([^\r\n]+)",raw)[1])
        arr = [ln.split() for ln in raw.splitlines() if ln.startswith("\t") and len(ln.split()) == 4]
        data = arr[(src["trace"]-1)*2001:src["trace"]*2001]
        assert len(data) == len(r["points"]) == 2001
        for (i, t, v, p), (field, pol) in zip(data, r["points"]):
            assert math.isclose(field*d/10,float(v),abs_tol=1e-10) and pol == float(p)
        e,p = zip(*r["points"])
        peak_fields.append(max(e))
        if (max(p)-p[e.index(max(e))])/(max(p)-min(p)) > 0.02:
            delays.add(r["id"])
    assert not trace_keys
assert delays == {"ge-nbst-x06-t180","ge-nbst-x08-e108"}
print(f"Verified {len(rows)*2001:,} measured pairs, peak fields {min(peak_fields):.2f}–{max(peak_fields):.2f} kV/cm")
print("Keep energy metrics masked for", sorted(delays))
