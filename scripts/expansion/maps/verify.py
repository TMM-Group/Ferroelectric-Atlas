"""Validate generated Atlas PFM manifests and packages with Python stdlib."""
import json, hashlib, struct, zlib
from zipfile import ZipFile
from collections import Counter
from pathlib import Path
from itertools import groupby

out=Path('dist')
images=json.loads((out/'index.json').read_text())
spectra=json.loads((out/'spectra.json').read_text())
inputs=json.loads(Path('inputs.json').read_text())
assert len(images)==769 and len(spectra)==3
assert len(set(m['id'] for m in images+spectra))==len(images+spectra)
assert len(set(m['file'] for m in images))==len(images)
assert {r['license'] for r in images+spectra}=={'CC BY 4.0','CC0 1.0'}
for r in images+spectra:
    assert dict(url=r['originalUrl'],sha256=r['inputSha256']) in inputs.values()

def check_png(buf):
    assert buf[:8]==b'\x89PNG\r\n\x1a\n'
    w,h=struct.unpack('>II',buf[16:24])
    assert buf[24:29]==bytes([8,0,0,0,0])
    assert buf[37:41]==b'IDAT'
    arr=zlib.decompress(buf[41:41+int.from_bytes(buf[33:37],'big')])
    assert len(arr)==h*(w+1) and set(arr[::w+1])=={0}
    return w,h

with ZipFile(out/'thumbs.zip') as t:
    assert sorted(t.namelist())==sorted(r['file'] for r in images)
    for r in images:
        assert max(check_png(t.read(r['file'])))<=58
for pack, records in groupby(images,key=lambda x:x['pack']):
    group=list(records)
    with ZipFile(out/pack) as z:
        assert z.namelist()==[r['file'] for r in group]
        for r in group:
            data=z.read(r['file'])
            assert hashlib.sha256(data).hexdigest()==r['sha256']
            assert check_png(data)==(r['width'],r['height'])
            assert r['min']<r['max']
            if r['widthNm'] is not None:assert r['widthNm']>0
            if r['channel']=='contrast':assert r['unit']=='norm.' and r['widthNm'] is None
            if r['channel']=='phase':assert r['unit']=='°'
for g,group in groupby(sorted(images,key=lambda x:x['group']),key=lambda x:x['group']):
    dims={(r['width'],r['height'],r['widthNm']) for r in group}
    assert len(dims)==1,(g,dims)
print('Channels',Counter(r['channel'] for r in images))
print('Sources',Counter(r['doi'] for r in images))
print('Spectra',[(r['id'],len(r['amplitude']),len(r['phase'])) for r in spectra])
print('Calibrated widths',sum(r['widthNm'] is not None for r in images))
print('ZIP bytes',sum(x.stat().st_size for x in out.glob('*.zip')))
print('Verified',len(images),'map channels and',len(spectra),'spectra.')
