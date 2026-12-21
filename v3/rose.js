
import * as T from './vendor/three.module.min.js';
import {makePaperRenderer} from './paper.js?v=16-ink';
import {decodePoseBytes} from './pose-codec.js?v=10';
import {INK_CELL,depthShadeGLSL,overviewInkStrength} from './ink-depth.js?v=16-ink';

const TEXW = 1024, WORDS = 32800, SEED_GLYPHS = 1136;
const disappearing = o=>o.kind==='seed'||o.name.includes('Emergence collar');
const seedShotAim = new T.Vector3(-.056,.020,-.045);
const kindID = {seed:0, stem:1, leaf:2, thorn:3, calyx:4, petal:5};
const P = Math.PI;
const wrapAngle = a=>Math.atan2(Math.sin(a),Math.cos(a));
const clamp = (x,l=0,h=1)=>Math.max(l,Math.min(h,x));
const ease = x=>{x=clamp(x);return x*x*(3-2*x)};
const random = seed=>()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/4294967296};
const quad = ()=>{const g=new T.InstancedBufferGeometry();g.setAttribute('position',new T.BufferAttribute(new Float32Array([-1,-1,0,1,-1,0,-1,1,0,1,1,0]),3));g.setIndex([0,1,2,2,1,3]);return g};

const vertexCommon = [
 'precision highp float; precision highp int;',
 'uniform highp sampler2D poses; uniform int rows; uniform int f0; uniform int f1; uniform float blendPose; uniform float timeline;',
 'uniform mat4 modelMatrix; uniform mat4 viewMatrix; uniform mat4 projectionMatrix; uniform vec3 cameraPosition;',
 'vec3 pt(int k,int f){return texelFetch(poses,ivec2(k%1024,k/1024+f*rows),0).xyz;}',
 'vec3 vertexAt(int k){return mix(pt(k,f0),pt(k,f1),blendPose);}',
 'vec3 surface(vec4 o,vec2 uv){vec2 m=clamp(uv,0.,1.)*(o.yz-1.); ivec2 k=ivec2(min(floor(m),o.yz-2.)); vec2 f=m-vec2(k); int i=int(o.x)+k.y*int(o.y)+k.x; int s=int(o.y); return mix(mix(vertexAt(i),vertexAt(i+1),f.x),mix(vertexAt(i+s),vertexAt(i+s+1),f.x),f.y);}',
].join('\n');

