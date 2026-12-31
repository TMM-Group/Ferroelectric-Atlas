// Rebuild from the pinned Zenodo-deposited MATLAB v5 file. Requires Node 22+.
import {readFileSync, mkdirSync, writeFileSync} from 'node:fs';
import {deflateSync, inflateSync, crc32} from 'node:zlib';
import {createHash} from 'node:crypto';
import {strict as assert} from 'node:assert';

const f = readFileSync(process.argv[2] || 'Data.mat');
const hash = b => createHash('sha256').update(b).digest('hex');
const sha256 = '3fa59fe0b7a7881ac7d42b1f36c1f90aef6755fd634e4b576f81f59fedeccd34';
assert.equal(hash(f),sha256,'Use the unmodified Data.mat in Zenodo 1482091');
mkdirSync('dist',{recursive:true});

const ag = 'https://github.com/jagar2/Revealing-Ferroelectric-Switching-Character-Using-Deep-Recurrent-Neural-Networks';
const rev = '7c4a86f8b6b18a0eda53d2bcbd44ad29ef03aaf9';
const data = {
  material:'PbZr₀.₂Ti₀.₈O₃', thicknessNm:400, substrate:'NdScO₃ (110)',
  source:'J. C. Agar et al. (2018), Zenodo, v0.2',
  title:'Revealing Ferroelectric Switching Character Using Deep Recurrent Neural Networks',
  doi:'10.5281/zenodo.1482091', sourceUrl:'https://doi.org/10.5281/zenodo.1482091',
  paperUrl:'https://doi.org/10.1038/s41467-019-12750-0',
  license:'CC BY 4.0', licenseUrl:'https://creativecommons.org/licenses/by/4.0/',
  originalFile:ag.replace('github.com','raw.githubusercontent.com')+'/'+rev+'/Raw_Data/Data.mat',sha256,
  scaleReference:ag+'/blob/'+rev+'/codes/viz/plot.py',
  notes:'These data describe one experimental material system. The static scans and spectroscopy grid are not registered to one another.',
  images:[]
};
const scans = [
  ['mixed-phase','Vertical phase','vert_phase_mixed'],
  ['mixed-amplitude','Vertical amplitude','Vert_Amp_mixed'],
  ['mixed-topography','Topography','topo_mixed'],
  ['mixed-lateral-phase','Lateral phase','lateral_phase_mixed'],
  ['mixed-lateral-amplitude','Lateral amplitude','lateral_amp_mixed'],
  ['before-phase','Phase before switching','PhaseOriginal'],
  ['before-amplitude','Amplitude before switching','AmpOriginal'],
  ['before-topography','Topography before switching','HeightOriginal'],
  ['after-phase','Phase after switching','PhaseFinal'],
  ['after-amplitude','Amplitude after switching','AmpFinal'],
  ['after-topography','Topography after switching','HeightFinal']
];

