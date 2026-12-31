"""Rebuild curated traces from verified source files, Python 3.10+ and openpyxl."""
import csv, gzip, hashlib, json, math, re
from pathlib import Path
from zipfile import ZipFile
from io import BytesIO
from openpyxl import load_workbook

HERE = Path(__file__).resolve().parent
FILES = HERE / "upstream"
BASE = "https://github.com/starrydata/starrydata_datasets/releases/download/data-20261230/"
HZO_URL = "https://pmc-oa-opendata.s3.amazonaws.com/PMC10063548.1/41467_2023_37560_MOESM3_ESM.xlsx"
DMA_URL = "https://pmc-oa-opendata.s3.amazonaws.com/PMC10199078.1/41467_2023_38590_MOESM3_ESM.zip"
HZO_DOI = "10.1038/s41467-023-37560-3"
HZO_AUTHOR = "Shi et al., Nature Communications 14, 1780 (2023)"
HZO_NAME = "Hf0.5Zr0.5O2"
PZT = "Pb0.92Ca0.02Na0.01Bi0.05(Zr0.58Ti0.42)0.98Cd0.02O3"
BNT = "0.93Bi0.5Na0.5TiO3–0.07K0.5Na0.5NbO3"
LICENSE = {"license":"CC BY 4.0","licenseUrl":"https://creativecommons.org/licenses/by/4.0/"}
INPUTS = {
    "PiezoelectricMaterials_curves.csv.gz": "12a088bbf6ff5167a7905e9170172de9ef5c9e3b05f9c56ed518b442be55eeab",
    "PiezoelectricMaterials_samples.csv.gz": "b355fad3690bd28c22a69ef6f8ec9bf9ec38057b28bb37ebb41a3bcaac35be50",
    "dmage.zip": "f2d4ab3deb4468c0502a11abc1f38b6c49cb3c7ca0f7ce937a63173ffb56429a",
    "HZO.xlsx": "a1df1e4e7fcc33f50167307697ae44918279d171260bf9bc053f47d10208d8a4",
}
def check_files():
    for name,sha in INPUTS.items():
        filepath=FILES/name
        if not filepath.exists():
            url = {"HZO.xlsx":HZO_URL, "dmage.zip":DMA_URL}.get(name, BASE+name)
            raise FileNotFoundError(f"Place {url} at {filepath}. Check the snapshot date and hash.")
        if hashlib.sha256(filepath.read_bytes()).hexdigest() != sha:
            raise ValueError(f"Snapshot differs for {name}. Review against the source before updating.")
def csv_data(name):
    with gzip.open(FILES/("PiezoelectricMaterials_"+name+".csv.gz"),"rt",encoding="utf-8-sig") as f:
        yield from csv.DictReader(f)
def paired(a,b,fx=1,fy=1):
    pts = [[float(f"{x*fx:.10g}"),float(f"{y*fy:.10g}")] for x,y in zip(a,b,strict=True)]
    assert len(pts)>10 and all(math.isfinite(v) for xy in pts for v in xy)
    return pts