const inkVertex = vertexCommon + '\n' + [
 'in vec3 position; in vec4 organ; in vec4 anchor; in vec4 tile; in vec4 stage; in vec2 shade; out vec2 uvInk; out vec3 tone; out float appear; out float eyeDepth; flat out float partKind; uniform float chosen; uniform float lift; uniform float quiet;',
 'void main(){',
 ' vec2 q=anchor.xy; vec2 wh=anchor.zw; vec3 c=surface(organ,q); vec3 u=surface(organ,q+vec2(.004,0.))-surface(organ,q-vec2(.004,0.)); vec3 v=surface(organ,q+vec2(0.,.004))-surface(organ,q-vec2(0.,.004));',
 ' vec3 n=normalize(cross(u,v)+vec3(0.,0.,1e-12)); vec3 p=surface(organ,q+position.xy*wh); vec3 wn=normalize(mat3(modelMatrix)*n); vec3 wc=(modelMatrix*vec4(c,1.)).xyz;',
 ` float facing=dot(wn,normalize(cameraPosition-wc)); float front=sign(facing); float shy=abs(facing);
 vec3 lightN=wn*(2.*smoothstep(-.30,.30,facing)-1.);`,
 ' float xdir=sign((viewMatrix*modelMatrix*vec4(u,0.)).x); float ydir=sign((viewMatrix*modelMatrix*vec4(v,0.)).y);',
 ' vec2 soft=vec2(position.x*xdir,position.y*ydir); if(stage.w>.5)soft=vec2(soft.y,-soft.x); uvInk=tile.xy+(.5+.5*soft)*tile.zw;',
 ' float k=organ.w; vec3 rgb=vec3(.12,.34,.22); if(k==0.)rgb=vec3(.42,.18,.12); if(k==3.)rgb=vec3(.45,.27,.20);',
 ' if(k==1.)rgb=vec3(.13,.31,.21); if(k==2.)rgb=mix(vec3(.12,.35,.23),vec3(.23,.46,.28),stage.z); if(k==4.)rgb=vec3(.20,.36,.23);',
 ` float diffuse=clamp(.30+dot(lightN,normalize(vec3(-.63,-.54,1.2))),0.,1.);
 float bright=.75+.25*diffuse;
 if(k==5.){
   vec3 base=mix(vec3(.43,.045,.16),vec3(.71,.09,.25),shade.y);
   vec3 tip=mix(vec3(.65,.13,.29),vec3(.83,.27,.42),diffuse);
   rgb=mix(base,tip,shade.x*.38);
   bright=.79+.21*diffuse;
 }`,
 ' tone=rgb*bright; float fade=stage.y<500.?1.-smoothstep(119.,191.,timeline):1.; appear=fade*(k==0.?1.:smoothstep(stage.x-1.,stage.x+5.,timeline))*mix(.80,1.,shy)*(1.-quiet*.71); if(float(gl_InstanceID)==chosen)appear*=1.-lift;',
 ' p+=n*front*mix(.0020,.0013,float(k==0.)); vec4 qView=viewMatrix*modelMatrix*vec4(p,1.); eyeDepth=-qView.z; partKind=k; gl_Position=projectionMatrix*qView;',
 '}'
].join('\n');
const inkFragment = `
precision highp float; precision highp int;
uniform sampler2D ink,nearInk;
 uniform float overviewInk;
uniform vec2 screenPixels;
in vec2 uvInk; in vec3 tone; in float appear; in float eyeDepth; flat in float partKind;
out vec4 pixel;
`+depthShadeGLSL+`
void main(){
 float a=texture(ink,uvInk).a;
 if(a<.014||appear<.012)discard;
 ivec2 size=textureSize(nearInk,0);
 vec2 at=gl_FragCoord.xy/screenPixels*vec2(size)-.5;
 ivec2 cell=ivec2(floor(at));
 vec2 f=smoothstep(vec2(0.),vec2(1.),fract(at));
 float shade=0., petalShade=0.;
 for(int y=0;y<2;y++)for(int x=0;x<2;x++){
  ivec2 p=cell+ivec2(x,y);
  if(any(lessThan(p,ivec2(0)))||any(greaterThanEqual(p,size)))continue;
  vec4 sampleInk=texelFetch(nearInk,p,0);
  if(sampleInk.a<.5)continue;
  float n=(sampleInk.r+sampleInk.g/255.)*16.;
  float w=(x==0?1.-f.x:f.x)*(y==0?1.-f.y:f.y);
  float strength=w*depthShade(eyeDepth,n,0.);
  shade+=strength;petalShade+=strength*sampleInk.b;
 }
 shade=softContrast(shade);
 float tucked=partKind>0.&&partKind<5.?softContrast(petalShade):0.;
 float alpha=min(inkOpacity(shade,0.),inkOpacity(tucked,1.));
 vec3 rich=clamp(mix(vec3(dot(tone,vec3(.25,.62,.13))),tone,1.04)*1.04,0.,1.);
 vec3 recess=mix(vec3(dot(tone,vec3(.25,.62,.13))),tone,.86);
 vec3 color=mix(rich,recess,shade);
  // Recover thin front strokes at a distance without
  // bringing back recessed ink or green lettering behind the petals.
  float front=(1.-smoothstep(.04,.54,max(shade,tucked)))*overviewInk;
  float mask=smoothstep(mix(.072,.16,shade)-.025*front,.52,a);
  float foliage=float(partKind>0.&&partKind<5.);
  // Bring out small green strokes without lifting anything hidden by petals.
  mask=mix(mask,sqrt(mask),max(1.-shade,front)*mix(.52,.78,foliage));
  float stroke=min(1.,mask*(1.22+.35*front))*appear*alpha;
 if(stroke<.012)discard;
 pixel=vec4(color,stroke);
}
`;

const anchorVertex=vertexCommon+`
in vec4 organ; in vec4 anchor; in vec4 stage;
out float eyeDepth; flat out float isPetal;
uniform float chosen,lift;
void main(){
 vec3 p=surface(organ,anchor.xy);
 vec4 view=viewMatrix*modelMatrix*vec4(p,1.);
 eyeDepth=-view.z; isPetal=float(organ.w==5.);
 float age=smoothstep(stage.x-1.,stage.x+5.,timeline);
 float fade=stage.y<500.?1.-smoothstep(119.,191.,timeline):1.;
 if(organ.w==0.)age=1.;
 if(float(gl_VertexID)==chosen)age*=1.-lift;
 if(eyeDepth<.01||age*fade<.25){gl_Position=vec4(3.,3.,3.,1.);gl_PointSize=1.;return;}
 gl_Position=projectionMatrix*view;
 gl_PointSize=1.65;
}
`;
const anchorFragment=`
precision highp float;
in float eyeDepth; flat in float isPetal; out vec4 sampleInk;
void main(){
 if(length(gl_PointCoord-.5)>.55)discard;
 float z=clamp(eyeDepth/16.,0.,.9999);
 vec2 d=fract(z*vec2(1.,255.));d.x-=d.y/255.;
 sampleInk=vec4(d,isPetal,1.);
}
`;

// Small offscreen map of ink anchors. Its color/depth are never composited into
// the page: the final scene draws only alpha-masked letter strokes.
function makeInkField(renderer,U,style){
 const target=new T.WebGLRenderTarget(1,1,{minFilter:T.NearestFilter,magFilter:T.NearestFilter,depthBuffer:true,stencilBuffer:false});
 target.texture.generateMipmaps=false;
 const a=new T.BufferGeometry(),n=style.instanceCount;
 a.setAttribute('position',new T.BufferAttribute(new Float32Array(n*3),3));
 for(const key of ['organ','anchor','stage']){
  const src=style.getAttribute(key);
  a.setAttribute(key,new T.BufferAttribute(src.array,src.itemSize));
 }
 const scene=new T.Scene();
 const anchors=new T.Points(a,new T.RawShaderMaterial({
  uniforms:U,glslVersion:T.GLSL3,depthTest:true,depthWrite:true,transparent:false,
  vertexShader:anchorVertex,fragmentShader:anchorFragment
 }));
 anchors.frustumCulled=false;scene.add(anchors);
 U.nearInk.value=target.texture;
 return {
  resize(w,h){target.setSize(Math.max(1,Math.ceil(w/INK_CELL)),Math.max(1,Math.ceil(h/INK_CELL)));renderer.getDrawingBufferSize(U.screenPixels.value);},
  sample(group,camera){
   anchors.position.copy(group.position);anchors.quaternion.copy(group.quaternion);
   renderer.setRenderTarget(target);
   renderer.render(scene,camera);
   renderer.setRenderTarget(null);
  }
 };
}
export const inkShadersForTest=()=>[inkVertex,inkFragment,anchorVertex,anchorFragment];

