"""Build per-collection lossless, lazy-loaded point bundles. Run after all extractors."""

import json, re, shutil, math, gzip, hashlib, sys
from pathlib import Path
from collections import Counter

stage = Path(sys.argv[1])
data = Path(sys.argv[2])
dest = data / "v3"
dest.mkdir(exist_ok=True)


def js(x):
    return json.dumps(x, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode()


def save(file, raw):
    (dest / file).write_bytes(gzip.compress(js(raw), compresslevel=8, mtime=0))


def read(file):
    return json.loads(file.read_text()) if file.exists() else []


manifest = []
for subset, files in {
    "more": ["records"],
    "nc": ["loops", "voltage", "spectra", "current", "relative", "unipolar", "pund"],
    "bath": ["loops", "voltage"],
    "energy": ["unipolar"],
    "maps/dist": ["spectra", "index"],
}.items():
    for name in files:
        if not (stage / subset / (name + ".json")).is_file():
            raise FileNotFoundError(subset + "/" + name + ".json")

legacy = [x for f in ("loops", "spectra", "current", "voltage") for x in read(data / (f + ".json"))]
pfm = json.loads((data / "pfm/index.json").read_text())
ids = {x["id"] for x in legacy + pfm["images"] + [pfm["spectra"]]}
names = {
    "pund": "pund",
    "loops": "loops",
    "voltage": "pv",
    "current": "ie",
    "spectra": "spec",
    "relative": "relative",
    "unipolar": "loops",
}


def part(key, items):
    batch = {}
    num = 0
    length = 0
    for r in items:
        id = r["id"]
        assert id not in ids and re.fullmatch("[a-zA-Z0-9_-]+", id), id
        ids.add(id)
        for field in [
            "material",
            "title",
            "source",
            "license",
            "licenseUrl",
            "doi",
            "url",
            "description",
            "kind",
            "method",
            "conditions",
            "citation",
        ]:
            assert r.get(field), (field, id)
        assert r["license"] in ("CC BY 4.0", "CC0", "CC0 1.0"), id
        if r["kind"] != "maps":
            p = {k: r.pop(k) for k in ["points", "amplitude", "phase"] if k in r}
            points = p.get("points") or p["amplitude"]
            for lines in p.values():
                assert len(lines) >= 2 and all(len(x) == 2 and all(map(math.isfinite, x)) for x in lines), id

            def s():
                return key + "-" + str(num) + ".bin"

            size = len(js(p))
            if length + size > 1750000 and batch:
                save(s(), batch)
                num += 1
                batch = {}
                length = 0
            batch[id] = p
            length += size
            r["bundle"] = s()
            r["pointCount"] = len(points)
            # Small normalized previews for table browsing. Never used for analysis or export.
            x, y = zip(*points)
            lo, hi, u, v = min(x), max(x), min(y), max(y)
            take = min(len(x), 58)
            r["preview"] = "".join(
                "%02x%02x"
                % (round(255 * (x[i] - lo) / (hi - lo or 1)), round(255 * (y[i] - u) / (v - u or 1)))
                for t in range(take)
                for i in [round((len(x) - 1) * t / (take - 1))]
            )
        manifest.append(r)
    if batch:
        save(s(), batch)


more = read(stage / "more/records.json")
for key in ("pv", "spec", "loops", "archive", "pr"):
    part(key, [r for r in more if r["kind"] == key])
for folder in ("nc", "bath", "energy", "maps/dist"):
    for file, kind in names.items():
        items = read(stage / folder / (file + ".json"))
        for r in items:
            r["kind"] = kind
            if file == "unipolar":
                r["quality"] = "Unipolar"
        if items:
            part(folder.split("/")[0] + "-" + file, items)
maps = stage / "maps/dist"
if (maps / "index.json").exists():
    items = read(maps / "index.json")
    if type(items) == dict:
        items = items["images"]
    for r in items:
        r["kind"] = "maps"
    part("maps", items)
    for f in maps.glob("*.zip"):
        shutil.copyfile(f, data / "pfm" / f.name)
save("index.bin", manifest)
print(len(manifest), Counter(x["kind"] for x in manifest))
print("New sources", len({x["doi"] for x in manifest if x["kind"] != "archive"}))