def starrydata():
    names={(s['SID'],s['sample_id']):s['sample_name'] for s in csv_data("samples")}
    traces=[]
    for r in csv_data('curves'):
        sid, s, fig = r['SID'], r['sample_id'], r['figure_name']
        if (r['prop_x'],r['prop_y'])!=('Electric field','polarization') or sid not in ['23473','23509']:
            continue
        assert (r['unit_x'],r['unit_y'])==('kg*m/A/s**3','T')
        x,y=json.loads(r['x']),json.loads(r['y'])
        name=names[sid,s].replace("℃"," °C")
        if sid=='23473':
            m,formula,author,yr="Doped PZT",PZT,"Bochenek & Niemiec, Applied Physics A 124, 775 (2018)",2018
            if fig=='7':
                cond=f"{name} · 1 Hz · ±23 kV/cm"
                label=f"Temperature series · {name}"
                detail="Sawyer–Tower measurement on a Ca, Na, Bi and Cd modified PZT ceramic."
            else:
                assert fig=='6b'
                freq=re.sub(r'(?<=\d)(m?Hz)',r' \1',name)
                cond=f"Room temperature · {freq} · ±20 kV/cm"
                label=f"Frequency series · {freq}"
                detail="Frequency sweep on a multicomponent PZT ceramic at room temperature."
        else:
            m,formula,author,yr="BNT–KNN",BNT,"Chandrasekhar & Kumar, Processing and Application of Ceramics 10, 73–77 (2016)",2016
            if fig=='6':
                cond=f"{name} · approximately ±31 kV/cm"
                label=f"Temperature series · {name}"
                detail="Lead-free ceramic at reduced drive. The source has a gap at the start of the cycle."
            else:
                assert fig=='5 Left scale'
                cond="Room temperature · 10 Hz · approximately ±62 kV/cm"
                label="Room-temperature loop"
                detail="Left polarization axis only. The source has a gap around zero field."
        traces.append(dict(id=f"sd-{sid}-{s}",material=m,formula=formula,title=label,
            source="NIMS Starrydata",url="https://starrydata.github.io/starrydata_datasets/",
            originalUrl="https://doi.org/"+r['DOI'],doi=r['DOI'],citation=author,year=yr,
            figure=fig,conditions=cond,provenance="Digitized",method="P–E",
            description=f"{detail} Fig. {fig}. Approximate points digitized from the published plot. Axes checked against the paper. Digitization may shift intercepts.",
            points=paired(x,y,1e-5,100),starrydata={"SID":int(sid),"sample_id":int(s),"figure_id":int(r['figure_id'])},**LICENSE))
    return sorted(traces,key=lambda t:t['id'])
def series(wb, sheet, offset=0, scale=1000):
    rows=[r[offset:offset+2] for r in wb[sheet].iter_rows(min_row=2,values_only=True) if r[offset] is not None or r[offset+1] is not None]
    return paired(*zip(*rows),fx=scale)
def hzo():
    wb=load_workbook(FILES/'HZO.xlsx',data_only=True,read_only=True)
    pe=[]; currents=[]; spectra=[]
    def record(key, label, fig, method, cond, desc, **data):
        return dict(id=key,material=HZO_NAME,formula=HZO_NAME,title=label,source="Shi et al. · Source Data",
            year=2023,url=HZO_URL,originalUrl="https://doi.org/"+HZO_DOI,doi=HZO_DOI,citation=HZO_AUTHOR,
            figure=fig,provenance="Author data",method=method,conditions=cond,
            description=f"Fig. {fig}. {desc}",**data,**LICENSE)
    for i,typ in enumerate(("A","B")):
        short="Type "+typ
        a=typ.lower()
        term=["MnO₂","LaSrO"][i]+" termination"
        group="hzo-2023-"+a
        cond=f"8 nm · {term} · ~100 kHz"
        pe.append(record(group+"-pund",short+" · PUND","1g","PUND",cond,
            "Out-of-plane PUND polarization from the source workbook. The two interfaces have different switching responses.",
            points=series(wb,"Fig. 1g",2*i),seriesId=group))
        currents.append(record(group+"-ie",short+" · Current","S4","I–E",cond+" · pristine",
            "Switching current during a voltage sweep. The measured current is in mA.",
            points=series(wb,"Sup Fig. S4",2*i),seriesId=group,units=["kV/cm","mA"]))
        f="S6"+("c","d")[i]
        off=(6,5)[i]
        spectra.append(record(group+"-pfm",short+" · SS-PFM",f,"SS-PFM",term+" · single point",
            "Amplitude and phase were sampled at different biases. Amplitude is in arbitrary units as plotted in the paper. The workbook values are retained without physical calibration.",
            amplitude=series(wb,"Sup Fig. "+f,off,1),phase=series(wb,"Sup Fig. "+f,off+2,1),
            seriesId=group,units={"bias":"V","amplitude":"a.u.","phase":"°"}))
    pe.append(record("hzo-2023-a-in-plane","Type A · In-plane","S3","P–E","1.5 nm · MnO₂ termination · ~20 kHz",
        "In-plane measurement on an ultrathin film. Electrode spacing is around 5 µm.",points=series(wb,"Sup Fig. S3")))
    for i,a in enumerate(("a","b")):
        term=["MnO₂","LaSrO"][i]+" termination"
        group="hzo-2023-"+a
        for j,cycles in enumerate([0,10,1000,100000,10000000,1000000000]):
            c="Pristine" if not j else "10"+str(2*j-1).translate(str.maketrans("0123456789","⁰¹²³⁴⁵⁶⁷⁸⁹"))+" cycles"
            pe.append(record(group+f"-cycle-{cycles}",f"Type {a.upper()} · {c}","S5"+a,"P–E",
                f"8 nm · {term} · {c}",
                "Cycling series from the source workbook. These traces have a gap on the return to the starting field. Use the measured branches only.",
                points=series(wb,"Sup Fig. S5"+a,2*j),seriesId=group,cycles=cycles))
    wb.close()
    return pe,currents,spectra