function samplers(data, raw) {
 let {frames,count,unit}=data;
 const rows=Math.ceil(count/TEXW), step=TEXW*rows, float=new Float32Array(step*frames.length*4);
 for(let k=0;k<frames.length;k++){
  let to=k*step*4,from=k*count*3;
  for(let j=0;j<count;j++,to+=4,from+=3){float[to]=raw[from]*unit;float[to+1]=raw[from+1]*unit;float[to+2]=raw[from+2]*unit;}
 }
 const poses=new T.DataTexture(float,TEXW,rows*frames.length,T.RGBAFormat,T.FloatType);
 poses.minFilter=poses.magFilter=T.NearestFilter;poses.needsUpdate=true;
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
function geometry(d,atlas,point) {
 const g=quad(), O=[],A=[],C=[],S=[],L=[],candidates=[], totals={};
 const ran=random(14022027), things=d.objects.map((o,i)=>({...o,idx:i,...surfaceStats(o,point)}));
 const weights={petal:1.03,leaf:2.65,stem:3.95,calyx:2.05,thorn:2.4};
 const surfaces=things.filter(o=>o.kind!=='seed');
 const sum=surfaces.reduce((n,o)=>n+(o.weight=o.A**.79*(weights[o.kind]??1)),0);
 let remain=WORDS, phraseIx=0;
 const order=atlas.phrases.map((p,i)=>i);
 for(let i=order.length-1;i>0;i--){const j=Math.floor(ran()*(i+1));[order[i],order[j]]=[order[j],order[i]];}
 const add=(o,u,v,du,dv,q,lang,vertical)=>{
  const id=S.length/4; totals[o.kind]=(totals[o.kind]||0)+1;
  O.push(o.o,o.w,o.h,kindID[o.kind]); A.push(u,v,du,dv); C.push(...q.uv);
  const inkJitter=ran();S.push(o.on,disappearing(o)?191:o.off,inkJitter,+vertical);
  // Tip and curled sides are picked out with brighter *letters*, not a filled surface.
  const scallop=.028*Math.sin(9*u+o.idx*1.64);
  const rim=Math.max(ease((v-.53+scallop)/.45),.43*ease((Math.abs(2*u-1)-.52)/.46)*ease((v-.22)/.48));
  const mid=.46+.30*Math.sin(o.idx*2.151)+.19*inkJitter;
  L.push(rim,mid);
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
   for(let r=0,idx=0;r<nr;r++){
    const nc=Math.floor(target/nr)+(r<target%nr?1:0);if(!nc)continue;
    const v=(r+.5)/nr, skew=(r%2-.48)*.48;
    for(let j=0;j<nc;j++,idx++){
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
 for(const [name,a] of [['organ',O],['anchor',A],['tile',C],['stage',S]])g.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(a),4));
 g.setAttribute('shade',new T.InstancedBufferAttribute(new Float32Array(L),2));
 g.instanceCount=S.length/4;
 const glyphs=totals.seed||0, words=g.instanceCount-glyphs;
 if(words!==WORDS||glyphs!==SEED_GLYPHS)throw new Error('Phrase placement count does not match the generated geometry.');
 return {g,candidates,totals,words,glyphs};
}
function lookQ(position,target,up=new T.Vector3(0,0,1)){
 return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(position,target,up));
}
export const unpackPoses=async url=>{
 const r=await fetch(url);if(!r.ok)throw new Error('Animation asset missing');
 const b=await r.arrayBuffer();const h=new Uint8Array(b,0,2);
 if(h[0]!==31||h[1]!==139)return decodePoseBytes(b);
 if(!globalThis.DecompressionStream)throw new Error('This browser needs an update to open the 3D animation.');
 return decodePoseBytes(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
};
export async function makeRose(canvas,d,raw,atlas,inkMap,cb={}) {
 const ctx=new URLSearchParams(location.search).has('paper')?null:canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'high-performance'});
 let renderer=ctx?new T.WebGLRenderer({canvas,context:ctx,alpha:true,antialias:true}):null;
 const scene=new T.Scene(), group=new T.Group();scene.add(group);
 const cam=new T.PerspectiveCamera(34,1,.004,80);
 const {poses,rows,point}=samplers(d,raw);
 if(renderer && rows*d.frames.length>renderer.capabilities.maxTextureSize)throw new Error('This GPU cannot open the full flower.');
 inkMap.colorSpace=T.NoColorSpace;inkMap.minFilter=T.LinearMipmapLinearFilter;inkMap.magFilter=T.LinearFilter;inkMap.anisotropy=Math.min(12,renderer?.capabilities.getMaxAnisotropy()||1);inkMap.needsUpdate=true;
 const {g,candidates,totals,words,glyphs}=geometry(d,atlas,point);
 const U={poses:{value:poses},rows:{value:rows},f0:{value:0},f1:{value:0},blendPose:{value:0},timeline:{value:1},ink:{value:inkMap},chosen:{value:-1},lift:{value:0},quiet:{value:0},overviewInk:{value:0},nearInk:{value:null},screenPixels:{value:new T.Vector2(1,1)}};
 const field=renderer?makeInkField(renderer,U,g):null;
 // The visible scene has no surface meshes. The shader uses the ink field for soft contrast.
 const ink=new T.Mesh(g,new T.RawShaderMaterial({
  glslVersion:T.GLSL3,uniforms:U,side:T.DoubleSide,depthTest:false,depthWrite:false,
  transparent:true,forceSinglePass:true,vertexShader:inkVertex,fragmentShader:inkFragment
 }));
 ink.frustumCulled=false;ink.renderOrder=2;group.add(ink);
 const focusTex=inkMap.clone();focusTex.minFilter=T.LinearFilter;focusTex.magFilter=T.LinearFilter;focusTex.needsUpdate=true;
 const focusU={sharp:{value:0},ink:{value:focusTex},rect:{value:new T.Vector4()},opacity:{value:0},texel:{value:new T.Vector2(2/inkMap.image.width,2/inkMap.image.height)}};
 // A selected phrase owns its texture. Never re-upload a different
 // sized bitmap to the same WebGL storage, or switch it mid-lift.
 let activeFocusTexture=null;
 function bindFocus(tile,img=null){
  activeFocusTexture?.dispose();
  activeFocusTexture=null;
  if(img){
   if(field){
    const texture=new T.Texture(img);
    texture.minFilter=T.LinearMipmapLinearFilter;
    texture.magFilter=T.LinearFilter;
    texture.needsUpdate=true;
    activeFocusTexture=texture;
   }
   focusU.rect.value.set(0,0,1,1);
   focusU.texel.value.set(3/img.naturalWidth,3/img.naturalHeight);
  }else{
   focusU.rect.value.set(...tile.uv);
   focusU.texel.value.set(2/inkMap.image.width,2/inkMap.image.height);
  }
  focusU.ink.value=activeFocusTexture||focusTex;
  focusU.image=img;focusU.sharp.value=+!!img;
 }
 const focus=new T.Mesh(new T.PlaneGeometry(1,1),new T.ShaderMaterial({
  uniforms:focusU, transparent:true,depthTest:false,depthWrite:false, toneMapped:false,
  vertexShader:'varying vec2 p; void main(){p=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:`uniform sampler2D ink; uniform vec4 rect; uniform float opacity,sharp; uniform vec2 texel; varying vec2 p;
   void main(){
    vec2 k=rect.xy+p*rect.zw;
    float a=texture2D(ink,k).a;
    vec2 d=texel;
    float edge=max(max(texture2D(ink,k+vec2(d.x,0.)).a,texture2D(ink,k-vec2(d.x,0.)).a),max(texture2D(ink,k+vec2(0.,d.y)).a,texture2D(ink,k-vec2(0.,d.y)).a));
    float rim=.53*edge*(1.-a);
    float alpha=mix(max(a,.78*edge),a+rim,sharp)*opacity;
    if(alpha<.009) discard;
    vec3 original=mix(vec3(.96,.63,.64),vec3(.52,.063,.15),smoothstep(.04,.78,a));
    vec3 detail=mix(vec3(.91,.52,.57),vec3(.61,.105,.196),a/max(.001,a+rim));
    vec3 c=mix(original,detail,sharp);
    gl_FragColor=vec4(c,alpha);
   }`
 }));
 focus.renderOrder=10;focus.visible=false;scene.add(focus);
 if(!renderer)renderer=makePaperRenderer(canvas,d,raw,inkMap.image,g,U,focus,focusU,group,scene);
 renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.8));renderer.setClearColor(0xf4d8df,0);
 const target=new T.Vector3(.02,0,1.15),orbitAim=new T.Vector3();
 const topCaption=matchMedia('(max-width: 900px), (max-aspect-ratio: 6/5)');
 const desPos=new T.Vector3(),desQ=new T.Quaternion(),camLabel=new T.Vector3(),worldUp=new T.Vector3(0,0,1),flightPos=new T.Vector3(),flightAim=new T.Vector3(),flightUp=new T.Vector3(),rebaseQ=new T.Quaternion(),rebaseP=new T.Vector3();
 const vA=new T.Vector3(),vC=new T.Vector3();
 const seedCenter=seedShotAim.clone();
 const seedCam=new T.Vector3(.123,-.664,.194);
 const seedLook=new T.Vector3(seedCenter.x,seedCenter.y,seedCenter.z+.044);
 const spinCenter=()=>{group.position.copy(seedCenter).sub(vC.copy(seedCenter).applyQuaternion(group.quaternion));};
 const orbit={az:-.06,el:.48,zoom:1,pan:0}; const seed={az:0,pitch:0};
 const touchPointer=matchMedia('(pointer: coarse)');
 const opts={reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,inspect:new URLSearchParams(location.search).has('inspect')};
 let t=0,phase='seed',paused=false,mounted=true,readItem=null,readOn=false,nextAt=0,arrived=false,readQueue=[],activePointer=null,gesture=null,stamp=0,seedClock=0,currentWidth=0,currentHeight=0,readDelay=0,seedLock=null;
 let painted=false,cutToSeed=false,cutToOrbit=false,flight=null,lastPaint=null;
 const choosePool=new Map();
 for(const p of candidates){if(!choosePool.has(p.lang))choosePool.set(p.lang,[]);choosePool.get(p.lang).push(p);}
 function shuffle(){const a=[...choosePool.keys()];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
 readQueue=shuffle();
 function rsz(){
  let w=canvas.clientWidth,h=canvas.clientHeight;
  if(w&&h&&(w!==currentWidth||h!==currentHeight)){currentWidth=w;currentHeight=h;lastPaint=null;cam.aspect=w/h;renderer.setSize(w,h,false);field?.resize(w,h);cam.updateProjectionMatrix();}
 }
 function stagePose(frame){
  let i=Math.min(d.frames.length-2,Math.floor((frame-1)/6));
  if(d.frames[i]>frame)i=Math.max(0,i-1);
  const j=i+1,r=clamp((frame-d.frames[i])/(d.frames[j]-d.frames[i]));
  U.f0.value=i;U.f1.value=j;U.blendPose.value=r;U.timeline.value=frame;
  return [i,j,r];
 }
 function shot(i,j,r){
  const a=d.cam[i], b=d.cam[j];
  desPos.set(a[0],a[1],a[2]).lerp(vA.set(b[0],b[1],b[2]),r);
  desQ.set(a[3],a[4],a[5],a[6]).slerp(new T.Quaternion(b[3],b[4],b[5],b[6]),r);
  cam.fov=a[7]+(b[7]-a[7])*r;
 }
 function orbitFrame(){
  const compact=topCaption.matches;
  const headerRoom=compact?1-ease((orbit.zoom-1)/.7):0;
  const R=((cam.aspect<.62?5.70:5.17)+.55*headerRoom)/orbit.zoom;
  const aim=orbitAim.copy(target);aim.z+=.12*headerRoom+.64*ease((orbit.zoom-1)/3.65)+(orbit.pan||0);
  desPos.set(aim.x,aim.y-R*Math.cos(orbit.el),aim.z+R*Math.sin(orbit.el));
  desQ.copy(lookQ(desPos,aim));cam.fov=34;
 }
 function globe(){
  orbitFrame();
  group.rotation.set(0,0,-orbit.az);
  group.position.copy(target).sub(rebaseP.copy(target).applyQuaternion(group.quaternion));
 }
 function onSurface(p){
  const q=point(p.o,p.u,p.v,new T.Vector3());
  const u=point(p.o,p.u+.005,p.v,new T.Vector3()).sub(q);
  const v=point(p.o,p.u,p.v+.005,new T.Vector3()).sub(q);
  const n=u.clone().cross(v).normalize();
  const ext=new T.Vector3(q.x-.02,(q.y+.10),0).normalize();
  if(n.dot(ext)<0)n.negate();
  return {q,u,v,n,ext};
 }
 function select(lang=null){
  if(phase!=='bloom')return false;
  if(!readOn){
   // Move into model coordinates before clearing its rotation. This preserves
   // the exact start view even after a rapid 180°/360° drag.
   rebaseQ.copy(group.quaternion).invert();
   cam.position.sub(group.position).applyQuaternion(rebaseQ);
   cam.quaternion.premultiply(rebaseQ);
   group.position.set(0,0,0);group.rotation.set(0,0,0);
  }
  readOn=true;
  if(lang===null){if(!readQueue.length)readQueue=shuffle();lang=readQueue.shift();}
  else readQueue=readQueue.filter(x=>x!==lang);
  let pool=choosePool.get(lang);
  if(!pool||!pool.length)return false;
  const best=pool.map(p=>{const b=onSurface(p);return {p,b,score:b.q.clone().sub(new T.Vector3(.04,-.12,b.q.z)).length()+.30*b.n.dot(b.ext)+.18*(4-p.tier)+Math.random()*.16};}).sort((a,b)=>b.score-a.score)[0];
  const p=best.p,{q,u,n,ext}=best.b;
  const outward=n.clone().lerp(ext,.28).normalize();
  const nativeWidth=point(p.o,p.u+p.du,p.v,new T.Vector3()).distanceTo(point(p.o,p.u-p.du,p.v,new T.Vector3()));
  const width=Math.max(.047,Math.min(.094,nativeWidth*2.9));
  let tangent=u.normalize();
  if(tangent.dot(new T.Vector3(0,0,1).cross(outward))<0)tangent.negate();
  const worldUp=new T.Vector3(0,0,1);
  const nativeUp=outward.clone().cross(tangent).normalize();
  const up=worldUp.lerp(nativeUp,.20).normalize();
  readItem={p,q:q.clone().addScaledVector(outward,.0018),outward,up,width,nativeWidth,amount:0,started:false,detail:null,detailDone:false};
  const selection=readItem;
  if(matchMedia('(pointer: coarse)').matches){
   const img=new Image();
   img.decoding='async';
   img.onload=()=>{
    if(readItem!==selection||selection.started)return;
    selection.detail=img;selection.detailDone=true;
   };
   img.onerror=()=>{if(readItem===selection)selection.detailDone=true;};
   img.src=new URL('./assets/read/'+p.q.code+'.png',import.meta.url).href;
  }else selection.detailDone=true;
  focusU.opacity.value=0; U.chosen.value=p.id; U.lift.value=0;
  focus.visible=false;arrived=false;readDelay=0;nextAt=0;
  cb.read?.(p.q);return true;
 }
 function resetRead(){
  if(!readOn&&!readItem)return;
  readOn=false;readItem=null;focus.visible=false;activeFocusTexture?.dispose();activeFocusTexture=null;focusU.ink.value=focusTex;focusU.image=null;nextAt=0;U.chosen.value=-1;U.lift.value=0;cb.read?.(null);
 }
 function goHome(type, skip=false){
  if(type==='settling'&&phase!=='growing')return;
  if(type==='returning'&&phase!=='bloom')return;
  if(skip){
   // Skip enters at the authored final shot, not at the seed camera.
   shot(d.frames.length-2,d.frames.length-1,1);
   cam.position.copy(desPos);cam.quaternion.copy(desQ);
   group.position.set(0,0,0);group.rotation.set(0,0,0);
  }
  const reading=!!readItem;
  const range=reading?Math.max(.12,cam.position.distanceTo(readItem.q)):cam.position.distanceTo(target);
  const startAim=new T.Vector3(0,0,-1).applyQuaternion(cam.quaternion).multiplyScalar(range).add(cam.position);
  const radial=cam.position.clone().sub(target);
  flight={
   age:0,duration:opts.reduced?0:type==='settling'?1.32:reading?1.62:1.12,reading,
   z:cam.position.z,radius:Math.hypot(radial.x,radial.y),angle:Math.atan2(radial.x,-radial.y),startAim,
   up:new T.Vector3(0,1,0).applyQuaternion(cam.quaternion),
   fov:cam.fov,modelQ:group.quaternion.clone(),modelPos:group.position.clone(),
   focus:focus.visible?focusU.opacity.value:0,quiet:U.quiet.value
  };
  orbit.az=-.06;orbit.el=.48;orbit.zoom=1;orbit.pan=0;
  t=(d.frames.at(-1)-1)/24;paused=false;seedLock=null;
  readItem=null;readOn=false;nextAt=0;
  points.clear();activePointer=null;gesture=0;
  phase=type;cb.phase?.(type,{reading});
 }
 function followHome(dt){
  const s=flight,p=opts.reduced||!s.duration?1:clamp((s.age+=dt)/s.duration);
  // Smooth endpoint velocity and keep the camera on an exterior arc.
  const k=p*p*p*(p*(p*6-15)+10);
  globe();
  const endQ=group.quaternion.clone(),endPos=group.position.clone();
  group.quaternion.copy(s.modelQ).slerp(endQ,k);
  group.position.lerpVectors(s.modelPos,endPos,k);
  const radius=T.MathUtils.lerp(s.radius,Math.abs(desPos.y-target.y),k);
  const angle=s.angle*(1-k);
  flightPos.set(target.x+radius*Math.sin(angle),target.y-radius*Math.cos(angle),T.MathUtils.lerp(s.z,desPos.z,k));
  flightAim.lerpVectors(s.startAim,orbitAim,k);flightUp.copy(s.up).lerp(worldUp,k);
  if(flightUp.lengthSq()<.04)flightUp.copy(worldUp);
  cam.position.copy(flightPos);cam.quaternion.copy(lookQ(flightPos,flightAim,flightUp));cam.fov=T.MathUtils.lerp(s.fov,34,k);
  const fade=1-ease(p/.33);
  focusU.opacity.value=s.focus*fade;focus.visible=focusU.opacity.value>.009;
  U.lift.value=focusU.opacity.value;
  U.quiet.value=s.quiet*(1-ease(p/.73));
  cb.flight?.(p,phase,s.reading);
  return p>=1;
 }
 function land(){
  flight=null;focus.visible=false;focusU.opacity.value=0;U.chosen.value=-1;U.lift.value=0;U.quiet.value=0;
  activeFocusTexture?.dispose();activeFocusTexture=null;focusU.ink.value=focusTex;focusU.image=null;
  phase='bloom';cb.phase?.(phase);
 }
 function paint(now){
  if(!mounted)return;
  requestAnimationFrame(paint);
  const elapsed=stamp?Math.min(.30,(now-stamp)/1000):0;const dt=Math.min(.055,elapsed);stamp=now;rsz();
  if(phase==='seed'&&!opts.reduced&&!activePointer)seedClock+=dt;
  let takeoff=false,landed=false;
  if(phase==='growing'&&!paused){
   const finish=(d.frames.at(-1)-1)/24;
   t=Math.min(finish,t+elapsed);
   takeoff=t>=finish;
  }
  const frame=phase==='seed'||phase==='growing'?1+t*24:d.frames.at(-1);
  const [i,j,r]=stagePose(frame);
  if(flight){
   landed=followHome(elapsed);
  } else if(phase==='seed'){
   const ang=seed.az+(opts.reduced?0:seedClock*.46);
   group.rotation.set(seed.pitch*.63,.12,ang);
   spinCenter();
   desPos.copy(seedCam);cam.fov=33;
   desQ.copy(lookQ(desPos,seedLook));
  } else if(phase==='growing'){
   const k=seedLock?1-ease(t/.78):0;
   group.rotation.set((seedLock?.pitch||0)*k, .12*k, (seedLock?.az||0)*k); spinCenter();
   shot(i,j,r); if(k>0){cam.fov=cam.fov+(33-cam.fov)*k;desPos.lerp(seedCam,k);desQ.slerp(lookQ(seedCam,seedLook),k);}
  } else if(readItem){
   const {q,outward,up,width,nativeWidth}=readItem;
   const rise=width*.94,dist=rise+width/(2*Math.tan(T.MathUtils.degToRad(16.5))*Math.min(1,cam.aspect)*.57);
   const aim=camLabel.copy(q).addScaledVector(outward,rise);
   desPos.copy(q).addScaledVector(outward,dist);
   desQ.copy(lookQ(desPos,aim,up));cam.fov=33;
   const gap=cam.position.distanceTo(desPos); readDelay+=dt;
   if(!readItem.started && (gap<dist*.63||readDelay>1.23||opts.reduced)
      && (readItem.detailDone||readDelay>=.48)){
    bindFocus(readItem.p.q,readItem.detail);
    readItem.started=true;lastPaint=null;
   }
   if(readItem.started){
    readItem.amount=opts.reduced?1:clamp(readItem.amount+dt/.84);
    const pop=ease(readItem.amount),w=T.MathUtils.lerp(nativeWidth,width,pop);
    focus.visible=true;
    focus.position.copy(q).addScaledVector(outward,rise*pop);
    focus.quaternion.copy(lookQ(desPos,focus.position,up));
    focus.scale.set(w,w/readItem.p.q.ratio,1);
    focusU.opacity.value=ease(readItem.amount/.23);U.lift.value=focusU.opacity.value;
    if(!arrived&&pop>=1){arrived=true;nextAt=now+(opts.reduced?10000000:4400);}
   }
   if(nextAt&&now>nextAt)select();
  } else globe();
  if(!flight){
   const blend=opts.reduced||!painted||cutToSeed||cutToOrbit||(phase==='bloom'&&activePointer!==null&&!readItem)?1:1-Math.exp(-(phase==='growing'?18:readItem?5.9:5.6)*dt);
   cam.position.lerp(desPos,blend);
   cam.quaternion.slerp(desQ,blend);cutToSeed=false;cutToOrbit=false;
   U.quiet.value=T.MathUtils.lerp(U.quiet.value,readItem?1:0,opts.reduced?1:1-Math.exp(-5*dt));
   if(phase!=='bloom')U.quiet.value=0;
  }
  const overviewTarget=phase==='bloom'&&!readItem?overviewInkStrength(orbit.zoom,cam.aspect<.76&&touchPointer.matches):0;
  U.overviewInk.value=opts.reduced?overviewTarget:
   T.MathUtils.lerp(U.overviewInk.value,overviewTarget,1-Math.exp(-10*dt));
  // Static overview and paused growth should not repaint 33k glyphs each frame.
  const drawKey=[frame,cam.fov,...cam.position.toArray(),...cam.quaternion.toArray(),
   ...group.position.toArray(),...group.quaternion.toArray(),U.quiet.value,U.overviewInk.value,U.chosen.value,U.lift.value,Number(focus.visible),
   ...(focus.visible?[...focus.position.toArray(),...focus.quaternion.toArray(),focus.scale.x,focusU.opacity.value]:[])];
  if(landed||takeoff||!lastPaint||drawKey.length!==lastPaint.length||drawKey.some((n,i)=>Math.abs(n-lastPaint[i])>.00005)){
   cam.updateProjectionMatrix();field?.sample(group,cam);
   if(renderer.render(scene,cam,landed||takeoff)!==false)lastPaint=drawKey;
  }
  if(takeoff)goHome('settling');
  if(landed)land();
  if(opts.inspect){canvas.dataset.heading=group.rotation.z.toFixed(4);canvas.dataset.eye=cam.position.toArray().map(x=>x.toFixed(4)).join(',');canvas.dataset.readLanguages=String(choosePool.size);canvas.dataset.inkMode=field?'GPU':'Canvas';canvas.dataset.inkDepth=renderer.info.render.inkDepth?.join(',')??'';canvas.dataset.phrasePlacements=String(words);canvas.dataset.seedCharacters=String(glyphs);canvas.dataset.viewPhase=phase;canvas.dataset.poseFrame=frame.toFixed(1);canvas.dataset.flightProgress=flight?String(flight.age/Math.max(.001,flight.duration)):'1';}
  canvas.toggleAttribute('data-close-view',phase==='bloom'&&orbit.zoom>1.17);
  if(!painted){painted=true;cb.painted?.();}
 }
 function start(){if(phase!=='seed')return;resetRead();phase='growing';t=0;seedLock={az:seed.az+(opts.reduced?0:seedClock*.46),pitch:seed.pitch*.63};paused=false;cb.phase?.(phase);if(opts.reduced)goHome('settling',true);}
 function reset(){
  if(phase!=='bloom')return;resetRead();phase='seed';t=0;paused=false;cutToSeed=true;seed.az=0;seed.pitch=0;seedClock=0;
  cb.phase?.(phase);
 }
 const points=new Map();let readTap=null;
 function focusCorners(){
  return [[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]].map(([x,y])=>{
   const v=new T.Vector3(x*focus.scale.x,y*focus.scale.y,0).applyQuaternion(focus.quaternion).add(focus.position).project(cam);
   return [(v.x+1)*canvas.clientWidth*.5,(1-v.y)*canvas.clientHeight*.5];
  });
 }
 function onLiftedInk(x,y){
  if(!focus.visible)return false;
  const rect=canvas.getBoundingClientRect();
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for(const a of [-.5,.5])for(const b of [-.5,.5]){
   const v=new T.Vector3(a*focus.scale.x,b*focus.scale.y,0).applyQuaternion(focus.quaternion).add(focus.position).project(cam);
   if(v.z<-1||v.z>1)return false;
   const px=rect.left+(v.x+1)*rect.width*.5,py=rect.top+(1-v.y)*rect.height*.5;
   left=Math.min(left,px);right=Math.max(right,px);top=Math.min(top,py);bottom=Math.max(bottom,py);
  }
  return x>=left-9&&x<=right+9&&y>=top-9&&y<=bottom+9;
 }
 function distance(){const a=[...points.values()];return a.length>1?Math.hypot(a[0][0]-a[1][0],a[0][1]-a[1][1]):0;}
 function zoomBy(s){if(phase==='bloom'&&Number.isFinite(s)&&s>0){cutToOrbit=true;resetRead();orbit.zoom=clamp(orbit.zoom*s,1,5.2);}}
 const spin=(dx,dy)=>{
  if(!Number.isFinite(dx)||!Number.isFinite(dy))return;
  if(phase==='bloom'){cutToOrbit=true;resetRead();orbit.az=wrapAngle(orbit.az-dx*.0095);orbit.el=clamp(orbit.el+dy*.0062,-.27,1.42);}
  if(phase==='seed'){seed.az=wrapAngle(seed.az+dx*.014);seed.pitch=clamp(seed.pitch+dy*.010,-1.16,1.16);}
 };
 canvas.addEventListener('pointerdown',e=>{
  if(phase!=='seed'&&phase!=='bloom')return;
  if(readOn&&points.size===0&&e.button===0)readTap={id:e.pointerId,x:e.clientX,y:e.clientY};
  else readTap=null;
  canvas.setPointerCapture(e.pointerId);points.set(e.pointerId,[e.clientX,e.clientY]);activePointer=e.pointerId;gesture=distance();
 });
 canvas.addEventListener('pointermove',e=>{
  if(phase!=='seed'&&phase!=='bloom')return;
  const p=points.get(e.pointerId);if(!p)return;
  if(readTap?.id===e.pointerId){
   if(Math.hypot(e.clientX-readTap.x,e.clientY-readTap.y)<6)return;
   readTap=null;
  }
  points.set(e.pointerId,[e.clientX,e.clientY]);
  if(points.size>1){const d=distance();if(gesture>12&&d>12)zoomBy(clamp(d/gesture,.83,1.20));gesture=d;}
  else if(e.shiftKey&&phase==='bloom'){cutToOrbit=true;resetRead();orbit.pan=clamp(orbit.pan+(e.clientY-p[1])*.003/orbit.zoom,-1.04,.65);}
  else spin(e.clientX-p[0],e.clientY-p[1]);
 });
 for(const ev of ['pointercancel','pointerup','lostpointercapture'])canvas.addEventListener(ev,e=>{
  const dismiss=e.type==='pointerup'&&readTap?.id===e.pointerId&&readOn&&
   (cb.canDismissRead?.()??true)&&!onLiftedInk(e.clientX,e.clientY);
  if(readTap?.id===e.pointerId)readTap=null;
  points.delete(e.pointerId);activePointer=points.size?[...points.keys()][0]:null;gesture=distance();
  if(dismiss)goHome('returning');
 });
 canvas.addEventListener('wheel',e=>{if(phase!=='bloom')return;e.preventDefault();zoomBy(Math.exp(-e.deltaY*.0017));},{passive:false});
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();mounted=false;cb.failure?.('The 3D view lost its WebGL connection. Reload to try again.');});
 requestAnimationFrame(paint);
 return {start,reset,skip:()=>goHome('settling',true),select,overview:()=>goHome('returning'),zoomBy,spin,
  pause:()=>{if(phase!=='growing')return false;paused=!paused;return paused;},get phase(){return phase;},get reading(){return readOn;}, words,glyphs,
  readLanguages:[...choosePool.keys()],inspect:()=>({phase,t,read:readItem?.p.q.name,word:readItem?.p.q.phrase,onSurface:!!readItem,focusVisible:focus.visible,overviewInk:U.overviewInk.value,focusSource:focus.visible?(focusU.image?'detail':'atlas'):null,focusBounds:focus.visible?focusCorners():null,lift:readItem?.amount??0,seedOpacity:1-ease((U.timeline.value-119)/72),totals,words,glyphs,modelTurns:group.rotation.z,cam:[...cam.position.toArray()],scene:renderer.info.render}),
 };
}

