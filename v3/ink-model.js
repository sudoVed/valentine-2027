import * as T from './vendor/three.module.min.js';

const TEXW = 1024, WORDS = 32800, SEED_GLYPHS = 1136;
const disappearing = o=>o.kind==='seed'||o.name.includes('Emergence collar');
const kindID = {seed:0, stem:1, leaf:2, thorn:3, calyx:4, petal:5};
export const clamp = (x,l=0,h=1)=>Math.max(l,Math.min(h,x));
export const ease = x=>{x=clamp(x);return x*x*(3-2*x)};
export const random = seed=>()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/4294967296};
const quad = ()=>{const g=new T.InstancedBufferGeometry();g.setAttribute('position',new T.BufferAttribute(new Float32Array([-1,-1,0,1,-1,0,-1,1,0,1,1,0]),3));g.setIndex([0,1,2,2,1,3]);return g};

export function makePoseTable(data, raw, {gpu=true}={}) {
 const {frames,count,unit}=data;
 const rows=Math.ceil(count/TEXW);
 let poses=null;
 if(gpu){
  const step=TEXW*rows,float=new Float32Array(step*frames.length*4);
  for(let k=0;k<frames.length;k++){
   let to=k*step*4,from=k*count*3;
   for(let j=0;j<count;j++,to+=4,from+=3){float[to]=raw[from]*unit;float[to+1]=raw[from+1]*unit;float[to+2]=raw[from+2]*unit;}
  }
  poses=new T.DataTexture(float,TEXW,rows*frames.length,T.RGBAFormat,T.FloatType);
  poses.minFilter=poses.magFilter=T.NearestFilter;poses.needsUpdate=true;
 }
 function point(o,u,v,out=new T.Vector3()){
  const x=clamp(u)*(o.w-1), y=clamp(v)*(o.h-1), i=Math.min(Math.floor(x),o.w-2),j=Math.min(Math.floor(y),o.h-2);
  const fx=x-i, fy=y-j,k=((frames.length-1)*count+o.o+j*o.w+i)*3, st=o.w*3;
  for(let d=0;d<3;d++){
   const a=raw[k+d]+(raw[k+3+d]-raw[k+d])*fx;
   const b=raw[k+st+d]+(raw[k+st+3+d]-raw[k+st+d])*fx;
   out.setComponent(d,(a+(b-a)*fy)*unit);
  }
  return out;
 }
 return {poses,rows,point};
}
function surfaceStats(m,point){
 let A=0,wu=0,hv=0;
 const p=new T.Vector3(),q=new T.Vector3(),r=new T.Vector3();
 for(let i=0;i<7;i++) for(let j=0;j<7;j++){
  const u=i/7,v=j/7;
  point(m,u,v,p);point(m,u+1/7,v,q).sub(p);point(m,u,v+1/7,r).sub(p);
  wu+=q.length();hv+=r.length();A+=q.cross(r).length();
 }
 return {A:Math.max(A,.0001),wu:wu/7,hv:hv/7};
}
export function makeInkGeometry(d,atlas,point) {
 const g=quad(), organs=[],anchors=[],tiles=[],stages=[],shades=[],candidates=[],totals={};
 const ran=random(14022027), things=d.objects.map((o,i)=>({...o,idx:i,...surfaceStats(o,point)}));
 const weights={petal:1.03,leaf:2.65,stem:3.95,calyx:2.05,thorn:2.4};
 const surfaces=things.filter(o=>o.kind!=='seed');
 const sum=surfaces.reduce((n,o)=>n+(o.weight=o.A**.79*(weights[o.kind]??1)),0);
 let remain=WORDS, phraseIx=0;
 const order=atlas.phrases.map((p,i)=>i);
 for(let i=order.length-1;i>0;i--){const j=Math.floor(ran()*(i+1));[order[i],order[j]]=[order[j],order[i]];}
 const add=(o,u,v,du,dv,q,lang,vertical)=>{
  const id=stages.length/4; totals[o.kind]=(totals[o.kind]||0)+1;
  organs.push(o.o,o.w,o.h,kindID[o.kind]); anchors.push(u,v,du,dv); tiles.push(...q.uv);
  const inkJitter=ran();stages.push(o.on,disappearing(o)?191:o.off,inkJitter,+vertical);
  // Tip and curled sides are picked out with brighter *letters*, not a filled surface.
  const scallop=.028*Math.sin(9*u+o.idx*1.64);
  const rim=Math.max(ease((v-.53+scallop)/.45),.43*ease((Math.abs(2*u-1)-.52)/.46)*ease((v-.22)/.48));
  const mid=.46+.30*Math.sin(o.idx*2.151)+.19*inkJitter;
  shades.push(rim,mid);
  if(o.kind==='petal' && u>.16 && u<.84 && v>.59 && v<.88) {
   const tier=Number(o.name.match(/(\d+)\s*•/)?.[1])||2;
   if(tier<=3){const p={o,u,v,du,dv,q,lang,tier,id}; candidates.push(p);}
  }
 };
 for(let k=0;k<things.length;k++){
   const o=things[k], seed=o.kind==='seed';
   let target=seed?SEED_GLYPHS:(o===surfaces.at(-1)?remain:Math.floor(WORDS*o.weight/sum));
   if(!seed)remain-=target;
   if(target===0)continue;
   const vertical=o.kind==='stem'&&!disappearing(o);
   const approx=seed?.87:vertical?.27:3.05;
   const nr=Math.max(1,Math.round(Math.sqrt(target*approx*o.hv/Math.max(o.wu,.01))));
   const p0=new T.Vector3(),p1=new T.Vector3(),p2=new T.Vector3();
   for(let r=0;r<nr;r++){
    const nc=Math.floor(target/nr)+(r<target%nr?1:0);if(!nc)continue;
    const v=(r+.5)/nr, skew=(r%2-.48)*.48;
    for(let j=0;j<nc;j++){
     const u=clamp((j+.5+skew)/nc,.0009,.9991);
     const lang=seed?-1:order[phraseIx++%order.length];
     const q=seed?atlas.glyphs[Math.floor(ran()*atlas.glyphs.length)]:atlas.phrases[lang];
     point(o,u,v,p0);
     const su=Math.max(.008,point(o,Math.min(.9999,u+.008),v,p1).distanceTo(p0)/.008);
     const sv=Math.max(.008,point(o,u,Math.min(.9999,v+.008),p2).distanceTo(p0)/.008);
     const ratio=vertical?1/q.ratio:q.ratio;
     const half=Math.min(.495/nc*su/ratio,.51/nr*sv);
     const scale=seed?1.45:o.kind==='petal'?1.13:1.34;
     const du=Math.min(.50/nc,half*ratio/su)*scale;
     const dv=Math.min(.52/nr,half/sv)*scale;
     add(o,u,v,du,dv,q,lang,vertical);
    }
   }
 }
 for(const [name,a] of [['organ',organs],['anchor',anchors],['tile',tiles],['stage',stages]])g.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(a),4));
 g.setAttribute('shade',new T.InstancedBufferAttribute(new Float32Array(shades),2));
 g.instanceCount=stages.length/4;
 g.setAttribute('escapeRoute',new T.InstancedBufferAttribute(new Float32Array(g.instanceCount*4),4).setUsage(T.DynamicDrawUsage));
 const glyphs=totals.seed||0, words=g.instanceCount-glyphs;
 if(words!==WORDS||glyphs!==SEED_GLYPHS)throw new Error('Phrase placement count does not match the generated geometry.');
 return {g,candidates,totals,words,glyphs};
}