def dma():
    doi="10.1038/s41467-023-38590-7"
    meta=dict(material="DMAGeI3",formula="DMAGeI3",source="Ding et al. · Source Data",
        year=2023,url=DMA_URL,originalUrl="https://doi.org/"+doi,doi=doi,
        citation="Ding et al., Nature Communications 14, 2863 (2023)",
        provenance="Author data",seriesId="dma-2023",**LICENSE)
    traces=[]; pv=[]
    def pairs(rows,offset):
        xy=[r[offset:offset+2] for r in rows if r[offset] not in [None,"--"]]
        return paired(*zip(*xy))
    with ZipFile(FILES/'dmage.zip') as z:
        wb=load_workbook(BytesIO(z.read('SourceData_Fig.2.xlsx')),data_only=True,read_only=True)
        rows=list(wb["Figure 2g"].values)
        for j,temp in enumerate((303,313,323,333,343,373)):
            assert str(temp) in rows[0][2*j+1]
            pts=pairs(rows[1:],2*j)
            assert len(pts)==251
            traces.append(dict(**meta,id=f"dma-{temp}k",title=f"Temperature series · {temp} K",figure="2g",method="P–E",
                conditions=f"{temp} K · c axis · ±5 kV/cm",points=pts,
                description="Fig. 2g. Sawyer–Tower measurement on a single crystal along the c axis. Peak measured polarization and spontaneous polarization are distinct quantities."))
        rows=list(wb["Figure 2h"].values)
        for j,freq in enumerate(("50 Hz","100 Hz","200 Hz","500 Hz","1 kHz","10 kHz","50 kHz","100 kHz")):
            assert freq in rows[0][2*j+1]
            pv.append(dict(**meta,id=f"dma-pv-{j}",title="Frequency series · "+freq,figure="2h",method="P–V",
                conditions=f"{freq} · c axis",points=pairs(rows[1:],2*j),units=["V","µC/cm²"],
                description="Fig. 2h. Voltage is given directly by the authors. No thickness conversion is applied."))
        wb.close()
        wb=load_workbook(BytesIO(z.read('SourceData_Fig.3.xlsx')),data_only=True,read_only=True)
        rows=list(wb["Sheet1"].values)[2:]
        spectrum=dict(**meta,id="dma-lateral-pfm",title="Lateral PFM",figure="3f",method="PFM",
            conditions="Single crystal · DC tip bias",amplitude=pairs(rows,0),phase=pairs(rows,3),
            units={"bias":"V","amplitude":"pm","phase":"°"},
            description="Fig. 3f. Lateral PFM of a bulk crystal. Repeated bias sweeps are retained in workbook order.")
        wb.close()
    return traces,pv,[spectrum]
def write(file, data):
    assert len(data)==len({r['id'] for r in data})
    (HERE/file).write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'),allow_nan=False)+'\n',encoding='utf-8')
if __name__=="__main__":
    check_files()
    sd=starrydata()
    h,cur,spec=hzo()
    traces=sd[:1]+h[:2]+sd[24:25]+sd[1:24]+sd[25:]+h[2:]
    dma_pe,dma_pv,dma_pfm=dma()
    traces.extend(dma_pe)
    write('voltage.json',dma_pv)
    spec.extend(dma_pfm)
    for t in traces:
        e,p=zip(*t['points'])
        assert min(e)<0<max(e) and min(p)<0<max(p)
        assert 1.85<sum(abs(a-b) for a,b in zip(e[1:],e))/(max(e)-min(e))<2.05
        t['units']=['kV/cm','µC/cm²']
    write("loops.json",traces)
    write("current.json",cur)
    write("spectra.json",spec)
    print(len(traces),sum(len(r['points']) for r in traces),len(cur),len(spec))
