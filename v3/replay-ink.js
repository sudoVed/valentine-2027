// A single unravel: every surface phrase peels away and exits the camera.
export const REPLAY_SECONDS=10.2;
export const REPLAY_SEED_AT=.895;
export function replayEase(p){p=Math.max(0,Math.min(1,p));return p*p*(3-2*p);}

const directions=[3.35,.38,1.56,4.86,2.42,-.63,1.09,3.89];
export const PETAL_DONE=.666;
export const STALK_START=.493;
export function petalLayer(name){
 if(name.startsWith('Rolled center'))return 7;
 const ring=Number(name.match(/^Tea corolla (\d+)/)?.[1]);
 if(ring>=1&&ring<=7)return ring-1;
 throw new Error('Unexpected petal: '+name);
}
const clampUnit=v=>Math.max(0,Math.min(1,v));
export function phraseRoute(out,id,kind,u,v,part,nativeX,nativeY,layer,petal,z){
 const a=(id*2791%8191)/8191,b=(id*1699%4093)/4093;
 const band=(part*853%2053)/2053;
 const berry=kind===5;
 // Peel from the lips inward. Adjacent petals overlap, and the first green
 // phrases lift while the last of the center is still crossing the frame.
 const start=berry?petalPeelKey(layer,petal,u,v,b):
  greenPeelKey(z,b);
 const base=Math.atan2(nativeY-.14,nativeX);
 const lane=directions[Math.floor((band+.11*a)%1*directions.length)];
 out[0]=start;
 out[1]=berry?.092+.027*a:.100+.017*a;
 out[2]=berry?base*.35+lane*.65+(b-.5)*.85:Math.atan2(-.62-.36*b,Math.max(-.63,Math.min(.63,nativeX*1.8))+(a-.5)*.92);
 out[3]=berry?0:-1;
 return out;
}
// Rank the entire bloom, so the release is a continuous peel, not one timer per ring.
export function petalPeelKey(layer,petal,u,v,variation){return layer*.68+(1-v)*1.04+.027*petal+.060*u+.095*variation;}
export function petalLaunch(rank,count){return .026+.492*(rank+.5)/Math.max(1,count);}
export function greenPeelKey(z,variation){return 1-clampUnit((z+.04)/1.87)+.012*(variation-.5);}
export function stalkLaunch(rank,count){return STALK_START+.278*(rank+.5)/Math.max(1,count);}
export const REPLAY_LANGUAGES=['eng','fra','spa','ita','por','deu','hin'];
// Each route ends well outside the frustum. Depth, bank and screen position
// are continuous; a phrase never switches to an overlay or a different tile.
export function escapeInk(out,x,y,depth,tan,aspect,start,duration,lane,hero,time){
 const t=Math.max(0,Math.min(1,(time-start)/duration));
 const detach=replayEase(t/.30);
 const angle=lane, dx=Math.cos(angle),dy=Math.sin(angle),norm=1/Math.max(Math.abs(dx),Math.abs(dy));
 const green=hero<0, close=hero>0;
 const move=green?t*t*(1.25-.25*t):t*t*(.52+.48*t);
 const curve=green?0:Math.sin(t*Math.PI)*(.24+.15*Math.sin(angle*3));
 const z=depth+((close?.68:green?1.23:.92)-depth)*replayEase(t/1.07);
 const hx=tan*aspect,sy=y/(depth*tan),sx=x/(depth*hx);
 out[0]=(sx+((dx*norm*1.68)-sx)*move-dy*curve)*z*hx;
 out[1]=(sy+((dy*norm*1.68)-sy)*move+dx*curve)*z*tan;
 out[2]=z;out[3]=detach;out[4]=green?0:(close?.43:1)*(detach*(.12+.61*Math.sin(angle*.75))+.54*Math.sin(t*Math.PI)*dx);
 out[5]=1+detach*.04;
 return out;
}
export const escapeGLSL=`
uniform float escapeT;
uniform float viewTan,viewAspect;
void flyInk(inout vec4 vertex,vec4 center,vec2 face,vec2 halfSize,vec4 route,out float flight){
 float t=clamp((escapeT-route.x)/max(.001,route.y),0.,1.);
 flight=smoothstep(0.,.30,t);
 float a=route.z,dx=cos(a),dy=sin(a),norm=1./max(abs(dx),abs(dy));
 bool green=route.w<0.,close=route.w>0.;
 float move=green?t*t*(1.25-.25*t):t*t*(.52+.48*t);
 float curve=green?0.:sin(t*3.14159265)*(.24+.15*sin(a*3.));
 float depth=-center.z,z=mix(depth,close?.68:green?1.23:.92,smoothstep(0.,1.07,t));
 vec2 fov=viewTan*vec2(viewAspect,1.);
 vec2 source=center.xy/(depth*fov);
 vec2 screen=mix(source,vec2(dx,dy)*norm*1.68,move)+vec2(-dy,dx)*curve;
 float aRoll=green?0.:(close?.43:1.)*(flight*(.12+.61*sin(a*.75))+.54*sin(t*3.14159265)*dx),c=cos(aRoll),s=sin(aRoll);
 vec2 local=mix(vertex.xy-center.xy,face*halfSize,flight);
 float magnify=1.+flight*.04;
 vertex.xy=screen*z*fov+mat2(c,s,-s,c)*local*magnify;
 vertex.z=-z+(vertex.z-center.z)*(1.-flight);
}
`;

