"""Rebuild Ferroelectric Atlas PFM archive from pinned public numerical data.
Run in this directory. See README.md for environment and attribution.
"""
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import urlopen
from zipfile import ZipInfo,ZipFile
import json, re, subprocess, hashlib
import h5py
import numpy as np
from igor2 import binarywave

raw=Path('work')
out=Path('dist')
tmp=TemporaryDirectory()
scratch=Path(tmp.name)
raw.mkdir(exist_ok=True)
out.mkdir(exist_ok=True)
inputs=json.loads(Path('inputs.json').read_text())
sha=lambda x:hashlib.sha256(x).hexdigest()
for name,entry in inputs.items():
    target=raw/name
    if not target.exists():
        with urlopen(entry['url'],timeout=120) as response:
            data=response.read()
        if sha(data)!=entry['sha256']: raise ValueError(name)
        target.write_bytes(data)
    if sha(target.read_bytes())!=entry['sha256']: raise ValueError(name)
sources={
 '14007127':('Olaniyan',2024,'PFM data for Switchable topological polar states in epitaxial BaTiO₃ nanoislands on silicon'),
 '17377466':('Uršič & Suban',2025,'Investigation of ceramic powders using piezoresponse force microscopy'),
 '23320090':('Proksch',2026,'Time-Resolved PFM Images of Ferroelectric Domain Switching in PZT Ceramics'),
 '23988739':('Checa',2026,'Vector switching-spectroscopy PFM maps of PZT [111] and BFO [001] thin films'),
 '5529742':('Ræder',2021,'In-plane, In-situ domain switching in BaTiO₃ thin films. BE-PFM data and CV curve'),
 '7468009':('Ligonde et al.',2022,'Mask or Enhance: Data Curation Aiding the Discovery of Piezoresponse Force Microscopy Contributors'),
 '3667000':('Ziatdinov et al.',2020,'BE PFM of BiFeO₃ film'),
 'dv':('Rieck et al.',2022,'Ferroelastic domain walls in BiFeO₃ as memristive networks')
}
images=[];spectra=[]
def common(src,material,figure,key,method):
    name,year,title=sources[src]
    repo='DataverseNL' if src=='dv' else 'Zenodo'
    doi='10.34894/OYIGPC' if src=='dv' else '10.5281/zenodo.'+src
    license,licenseUrl=('CC0 1.0','https://creativecommons.org/publicdomain/zero/1.0/') if src=='dv' else ('CC BY 4.0','https://creativecommons.org/licenses/by/4.0/')
    return dict(material=material,formula=material,source=f'{name} · {repo}',year=year,citation=f'{name} ({year}). {title}. {repo}.',doi=doi,url='https://doi.org/'+doi,originalUrl=inputs[key]['url'],inputSha256=inputs[key]['sha256'],license=license,licenseUrl=licenseUrl,method=method,figure=figure,provenance='Processed data')
def add(src,mat,key,group,label,ch,z,nm,variable,processing,unit=None,scale=1,method='PFM',suffix=None,**extra):
    val=np.asarray(z,dtype=float)*scale
    h,w=val.shape
    lo,hi=val.min(),val.max()
    assert np.isfinite(val).all() and hi>lo and min(h,w)>=2
    if ch=='phase':assert -360<=lo<hi<=360
    record=common(src,mat,label,key,'AFM' if ch=='topography' else method)
    if nm is not None:nm=round(float(nm),3)
    ident=group+'-'+(suffix or ch)
    fn=ident+'.png'
    assert not (scratch/(fn+'.bin')).exists()
    (scratch/(fn+'.bin')).write_bytes(np.rint((val-lo)*255/(hi-lo)).astype('uint8').tobytes())
    unit=unit or {'phase':'°','amplitude':'a.u.','topography':'nm'}[ch]
    detail=processing+' Linear 8-bit encoding over this channel’s measured range.'
    size=f'{nm:g} nm' if nm else 'Width uncalibrated'
    record.update(id=ident,file=fn,group=group,title=label,channel=ch,width=w,height=h,widthNm=nm,min=float(lo),max=float(hi),unit=unit,variable=variable,scale=scale,conditions=f'{size} · {w} × {h}',description=detail,processing=detail,**extra)
    images.append(record)