// Only the compressed real double-precision arrays of this verified file are needed.
const wanted = new Set(scans.map(s => s[2]).concat(['Voltagedata_mixed','Loopdata_mixed']));
const fields = new Map();
for(let p=128; p<f.length;) {
  assert.equal(f.readUInt32LE(p),15);
  const end=p+8+f.readUInt32LE(p+4);
  const b=inflateSync(f.subarray(p+8,end)); p=end;
  assert.equal(b.readUInt32LE(0),14);
  const nDim=b.readUInt32LE(28)/4;
  const dims=Array.from({length:nDim},(_,i)=>b.readUInt32LE(32+4*i));
  const head=32+Math.ceil(nDim/2)*8;
  if(b.readUInt32LE(head)!==1)continue;
  const len=b.readUInt32LE(head+4);
  const name=b.toString('ascii',head+8,head+8+len);
  if(!wanted.has(name))continue;
  const off=head+8+Math.ceil(len/8)*8;
  assert.equal(b.readUInt32LE(off),9);
  const count=dims.reduce((a,d)=>a*d,1);
  assert.equal(b.readUInt32LE(off+4),count*8);
  const a=new Float64Array(count);
  for(let i=0;i<count;i++)a[i]=b.readDoubleLE(off+8+i*8);
  fields.set(name,{a,dims});
}
assert.equal(fields.size,wanted.size);
function u32(n) {const b=Buffer.alloc(4); b.writeUInt32BE(n);return b}
function chunk(tag,body) {
  const d=Buffer.concat([Buffer.from(tag),body]);
  return Buffer.concat([u32(body.length),d,u32(crc32(d))]);
}
function png(w,h,bytes) {
  const header=Buffer.concat([u32(w),u32(h),Buffer.from([8,0,0,0,0])]);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),chunk('IDAT',deflateSync(bytes,{level:9})),chunk('IEND',Buffer.alloc(0))]);
}
for(const [id,title,variable] of scans) {
  const {a,dims:[width,height]}=fields.get(variable);
  const group=id.split('-')[0],channel=id.split('-').at(-1);
  const [unit,scale,method]={
    phase:['°',1,'Phase retained in degrees, with the original wrap.'],
    topography:['nm',1e9,'Heights converted from metres to nm.'],
    amplitude:['a.u.',1e11,'Amplitude in relative units, one unit equals 10⁻¹¹ in the source matrix.']
  }[channel];
  let min=Infinity,max=-Infinity;
  for(const value of a) {
    assert(Number.isFinite(value));
    min=Math.min(min,value*scale); max=Math.max(max,value*scale);
  }
  // Authors' display convention, equivalent to flipud(M.T).
  const rows=Buffer.alloc((width+1)*height);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++) {
    const v=a[x+width*(height-1-y)]*scale;
    rows[y*(width+1)+x+1]=Math.round(255*(v-min)/(max-min));
  }
  const file=id+'.png',encoded=png(width,height,rows);
  writeFileSync('dist/'+file,encoded);
  data.images.push({id,file,title,group,channel,width,height,widthNm:2000,min,max,unit,variable,scale,
    processing:method+' Transposed and vertically flipped as in the authors’ plots, then linearly mapped to 8-bit grayscale using the full data range.',
    sha256:hash(encoded)});
}
const {a:values,dims}=fields.get('Loopdata_mixed');
assert.deepEqual(dims,[60,60,96]);
const voltage=Array.from(fields.get('Voltagedata_mixed').a);
assert.equal(voltage.length,96);
const [height,width,frames]=dims;
const bin=Buffer.alloc(values.length*4);
let min=Infinity,max=-Infinity,missing=0;
for(let y=0;y<height;y++)for(let x=0;x<width;x++)for(let t=0;t<frames;t++){
  const v=Math.fround(values[y+height*(x+width*t)]);
  const ok=Number.isFinite(v);
  if(ok){min=Math.min(min,v);max=Math.max(max,v)}else missing++;
  bin.writeFloatLE(ok?v:NaN,4*((y*width+x)*frames+t));
}
assert.equal(missing,3);
data.spectra={
  id:'beps',file:'beps.f32',title:'Local piezoresponse',width,height,widthNm:2000,
  frames,voltage,unit:'a.u.',min,max,missing,voltageUnit:'V', variable:'Loopdata_mixed',
  voltageVariable:'Voltagedata_mixed',encoding:'float32 little-endian [y, x, step], NaN for missing data',
  processing:'Source switching spectra in native grid order and voltage sequence. Converted to float32 without smoothing, interpolation, or baseline subtraction.',
  sha256:hash(bin)
};
writeFileSync('dist/'+data.spectra.file,bin);
writeFileSync('dist/index.json',JSON.stringify(data,null,2)+'\n');
console.table(data.images.map(({id,width,unit,min,max})=>({id,width,unit,min,max})));
console.log('BEPS',dims,min,max,missing);
