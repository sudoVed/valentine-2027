
import * as T from './vendor/three.module.min.js';
import {makePaperRenderer} from './paper.js?v=35-review';
import {decodePoseBytes} from './pose-codec.js?v=10';
import {overviewInkStrength} from './ink-depth.js?v=16-ink';

import {REPLAY_SECONDS,REPLAY_SEED_AT,REPLAY_LANGUAGES,phraseRoute,petalLayer,petalLaunch,stalkLaunch} from './replay-ink.js?v=32-clean';

import {SEED_FORM_SECONDS} from './seed-ink.js';

import {clamp,ease,random,makePoseTable,makeInkGeometry} from './ink-model.js?v=35-review';
import {makeInkField,makeInkMesh,makeReadMesh} from './ink-webgl.js';

const seedShotAim = new T.Vector3(-.056,.020,-.045);
const READ_INTERVAL_MS=4400;
const wrapAngle = a=>Math.atan2(Math.sin(a),Math.cos(a));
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
export function makeRose(canvas,d,raw,atlas,inkMap,cb={}) {
 const params=new URLSearchParams(location.search);
 const ctx=params.has('paper')?null:canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'high-performance'});
 let renderer=ctx?new T.WebGLRenderer({canvas,context:ctx,alpha:true,antialias:true}):null;
 const scene=new T.Scene(), group=new T.Group();scene.add(group);
 const cam=new T.PerspectiveCamera(34,1,.004,80);
 const {poses,rows,point}=makePoseTable(d,raw,{gpu:!!renderer});
 if(renderer && rows*d.frames.length>renderer.capabilities.maxTextureSize)throw new Error('This GPU cannot open the full flower.');
 inkMap.colorSpace=T.NoColorSpace;inkMap.minFilter=T.LinearMipmapLinearFilter;inkMap.magFilter=T.LinearFilter;inkMap.anisotropy=Math.min(12,renderer?.capabilities.getMaxAnisotropy()||1);inkMap.needsUpdate=true;
 const {g,candidates,totals,words,glyphs}=makeInkGeometry(d,atlas,point);
 const U={poses:{value:poses},rows:{value:rows},f0:{value:0},f1:{value:0},blendPose:{value:0},timeline:{value:1},ink:{value:inkMap},chosen:{value:-1},lift:{value:0},quiet:{value:0},overviewInk:{value:0},escapeT:{value:0},viewTan:{value:1},viewAspect:{value:1},replayAlpha:{value:1},seedForm:{value:1},nearInk:{value:null},screenPixels:{value:new T.Vector2(1,1)}};
 const field=renderer?makeInkField(renderer,U,g):null;
 if(field)group.add(makeInkMesh(g,U));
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
 const focus=makeReadMesh(focusU);scene.add(focus);
 if(!renderer)renderer=makePaperRenderer(canvas,d,raw,inkMap.image,g,U,focus,focusU,group);
 renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.8));renderer.setClearColor(0xf4d8df,0);
 const target=new T.Vector3(.02,0,1.15),orbitAim=new T.Vector3();
 const topCaption=matchMedia('(max-width: 900px), (max-aspect-ratio: 6/5)');
 const desPos=new T.Vector3(),desQ=new T.Quaternion(),camLabel=new T.Vector3(),worldUp=new T.Vector3(0,0,1),flightPos=new T.Vector3(),flightAim=new T.Vector3(),flightUp=new T.Vector3(),rebaseQ=new T.Quaternion(),rebaseP=new T.Vector3();
 const vA=new T.Vector3(),vC=new T.Vector3();
 const seedCenter=seedShotAim.clone();
 const seedCam=new T.Vector3(.123,-.664,.194);
 const seedLook=new T.Vector3(seedCenter.x,seedCenter.y,seedCenter.z+.044);
 const spinCenter=()=>{group.position.copy(seedCenter).sub(vC.copy(seedCenter).applyQuaternion(group.quaternion));};
 const home={az:-.06,el:.48,zoom:1,pan:0};
 const orbit={...home}; const seed={az:0,pitch:0};
 const touchPointer=matchMedia('(pointer: coarse)');
 const opts={reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,inspect:params.has('inspect')};
 let t=0,phase=opts.reduced?'seed':'forming',paused=false,mounted=true,readItem=null,nextAt=0,readQueue=[],activePointer=null,gesture=null,stamp=0,seedClock=0,currentWidth=0,currentHeight=0,readDelay=0,seedLock=null;
 let painted=false,cutToSeed=false,cutToOrbit=false,flight=null,rewind=null,formingAge=0,lastPaint=null;
 const choosePool=new Map();
 for(const p of candidates){if(!choosePool.has(p.lang))choosePool.set(p.lang,[]);choosePool.get(p.lang).push(p);}
 function shuffle(){const a=[...choosePool.keys()];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
 readQueue=shuffle();
 function rsz(){
  const w=canvas.clientWidth,h=canvas.clientHeight;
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
  desQ.copy(lookQ(desPos,aim));
 }
 function globe(){
  orbitFrame();
  group.rotation.set(0,0,-orbit.az);
  group.position.copy(target).sub(rebaseP.copy(target).applyQuaternion(group.quaternion));
 }
 function atOverview(){
  if(readItem||Math.abs(wrapAngle(orbit.az-home.az))>1e-5||Math.abs(orbit.el-home.el)>1e-5||Math.abs(orbit.zoom-home.zoom)>1e-5||Math.abs(orbit.pan-home.pan)>1e-5)return false;
  orbitFrame();
  return Math.abs(wrapAngle(group.rotation.z+home.az))<1e-5&&cam.position.distanceToSquared(desPos)<1e-6&&Math.abs(cam.quaternion.dot(desQ))>1-1e-7&&cam.fov===34;
 }
 const overviewStrength=zoom=>overviewInkStrength(zoom,cam.aspect<.76&&touchPointer.matches);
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
  if(lang===null){if(!readQueue.length)readQueue=shuffle();lang=readQueue.shift();}
  else readQueue=readQueue.filter(x=>x!==lang);
  const pool=choosePool.get(lang);
  if(!pool||!pool.length)return false;
  if(!readItem){
   // Move into model coordinates before clearing its rotation. This preserves
   // the exact start view even after a rapid 180°/360° drag.
   rebaseQ.copy(group.quaternion).invert();
   cam.position.sub(group.position).applyQuaternion(rebaseQ);
   cam.quaternion.premultiply(rebaseQ);
   group.position.set(0,0,0);group.rotation.set(0,0,0);
  }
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
  focus.visible=false;readDelay=0;nextAt=0;
  cb.read?.(p.q);return true;
 }
 function clearLift(){
  focus.visible=false;focusU.opacity.value=0;
  U.chosen.value=-1;U.lift.value=0;
  activeFocusTexture?.dispose();activeFocusTexture=null;
  focusU.ink.value=focusTex;focusU.image=null;
 }
 function resetRead(){
  if(!readItem)return;
  readItem=null;nextAt=0;
  clearLift();
  cb.read?.(null);
 }
 function goHome(type, {skip=false,onLand=null}={}){
  if(type==='settling'&&phase!=='growing')return;
  if(type==='returning'&&(phase!=='bloom'||atOverview()))return;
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
   age:0,duration:opts.reduced?0:type==='settling'?1.32:reading?1.62:1.12,onLand,
   z:cam.position.z,radius:Math.hypot(radial.x,radial.y),angle:Math.atan2(radial.x,-radial.y),startAim,
   up:new T.Vector3(0,1,0).applyQuaternion(cam.quaternion),
   fov:cam.fov,modelQ:group.quaternion.clone(),modelPos:group.position.clone(),
   focus:focus.visible?focusU.opacity.value:0,quiet:U.quiet.value,ink:U.overviewInk.value
  };
  Object.assign(orbit,home);
  t=(d.frames.at(-1)-1)/24;paused=false;seedLock=null;
  readItem=null;nextAt=0;
  clearPointers();
  phase=type;cb.phase?.(type,{willReplay:!!onLand});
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
  if(phase==='returning')U.overviewInk.value=T.MathUtils.lerp(s.ink,overviewStrength(home.zoom),k);
  cb.flight?.(p,phase);
  return p>=1;
 }
 function land(){
  const onLand=flight.onLand;
  flight=null;clearLift();U.quiet.value=0;
  if(onLand){onLand();return;}
  phase='bloom';cb.phase?.(phase);
 }

 function replay(){
  if(phase!=='bloom')return;
  if(opts.reduced){reset();return;}
  if(atOverview())beginReplay();
  else goHome('returning',{onLand:beginReplay});
 }
 function beginReplay(){
  rewind={age:0,eye:cam.position.clone(),q:cam.quaternion.clone(),fov:cam.fov,quiet:U.quiet.value,ink:U.overviewInk.value};
  group.updateMatrixWorld(true);orbitFrame();
  rewind.tracks=planReplay();
  clearPointers();
  phase='replaying';cb.phase?.(phase);
 }
 function planReplay(){
  const routeView=new T.Vector3(),baseRoute=new Float32Array(4);
  const routeAttr=g.getAttribute('escapeRoute'),routes=routeAttr.array;
  routes.fill(0);
  const invHome=new T.Matrix4().compose(desPos,desQ,new T.Vector3(1,1,1)).invert();
  const nearRim=candidates.flatMap(p=>{
   const {q,n}=onSurface(p);
   const world=group.localToWorld(q),facing=n.applyQuaternion(group.quaternion).dot(new T.Vector3().subVectors(desPos,world).normalize());
   routeView.copy(world).applyMatrix4(invHome);
   if(facing<.12||routeView.z>-.08)return [];
   return [{p,x:routeView.x,y:routeView.y,z:-routeView.z}];
  });
  const tracks=[],used=new Set(),rand=random(180223);
  const organ=g.getAttribute('organ').array,uv=g.getAttribute('anchor').array;
  const branchRoots=new Map(d.objects.filter(o=>o.name.endsWith('rachis')).map(o=>[o.name.split(' •')[0],point(o,.5,0).z]));
  const organInfo=new Map(d.objects.map(o=>{
   const center=point(o,.5,.5);
   const z=branchRoots.get(o.name.split(' •')[0])??center.z;
   const layer=o.kind==='petal'?petalLayer(o.name):0;
   const petal=Number(o.name.match(/petal (\d+)$/)?.[1]||1)-1;
   return [o.o,{o,center:center.applyMatrix4(group.matrixWorld).applyMatrix4(invHome),layer,petal,z}];
  }));
  let routed=0;
  const petals=[],foliage=[];
  const routeRanges=Array.from({length:9},()=>[Infinity,0]);
  for(let j=0;j<g.instanceCount;j++){
   const i=4*j,k=organ[i+3];if(k===0)continue;
   const {o,center,layer,petal,z}=organInfo.get(organ[i]);
   const height=k===5?z:point(o,uv[i],uv[i+1],routeView).z*.92+z*.08;
   phraseRoute(baseRoute,j,k,uv[i],uv[i+1],organ[i],center.x,center.y,layer,petal,height);
   routes.set(baseRoute,i);routed++;
   if(k===5){petals.push({i,layer,key:baseRoute[0]});continue;}
   foliage.push({i,key:baseRoute[0]});
  }
  petals.sort((a,b)=>a.key-b.key||a.i-b.i);
  for(let rank=0;rank<petals.length;rank++){
   const {i,layer}=petals[rank],start=petalLaunch(rank,petals.length);
   routes[i]=start;
   if(opts.inspect){const range=routeRanges[layer];range[0]=Math.min(range[0],start);range[1]=Math.max(range[1],start+routes[i+1]);}
  }
  foliage.sort((a,b)=>a.key-b.key||a.i-b.i);
  for(let rank=0;rank<foliage.length;rank++){
   const {i}=foliage[rank],start=stalkLaunch(rank,foliage.length);
   routes[i]=start;
   if(opts.inspect){const range=routeRanges[8];range[0]=Math.min(range[0],start);range[1]=Math.max(range[1],start+routes[i+1]);}
  }
  if(opts.inspect){
   canvas.dataset.routedPhrases=String(routed);
   canvas.dataset.replayOrder=routeRanges.map(range=>range.map(v=>v.toFixed(3)).join(':')).join(',');
  }
  const choose=(filter,ang)=>{
   const dx=Math.cos(ang),dy=Math.sin(ang);
   let best=null,rating=-Infinity;
   for(const w of nearRim){
    if(used.has(w.p.id)||!filter(w.p))continue;
    // Favor the petal lip on this side of the screen, alternating across the bloom.
    const score=(w.x*dx+(w.y-.65)*dy)*.82-w.z*.23+(w.p.v-.62)*1.75+rand()*.30;
    if(score>rating){rating=score;best=w;}
   }
   return best;
  };
  const place=(w,angle,hero)=>{
   if(!w)return;
   const i=4*w.p.id,start=routes[i],duration=hero?.146:routes[i+1];
   used.add(w.p.id);routes.set([start,duration,angle,+hero],i);
   if(opts.inspect)tracks.push({start,duration,hero,phrase:w.p.q.phrase});
  };
  // Fan out from the rose in waves. Travel favors the same side a phrase
  // peeled from, but the exit direction belongs to the camera, not the model.
  const directions=[3.35,.38,1.56,4.86,2.42,-.63,1.09,3.89];
  for(let wave=0;wave<12;wave++){
   const angle=directions[wave%directions.length];
   const ring=Math.min(7,Math.floor(wave*8/12));
   const code=REPLAY_LANGUAGES[wave%REPLAY_LANGUAGES.length];
   const lead=choose(p=>p.q.code===code&&organInfo.get(p.o.o).layer===ring,angle)||choose(p=>p.q.code===code,angle);
   place(lead,angle,true);
   for(let tail=0;tail<8&&lead;tail++){
    const follower=choose(p=>p.o===lead.p.o,angle);
    place(follower,angle+(rand()-.5)*.68,false);
   }
  }
  routeAttr.needsUpdate=true;field?.routesChanged();
  return tracks;
 }
 function unravel(p){
  U.escapeT.value=p<REPLAY_SEED_AT?p:0;
  if(opts.inspect){
   const active=rewind.tracks.filter(x=>p>=x.start&&p<x.start+x.duration);
   canvas.dataset.escapeCount=String(active.length);
   canvas.dataset.escapeHero=active.filter(x=>x.hero).map(x=>x.phrase).join(' / ');
  }
  U.replayAlpha.value=p<REPLAY_SEED_AT?1:0;
  U.overviewInk.value=rewind.ink*(1-ease((p-.026)/.09));
  if(p<REPLAY_SEED_AT){
   orbitFrame();
   const blend=ease(p/.092);
   cam.position.lerpVectors(rewind.eye,desPos,blend);
   cam.quaternion.copy(rewind.q).slerp(desQ,blend);
   cam.fov=T.MathUtils.lerp(rewind.fov,34,blend);
   U.quiet.value=rewind.quiet*(1-ease(p/.056));
  }else{
   U.quiet.value=0;U.chosen.value=-1;U.lift.value=0;focus.visible=false;
   group.rotation.set(0,.12,0);spinCenter();cam.position.copy(seedCam);cam.quaternion.copy(lookQ(seedCam,seedLook));cam.fov=33;
  }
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
  const replayP=rewind?Math.min(1,(rewind.age+=elapsed)/REPLAY_SECONDS):0;
  if(phase==='forming'){
   U.seedForm.value=Math.min(1,formingAge/SEED_FORM_SECONDS);
   formingAge+=elapsed;
  }
  const frame=rewind&&replayP>=REPLAY_SEED_AT?1:phase==='forming'||phase==='seed'||phase==='growing'?1+t*24:d.frames.at(-1);
  const [i,j,r]=stagePose(frame);
  if(rewind){
   unravel(replayP);
  } else if(flight){
   landed=followHome(elapsed);
  } else if(phase==='seed'||phase==='forming'){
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
    if(!opts.reduced&&pop>=1&&(!nextAt||cb.isLanguagePickerOpen?.()))nextAt=now+READ_INTERVAL_MS;
   }
   if(nextAt&&now>nextAt)select();
  } else {globe();cam.fov=34;}
  if(!flight&&!rewind){
   const blend=opts.reduced||!painted||cutToSeed||cutToOrbit||(phase==='bloom'&&activePointer!==null&&!readItem)?1:1-Math.exp(-(phase==='growing'?18:readItem?5.9:5.6)*dt);
   cam.position.lerp(desPos,blend);
   cam.quaternion.slerp(desQ,blend);cutToSeed=false;cutToOrbit=false;
   U.quiet.value=T.MathUtils.lerp(U.quiet.value,readItem?1:0,opts.reduced?1:1-Math.exp(-5*dt));
   if(phase!=='bloom')U.quiet.value=0;
  }
  if(!flight&&!rewind){
   const overviewTarget=phase==='bloom'&&!readItem?overviewStrength(orbit.zoom):0;
   U.overviewInk.value=opts.reduced?overviewTarget:
    T.MathUtils.lerp(U.overviewInk.value,overviewTarget,1-Math.exp(-10*dt));
  }
  // Static overview and paused growth should not repaint 33k glyphs each frame.
  const drawKey=[frame,cam.fov,...cam.position.toArray(),...cam.quaternion.toArray(),
   ...group.position.toArray(),...group.quaternion.toArray(),U.quiet.value,U.overviewInk.value,U.escapeT.value,U.replayAlpha.value,U.seedForm.value,U.chosen.value,U.lift.value,Number(focus.visible),
   ...(focus.visible?[...focus.position.toArray(),...focus.quaternion.toArray(),focus.scale.x,focusU.opacity.value]:[])];
  if(landed||takeoff||!lastPaint||drawKey.length!==lastPaint.length||drawKey.some((n,i)=>Math.abs(n-lastPaint[i])>.00005)){
   cam.updateProjectionMatrix();U.viewTan.value=Math.tan(T.MathUtils.degToRad(cam.fov/2));U.viewAspect.value=cam.aspect;field?.sample(group,cam);
   if(renderer.render(scene,cam,landed||takeoff)!==false)lastPaint=drawKey;
  }
  if(takeoff)goHome('settling');
  if(landed)land();
  if(rewind&&replayP>=REPLAY_SEED_AT){rewind=null;clearLift();reset();}
  if(opts.inspect){canvas.dataset.heading=group.rotation.z.toFixed(4);canvas.dataset.overviewInk=U.overviewInk.value.toFixed(4);canvas.dataset.eye=cam.position.toArray().map(x=>x.toFixed(4)).join(',');canvas.dataset.readLanguages=String(choosePool.size);canvas.dataset.inkMode=field?'GPU':'Canvas';canvas.dataset.inkDepth=renderer.info.render.inkDepth?.join(',')??'';canvas.dataset.phrasePlacements=String(words);canvas.dataset.seedCharacters=String(glyphs);canvas.dataset.viewPhase=phase;canvas.dataset.poseFrame=frame.toFixed(1);canvas.dataset.replayProgress=replayP.toFixed(3);canvas.dataset.seedFormation=U.seedForm.value.toFixed(3);canvas.dataset.flightProgress=flight?String(flight.age/Math.max(.001,flight.duration)):'1';}
  canvas.toggleAttribute('data-close-view',phase==='bloom'&&orbit.zoom>1.17);
  if(!painted){painted=true;cb.painted?.();}
  if(phase==='forming'&&U.seedForm.value>=1){phase='seed';cb.phase?.(phase);}
 }
 function start(){if(phase!=='seed')return;resetRead();phase='growing';t=0;seedLock={az:seed.az+(opts.reduced?0:seedClock*.46),pitch:seed.pitch*.63};paused=false;cb.phase?.(phase);if(opts.reduced)goHome('settling',{skip:true});}
 function reset(){
  if(phase!=='bloom'&&phase!=='replaying')return;resetRead();U.escapeT.value=0;U.replayAlpha.value=1;formingAge=0;U.seedForm.value=opts.reduced?1:0;phase=opts.reduced?'seed':'forming';t=0;paused=false;cutToSeed=true;seed.az=0;seed.pitch=0;seedClock=0;
  cb.phase?.(phase);
 }
 const points=new Map();let readTap=null;
 function clearPointers(){points.clear();activePointer=null;gesture=0;readTap=null;}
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
  if(readItem&&points.size===0&&e.button===0)readTap={id:e.pointerId,x:e.clientX,y:e.clientY};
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
  const dismiss=e.type==='pointerup'&&readTap?.id===e.pointerId&&readItem&&
   !cb.isLanguagePickerOpen?.()&&!onLiftedInk(e.clientX,e.clientY);
  if(readTap?.id===e.pointerId)readTap=null;
  points.delete(e.pointerId);activePointer=points.size?[...points.keys()][0]:null;gesture=distance();
  if(dismiss)goHome('returning');
 });
 canvas.addEventListener('wheel',e=>{if(phase!=='bloom')return;e.preventDefault();zoomBy(Math.exp(-e.deltaY*.0017));},{passive:false});
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();mounted=false;cb.failure?.('The 3D view lost its WebGL connection. Reload to try again.');});
 if(phase==='forming')U.seedForm.value=0;
 cb.phase?.(phase);
 requestAnimationFrame(paint);
 return {start,replay,skip:()=>goHome('settling',{skip:true}),select,overview:()=>goHome('returning'),zoomBy,spin,
  pause:()=>{if(phase!=='growing')return false;paused=!paused;return paused;},get phase(){return phase;}, words,glyphs,
  readLanguages:[...choosePool.keys()],inspect:()=>({phase,t,read:readItem?.p.q.name,word:readItem?.p.q.phrase,onSurface:!!readItem,focusVisible:focus.visible,overviewInk:U.overviewInk.value,focusSource:focus.visible?(focusU.image?'detail':'atlas'):null,focusBounds:focus.visible?focusCorners():null,lift:readItem?.amount??0,seedOpacity:1-ease((U.timeline.value-119)/72),totals,words,glyphs,modelTurns:group.rotation.z,cam:[...cam.position.toArray()],scene:renderer.info.render}),
 };
}