def local(src,mat,key,ident,label,var,table,txt):
    record=common(src,mat,var,key,'SS-PFM')
    assert np.isfinite(table).all()
    record.update(id=ident,title=label,conditions=label,description=txt,amplitude=table[:,0:2].tolist(),phase=table[:,2:4].tolist(),units=dict(bias='V',amplitude='a.u.',phase='°'),provenance='Author data')
    spectra.append(record)

def islands():
    z=ZipFile(raw/'bto-nanos')
    paths=z.namelist()
    # Figure 7a(i) repeats Fig. 3f byte for byte. Exclude Fig. 4, 0° (non-square
    # pixels) and Fig. 4, 90° lateral phase (unstated angular conversion).
    sets=[('3',range(2,7)),('3f',range(8,12)),('4-30',range(20,25)),('4-60',range(26,31)),('4-90',[34,35,36]),('6a',[38,39]),('6b',[40,41]),('6c',[42,43]),('7b',range(51,55)),('7c',range(56,60)),('S10',range(61,66)),('S6-bwd',range(70,74)),('S6-fwd',range(74,78)),('S8-0',range(80,84)),('S8-90',range(85,89))]
    for title,indices in sets:
        for i in indices:
            path=paths[i];name=path.lower();b=z.read(path)
            a=np.loadtxt(BytesIO(b),skiprows=int(b.startswith(b'X')))
            x,y=[np.unique(a[:,j]) for j in [0,1]]
            assert len(x)*len(y)==len(a) and np.array_equal(a[:,0],np.tile(x,len(y))) and np.array_equal(a[:,1],np.repeat(y,len(x)))
            pitch=(x[-1]-x[0])/(len(x)-1)
            assert abs((y[-1]-y[0])/(len(y)-1)/pitch-1)<.02
            mode='Lateral' if ('lamp.' in name or 'lphase.' in name) else 'Vertical'
            ch='topography' if 'topography' in name else ('phase' if 'phase' in name else 'amplitude')
            gid='bto-island-'+title.lower()+'-'+mode[0].lower()
            txt='XYZ grid, x increasing right and y increasing up. Width from pixel-center spacing in metres.'
            if ch=='topography':txt+=' Height converted to nm.'
            if ch=='amplitude' and a[:,2].min()<0:txt+=' Negative values retained. Excluded from amplitude weighting.'
            label=('Topography' if ch=='topography' else mode+' '+ch)+' · Fig. '+title
            add('14007127','BaTiO3','bto-nanos',gid,label,ch,a[:,2].reshape(len(y),len(x))[::-1],len(x)*pitch*1e9,path,txt,scale=1e9 if ch=='topography' else 1)
    f='Data file of PFM/Data_Figure S11/Amplitude and phase.txt'
    local('14007127','BaTiO3','bto-nanos','bto-island-s11','Nanoisland · bias sweep',f,np.loadtxt(BytesIO(z.read(f)),skiprows=1),'Fig. S11. Bias, amplitude, bias and phase preserved in source order. No absolute amplitude calibration applied.')
