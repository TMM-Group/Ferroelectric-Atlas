"""Validate freshly rebuilt subsets without reading any other Atlas sources."""
from collections import Counter
from pathlib import Path
import json
import math
import sys

out = Path(sys.argv[1] if len(sys.argv) > 1 else ".")
seen = set()
seen_points = set()
for file, method, axis, expected, total in [
    ("loops", "P–E", "kV/cm", {"10.15125/bath-01625": 23, "10.15125/bath-01629": 318,
                             "10.5281/zenodo.14809349": 13}, 151570),
    ("voltage", "P–V", "V", {"10.34622/DATAREPOSITORIUM/WGPVIC": 58}, 23258),
]:
    rows = json.loads((out / (file + ".json")).read_text(encoding="utf8"))
    assert Counter(r["doi"] for r in rows) == expected
    assert sum(len(r["points"]) for r in rows) == total
    for r in rows:
        assert r["id"] not in seen and r["method"] == method
        seen.add(r["id"])
        assert r["license"] == "CC BY 4.0" and r["units"] == [axis, "µC/cm²"]
        pts = tuple(map(tuple, r["points"]))
        assert pts not in seen_points
        seen_points.add(pts)
        assert all(len(x) == 2 for x in pts)
        for coords in zip(*pts):
            assert min(coords) < 0 < max(coords) and all(map(math.isfinite, coords))
        if r["id"].startswith("bath-"):
            assert r["fieldBasis"] == "Reconstructed" and r["thicknessUm"] > 0
            if r["figure"] == "1.5Cmin_1.xls":
                assert math.isclose(max(x for x, y in pts), 2436.5234375 * 10 / 2043.33, rel_tol=1e-8)
        else:
            assert len(pts) == 401
omitted = json.loads((out / "omitted.json").read_text(encoding="utf8"))
assert Counter(v.split()[0] for v in omitted.values()) == {
    "Duplicate": 22, "Backtracking": 15, "Area": 1, "Peak": 1, "Instrument": 6}
print("Checked", len(seen), "unique experimental sweeps.")
