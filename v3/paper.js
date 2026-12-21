
import * as T from './vendor/three.module.min.js';
import {INK_CELL,depthShade,inkOpacity,inkBlend,softContrast} from './ink-depth.js?v=16-ink';

import {escapeInk} from './replay-ink.js?v=32-clean';
import {seedMotion} from './seed-ink.js';

// Same baked surfaces and phrase anchors as WebGL. Browser-safe renderer for
// devices that don't provide a WebGL context (including the QA browser).
export function makePaperRenderer(canvas,d,raw,ink,g,U,focus,focusU,group){
 const ctx=canvas.getContext('2d',{alpha:true,desynchronized:true});
 if(!ctx)throw new Error('No supported canvas renderer');
 const bank=['#642b21','#234d37','#205838','#693f30','#335640','#a51b47','#356c47',
  '#66112e','#851337','#9d1843','#ad204a','#b92c53','#c84465','#d26177'];
 const ratio=.36;
 const smooth=(x)=>{const v=Math.max(0,Math.min(1,x));return v*v*(3-2*v);};
 const focusTile=document.createElement('canvas');let tileKey='';
 const inkTints=bank.map(c=>{
  const e=document.createElement('canvas');e.width=ink.width*ratio;e.height=ink.height*ratio;
  const p=e.getContext('2d');p.drawImage(ink,0,0,e.width,e.height);p.globalCompositeOperation='source-in';p.fillStyle=c;p.fillRect(0,0,e.width,e.height);return e;
 });
 const N=d.count,X=new Float32Array(N),Y=new Float32Array(N),Z=new Float32Array(N);
 const org=g.getAttribute('organ').array,an=g.getAttribute('anchor').array,tx=g.getAttribute('tile').array,st=g.getAttribute('stage').array,sh=g.getAttribute('shade').array;
 const ww=new Int32Array(g.instanceCount),kk=new Int32Array(g.instanceCount),su=new Float32Array(g.instanceCount),sv=new Float32Array(g.instanceCount),rects=new Float32Array(g.instanceCount*4);
 for(let j=0;j<g.instanceCount;j++){
  const i=j*4,w=org[i+1],h=org[i+2],x=an[i]*(w-1),y=an[i+1]*(h-1),k=Math.min(w-2,Math.floor(x)),l=Math.min(h-2,Math.floor(y));
  kk[j]=org[i]+l*w+k;ww[j]=w;su[j]=x-k;sv[j]=y-l;
  rects[i]=tx[i]*ink.width*ratio;rects[i+1]=(1-tx[i+1]-tx[i+3])*ink.height*ratio;rects[i+2]=tx[i+2]*ink.width*ratio;rects[i+3]=tx[i+3]*ink.height*ratio;
 }
 // Nearest actual *letter* in each screen cell, used only to shade distant
 // lettering. There is no paint/depth buffer for petals, stem, leaves or seed.
 const NWORDS=g.instanceCount, freeInk=new Float32Array(NWORDS), sample=new Float32Array(8*NWORDS), samples=new Int32Array(NWORDS);
 const tileSize=INK_CELL;
 const seedShift=new Float32Array(6),screenShift=new Float32Array(6),routes=g.getAttribute('escapeRoute').array; let W=1,H=1,DPR=1,last=0,drawn=0,TW=1,TH=1,near=new Float32Array(1),nearestKind=new Uint8Array(1);
 const M=new T.Matrix4(),pv=new T.Vector3(),pu=new T.Vector3(),pd=new T.Vector3();
 function dimensions(w,h){
  W=w;H=h;canvas.width=Math.round(w*DPR);canvas.height=Math.round(h*DPR);
  TW=Math.ceil(w/tileSize);TH=Math.ceil(h/tileSize);near=new Float32Array(TW*TH);nearestKind=new Uint8Array(TW*TH);
 }
 const renderer={
  setPixelRatio(v){DPR=Math.min(v,1.35);},setClearColor(){},setSize:dimensions,info:{render:{fallback:'projected phrase quads'}},
  render(_s,cam,force=false){
   const now=performance.now();if(!force&&now-last<31&&drawn)return false;last=now;
   group.updateMatrixWorld(true);cam.updateMatrixWorld(true);focus.updateMatrixWorld(true);
   M.multiplyMatrices(cam.matrixWorldInverse,group.matrixWorld);const m=M.elements;
   const k0=d.count*3*U.f0.value,k1=d.count*3*U.f1.value,f=U.blendPose.value,unit=d.unit;
   const scale=H*.5/Math.tan(cam.fov*Math.PI/360);
   for(let i=0,k=0;i<N;i++,k+=3){
    const x=(raw[k0+k]+(raw[k1+k]-raw[k0+k])*f)*unit,
          y=(raw[k0+k+1]+(raw[k1+k+1]-raw[k0+k+1])*f)*unit,
          z=(raw[k0+k+2]+(raw[k1+k+2]-raw[k0+k+2])*f)*unit;
    const vz=-(m[2]*x+m[6]*y+m[10]*z+m[14]);
    Z[i]=vz;
    const q=scale/Math.max(.005,vz);
    X[i]=W*.5+(m[0]*x+m[4]*y+m[8]*z+m[12])*q;
    Y[i]=H*.5-(m[1]*x+m[5]*y+m[9]*z+m[13])*q;
   }
   const frame=U.timeline.value, replayAlpha=U.replayAlpha.value,escapeT=U.escapeT.value,seedForm=U.seedForm.value;
   ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,canvas.width,canvas.height);ctx.imageSmoothingEnabled=true;
   let drawnNow=0, prevAlpha=-1,count=0;near.fill(Infinity);
   const nearCount=[0,0,0,0,0,0],farCount=[0,0,0,0,0,0];
   for(let j=0;j<g.instanceCount;j++){
    const i=4*j;
    if(frame<st[i]-1||frame>st[i+1]+2)continue;
    const a=kk[j],b=a+1,c=a+ww[j],e=c+1,u=su[j],v=sv[j];
    let px=((1-u)*X[a]+u*X[b])*(1-v)+((1-u)*X[c]+u*X[e])*v;
    let py=((1-u)*Y[a]+u*Y[b])*(1-v)+((1-u)*Y[c]+u*Y[e])*v;
    let pz=((1-u)*Z[a]+u*Z[b])*(1-v)+((1-u)*Z[c]+u*Z[e])*v;
    if(pz<.01)continue;
    const k=org[i+3];
    const fw=an[i+2]*2*(org[i+1]-1),fh=an[i+3]*2*(org[i+2]-1);
    let ux=((X[b]-X[a])*(1-v)+(X[e]-X[c])*v)*fw,uy=((Y[b]-Y[a])*(1-v)+(Y[e]-Y[c])*v)*fw;
    let vx=((X[c]-X[a])*(1-u)+(X[e]-X[b])*u)*fh,vy=((Y[c]-Y[a])*(1-u)+(Y[e]-Y[b])*u)*fh;
    if(ux<0){ux=-ux;uy=-uy;} if(vy<0){vx=-vx;vy=-vy;}
    let free=0,formingAlpha=1;
    if(k===0&&seedForm<1){
     const [dx,dy,dz,roll,size,visible]=seedMotion(seedShift,j,seedForm,pz,U.viewTan.value,U.viewAspect.value,(px-W*.5)*pz/scale,(H*.5-py)*pz/scale);
     if(visible<.012)continue;
     const zNew=pz-dz,q=scale/zNew;
     px=W*.5+(px-W*.5)*pz/zNew+dx*q;py=H*.5+(py-H*.5)*pz/zNew-dy*q;
     const f=size*pz/zNew,c0=Math.cos(roll)*f,s0=-Math.sin(roll)*f;
     [ux,uy]=[c0*ux-s0*uy,s0*ux+c0*uy];[vx,vy]=[c0*vx-s0*vy,s0*vx+c0*vy];
     pz=zNew;formingAlpha=visible;
    }else if(escapeT>0&&routes[i+1]>0&&escapeT>=routes[i]){
     if(escapeT-routes[i]>=routes[i+1])continue;
     const [x,y,newDepth,blend,roll,size]=escapeInk(screenShift,(px-W*.5)*pz/scale,(H*.5-py)*pz/scale,pz,U.viewTan.value,U.viewAspect.value,routes[i],routes[i+1],routes[i+2],routes[i+3],escapeT);
     px=W*.5+x*scale/newDepth;py=H*.5-y*scale/newDepth;
     const width=Math.hypot(ux,uy),height=Math.max(.46,Math.hypot(vx,vy));
     const qs=size*pz/newDepth;
     const c0=Math.cos(roll)*qs,s0=-Math.sin(roll)*qs;
     ux+=(width-ux)*blend;uy*=1-blend;vx*=1-blend;vy+=(height-vy)*blend;
     [ux,uy]=[c0*ux-s0*uy,s0*ux+c0*uy];[vx,vy]=[c0*vx-s0*vy,s0*vx+c0*vy];pz=newDepth;free=blend;
    }
    if(px< -15||py< -15||px>W+15||py>H+15)continue;
    if(Math.abs(ux*vy-uy*vx)<(k===0?.012:.044))continue;
    let alpha=k===0?.94:smooth((frame-st[i]+1)/6)*.84;
    if(st[i+1]<500)alpha*=1-smooth((frame-119)/72);
    if(j===U.chosen.value)alpha*=1-U.lift.value;
    alpha*=formingAlpha*(1-U.quiet.value*.71)*replayAlpha*(1-free*(routes[i+3]>0?.21:.41));
    if(alpha<.012)continue;
    const sampleAt=j*8;
    sample[sampleAt]=px;sample[sampleAt+1]=py;sample[sampleAt+2]=ux;sample[sampleAt+3]=uy;
    sample[sampleAt+4]=vx;sample[sampleAt+5]=vy;sample[sampleAt+6]=pz;sample[sampleAt+7]=alpha; freeInk[j]=free;
    samples[count++]=j;
    const ix=Math.floor(px/tileSize),iy=Math.floor(py/tileSize);
    if(free<.1&&alpha>.16&&ix>=0&&ix<TW&&iy>=0&&iy<TH&&pz<near[iy*TW+ix]){const j=iy*TW+ix;near[j]=pz;nearestKind[j]=k;}
   }
   for(let a=0;a<count;a++){
    const j=samples[a],i=j*4,m=j*8;
    const px=sample[m],py=sample[m+1],ux=sample[m+2],uy=sample[m+3],vx=sample[m+4],vy=sample[m+5],pz=sample[m+6];
    let alpha=sample[m+7];
    const k=org[i+3],xAt=px/tileSize-.5,yAt=py/tileSize-.5;
    const ix=Math.floor(xAt),iy=Math.floor(yAt),fx=inkBlend(xAt-ix),fy=inkBlend(yAt-iy);
    let shade=0,hiddenByPetal=0;
    for(let j=0;j<2;j++)for(let i=0;i<2;i++){
      const sx=ix+i,sy=iy+j;
      if(sx<0||sx>=TW||sy<0||sy>=TH)continue;
      const cell=sy*TW+sx,n=near[cell];
      if(n>=pz)continue;
      const weight=depthShade(pz,n)*(i?fx:1-fx)*(j?fy:1-fy);
      shade+=weight;
      if(k>0&&k<5&&nearestKind[cell]===5)hiddenByPetal+=weight;
    }
    shade=softContrast(shade)*(1-freeInk[j])*(k===0?smooth((seedForm-.69)/.31):1);
    const tucked=softContrast(hiddenByPetal)*(1-freeInk[j]);
    alpha*=Math.min(inkOpacity(shade,false),inkOpacity(tucked,true));
    const front=(1-smooth((Math.max(shade,tucked)-.04)/.50))*U.overviewInk.value;
    const added=(1-Math.max(shade,tucked))*(k>0&&k<5?.15:.12);
    alpha*=1+added+(k>0&&k<5?.40:.32)*front;
    alpha=Math.min(alpha,sample[m+7]/(k===0?.94:.84));
    if(shade>.55)farCount[k]++;else nearCount[k]++;
    if(alpha<.013)continue;
    if(alpha!==prevAlpha){ctx.globalAlpha=alpha;prevAlpha=alpha;}
    const left=(px-(ux+vx)*.5)*DPR,top=(py-(uy+vy)*.5)*DPR;
    if(st[i+3]>.5)ctx.setTransform(-vx*DPR,-vy*DPR,ux*DPR,uy*DPR,left+vx*DPR,top+vy*DPR);
    else ctx.setTransform(ux*DPR,uy*DPR,vx*DPR,vy*DPR,left,top);
    // Each letter keeps its base ink while orbiting; depth only changes
    // its opacity continuously, not its palette slot.
    const tint=k===5?7+Math.min(6,Math.floor(1.65+sh[2*j+1]*2.2+sh[2*j]*1.65)):k===2&&st[i+2]>.55?6:k;
    ctx.drawImage(inkTints[tint],rects[i],rects[i+1],rects[i+2],rects[i+3],0,0,1,1);
    drawnNow++;
   }
   if(focus.visible){
    pv.copy(focus.position).project(cam);
    pu.set(1,0,0).applyQuaternion(focus.quaternion).multiplyScalar(focus.scale.x*.5).add(focus.position).project(cam);
    pd.set(0,-1,0).applyQuaternion(focus.quaternion).multiplyScalar(focus.scale.y*.5).add(focus.position).project(cam);
    const cx=(pv.x+1)*W*.5,cy=(1-pv.y)*H*.5,ux=(pu.x-pv.x)*W,uy=(pv.y-pu.y)*H,vx=(pd.x-pv.x)*W,vy=(pv.y-pd.y)*H;
    const q=focusU.rect.value;
    const detail=focusU.image;
    const key=detail||q.toArray().join(',');
    if(key!==tileKey){
     tileKey=key;
     const sx=Math.round(q.x*ink.width),sy=Math.round((1-q.y-q.w)*ink.height),w=detail?.naturalWidth||Math.round(q.z*ink.width),h=detail?.naturalHeight||Math.round(q.w*ink.height);
     focusTile.width=w;focusTile.height=h;
     const fc=focusTile.getContext('2d'),glyph=document.createElement('canvas');
     glyph.width=w;glyph.height=h;
     const gc=glyph.getContext('2d');
     if(detail)gc.drawImage(detail,0,0);
     else gc.drawImage(ink,sx,sy,w,h,0,0,w,h);
     const outline=detail?[[-3,0],[3,0],[0,-3],[0,3]]:[[-2,0],[2,0],[0,-2],[0,2],[-1,-1],[1,1],[-1,1],[1,-1]];
     for(const [x,y] of outline)fc.drawImage(glyph,x,y);
     fc.globalCompositeOperation='source-in';fc.fillStyle=detail?'rgba(232,146,159,.53)':'#f0a9b3';fc.fillRect(0,0,w,h);
     gc.globalCompositeOperation='source-in';gc.fillStyle='#841a34';gc.fillRect(0,0,w,h);
     fc.globalCompositeOperation='source-over';fc.drawImage(glyph,0,0);
    }
    ctx.globalAlpha=focusU.opacity.value;ctx.setTransform(ux*DPR,uy*DPR,vx*DPR,vy*DPR,(cx-(ux+vx)*.5)*DPR,(cy-(uy+vy)*.5)*DPR);
    if(detail)ctx.imageSmoothingQuality='high';ctx.drawImage(focusTile,0,0,1,1);if(detail)ctx.imageSmoothingQuality='low';
   }
   ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;
   drawn=drawnNow;renderer.info.render.calls=1;renderer.info.render.words=drawnNow;renderer.info.render.inkDepth=nearCount.flatMap((n,i)=>[n,farCount[i]]);
  }
 };
 return renderer;
}