def ibw(key,src,mat,gid,label,channels,path=None,archive=None,**extra):
    a=binarywave.load(BytesIO(archive.read(path)) if path else str(raw/key))['wave']
    data=a['wData'];names=[v.decode()for v in a['labels'][2][1:]]
    sizes=[float(re.search(r'\b'+k+r':\s*([^\r]+)',a['note'].decode('latin1')).group(1)) for k in ['FastScanSize','SlowScanSize']]
    assert np.isclose(sizes[0]/sizes[1], data.shape[0]/data.shape[1])
    binned=gid.startswith('pzt-hh-')
    if binned:
        assert data.shape[:2]==(512,512)
        response=data[:,:,2].astype(float)*np.exp(1j*np.deg2rad(data[:,:,6].astype(float)))
        mean=response.reshape(256,2,256,2).mean(axis=(1,3))
        compressed={2:np.abs(mean),6:((np.angle(mean,deg=True)+90)%360)-90}
    for ch,idx in channels:
        channel=names[idx]
        assert ('height' if ch=='topography' else ch) in channel.lower() and 'Retrace' in channel
        txt='IBW retrace. Transposed, slow axis increasing up. Physical width from FastScanSize.'
        if ch=='amplitude':txt+=' Native signal, uncalibrated.'
        if ch=='topography':txt+=' Height converted from m to nm without flattening.'
        if binned:txt+=' 2×2 complex block mean of A·exp(iφ), phase rewrapped to [−90°, 270°).'
        add(src,mat,key,gid,label+' · '+ch,ch,(compressed[idx] if binned else data[:,:,idx]).T[::-1],sizes[0]*1e9,(path or key)+' / '+channel,txt,scale=1e9 if ch=='topography' else 1,**extra)
def static():
    for key,mat,sample in [('Image0019','PMN–35PT','3696 PMN35PT'),('Image0014','PZT','1192 PZT')]:
        ibw('17377466_'+key+'.ibw','17377466',mat,'powder-'+key.lower(),'Powder · '+key+' · Ch. 2',[('phase',5),('amplitude',2),('topography',0)])
        fn='17377466_'+sample+' PFM hysteresis loops.txt'
        arr=np.loadtxt(raw/fn,skiprows=1)
        local('17377466',mat,fn,'powder-'+sample[:4]+'-bias','Powder · '+sample[:4],fn,arr[:,[0,1,0,2]],'BiasOn paired with AmpOff and PhaseOff in acquisition order. Second phase trace omitted. Amplitude in native relative units.')
    for name in [k for k in inputs if k.endswith('.ibw') and not k.startswith('17377466')]:
        label=name.split('_')[2] if name.startswith('Fig') else 'JR38'
        for direction,phase,amp in [('Vertical',2,1),('Lateral',5,4)]:
            group='bfo-'+name[:-4].lower().replace('_','-')+'-'+direction[0].lower()
            pairs=[('phase',phase),('amplitude',amp)]+([('topography',0)] if direction=='Vertical' else [])
            ibw(name,'dv','BiFeO3',group,name[:-4].replace('Fig_','').replace('_vPFM','').replace('_0000','')+' · '+direction,pairs)
    for key in [k for k in inputs if k.startswith('23988739_')]:
        mat='BiFeO3' if 'BFO' in key else 'PZT'
        z=ZipFile(raw/key)
        for p in sorted(k for k in z.namelist() if k.endswith('.ibw')):
            label=Path(p).stem
            ibw(key,'23988739',mat,'vector-'+mat.lower()+'-'+label.lower().replace('_','-'),'Map 2 · '+label,[('phase',3),('amplitude',1),('topography',0)],p,z)
def resonance():
    key='3667000_BEPFM image_0001 - 128 x 128.h5'
    with h5py.File(raw/key) as f:
        g=f['Measurement_000/Channel_000']
        pos=g['Position_Indices'][:]
        assert np.array_equal(np.arange(128*128),pos[:,0]+128*pos[:,1])
        p='Raw_Data-SHO_Fit_000/Guess'
        arr=g[p][:].reshape(128,128)
        for ch,field,scale,unit in [('phase','Phase [rad]',180/np.pi,'°'),('amplitude','Amplitude [V]',1,'V')]:
            add('3667000','BiFeO3',key,'bfo-be','100 nm film · SHO estimate · '+ch,ch,arr[field],None,p+' / '+field,'Source SHO Guess auxiliary estimate in Position_Indices order. Phase converted to degrees. Physical coordinates ambiguous. Not a validated fit.',unit,scale,'BE-PFM')
    key='7468009_SSRPFM_SurfaceScans.h5'
    with h5py.File(raw/key) as f:
        g=f['df']
        for ch,field in [('phase',b'Phase'),('amplitude',b'Amp')]:
            m=g['block0_items_level0'][:][g['block0_items_label0'][:]]==field
            a=g['block0_values'][:,m]
            assert a.shape==(256,256)
            add('7468009','PMN–PT',key,'pmn-resonance','Surface · '+ch,ch,a,None,'df/block0_values / '+field.decode(),'Surface scan in stored row and column order. No physical pixel calibration assumed. PMN–PT assignment follows Zenodo 15190473.',method='Resonant PFM')
def block(buf,offset,n):
    # Read the pinned little-endian bytes of each known numerical array.
    # Never deserialize or execute a pickle from the repository.
    assert buf[offset:offset+5]==b'B'+(n*8).to_bytes(4,'little')
    return np.frombuffer(buf,dtype='<f8',count=n,offset=offset+5)
def film():
    cv=(raw/'5529742_CV.CV').read_bytes()
    voltage=block(cv,158,129)
    capacitance=block(cv,1237,129)
    for frame in range(129):
        key=f'5529742_run4_{frame+2:04d}_fit.lsqfit'
        a=(raw/key).read_bytes()
        assert len(a)==655713 and a[11:16]==b'phase' and a[164021:164030]==b'amplitude'
        for field,offset in [('phase',165),('amplitude',164063)]:
            values=block(a,offset,80*256).reshape(80,256)
            assert values.min()>=0 and values.max()<=1.000001
            label=f'In-plane {frame+1:03d} · {voltage[frame]:+.3f} V · {field} signal'
            add('5529742','BaTiO3',key,f'bto-be-{frame+1:03d}',label,'contrast',values,None,key[8:]+' / '+field,'Normalized '+field+' fit parameter. Native 80 × 256 matrix in stored order. Neither degrees nor absolute amplitudes are recoverable. Bias and capacitance from CV.CV. No phase calibration available.',unit='norm.',method='BE-PFM',suffix='contrast-'+field[0],frame=frame+1,biasV=float(voltage[frame]),capacitanceF=float(capacitance[frame]),signal=field)
def series():
    for label,step in [('CC',1),('DD',1),('HH',1)]:
        key=f'23320090_{label} Series.zip'
        z=ZipFile(raw/key)
        paths=sorted(p for p in z.namelist() if p.endswith('.ibw') and not 'MACOS' in p)
        for i in sorted(set(range(0,len(paths),step))|{len(paths)-1}):
            p=paths[i]
            assert p.endswith(f'{i:04d}.ibw')
            channels=[('phase',6),('amplitude',2)] if label=='HH' else [('phase',3),('amplitude',1)]
            ibw(key,'23320090','PZT',f'pzt-{label.lower()}-{i:04d}',label+f' series {i:04d}',channels,p,z,frame=i)
def dump(fn,data):
    fn.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'),allow_nan=False),encoding='utf8')
def render():
    dump(scratch/'info.json',images)
    subprocess.run(['node','encode.mjs',str(scratch)],check=True)
    packs=[];active=[];size=0
    for r in images:
        bitmap=(scratch/r['file']).read_bytes()
        if size+len(bitmap)>1130000:
            packs.append(active)
            active=[];size=0
        r['sha256']=sha(bitmap);r['pack']=f'pfm-atlas-{len(packs)+1:02d}.zip'
        active.append(r);size+=len(bitmap)
    packs.append(active)
    with ZipFile(out/'thumbs.zip','w')as t:
        for pack in packs:
            with ZipFile(out/pack[0]['pack'],'w')as z:
                for r in pack:
                    name=r['file']
                    z.writestr(ZipInfo(name),(scratch/name).read_bytes())
                    t.writestr(ZipInfo(name),(scratch/('s-'+name)).read_bytes())
    dump(out/'index.json',images);dump(out/'spectra.json',spectra)
    print('Processed',len(images),'images',len(packs),'packs',len(spectra),'spectra')
if __name__=='__main__':
    for f in (islands,static,resonance,film,series):
        before=len(images)
        f();print(f.__name__,len(images)-before,flush=True)
    render()
