// Move each existing character from beyond a screen edge to its own seed anchor.
export const SEED_FORM_SECONDS=2.65;
const clamp=p=>Math.max(0,Math.min(1,p));
const mix=(a,b,p)=>a+(b-a)*p;
const smooth=p=>{p=clamp(p);return p*p*(3-2*p);};
const fract=n=>n-Math.floor(n);
const jitter=(id,s)=>fract((Math.imul(id+219,s)>>>0)/4294967296);
export function seedMotion(out,id,p,depth,tan,aspect,x=0,y=0){
 const a=jitter(id,1597334677),b=jitter(id,3812015801),c=jitter(id,2798796415),d=jitter(id,1234567891);
 const edge=Math.floor(a*4),side=edge<2?-1:1,vertical=edge%2===1;
 const reach=side*(1.13+.33*c),across=(b-.5)*2.1;
 const sx=vertical?across:reach,sy=vertical?reach:across;
 const delay=.40*d*d+.045*b, finish=.64+.36*a;
 const t=clamp((p-delay)/(finish-delay));
 const flow=t*t*(3-2*t), r=1-flow;
 const fX=depth*tan*aspect,fY=depth*tan, tx=x/fX,ty=y/fY;
 const curl=(c-.5)*.75, lean=(d-.5)*.56;
 // Each path has a different bend and drift speed; nothing rotates as a group.
 const bx=mix(sx,tx,.20)+(vertical?curl:lean),by=mix(sy,ty,.20)+(vertical?lean:curl);
 const cx=mix(sx,tx,.73)+(vertical?-.50*lean:.54*curl),cy=mix(sy,ty,.73)+(vertical?.54*curl:-.50*lean);
 const nx=r*r*r*sx+3*r*r*flow*bx+3*r*flow*flow*cx+flow*flow*flow*tx;
 const ny=r*r*r*sy+3*r*r*flow*by+3*r*flow*flow*cy+flow*flow*flow*ty;
 const deltaZ=r*(b-.49)*depth*.23;
 out[0]=nx*(depth-deltaZ)*tan*aspect-x;
 out[1]=ny*(depth-deltaZ)*tan-y;
 out[2]=deltaZ;
 out[3]=r*((b-.5)*1.5+.45*Math.sin(t*6+c*7));
 out[4]=1+r*(.18+.19*c);
 out[5]=smooth((p-delay+.04)/.09);
 return out;
}
export const seedFormGLSL=`
uniform float seedForm;
float seedJitter(int id,uint s){return float(uint(id+219)*s)*(1./4294967296.);}
void assembleSeed(inout vec4 vertex,vec4 center,int id,out float opacity){
 float a=seedJitter(id,1597334677u),b=seedJitter(id,3812015801u),c=seedJitter(id,2798796415u),d=seedJitter(id,1234567891u);
 int edge=int(floor(a*4.));float side=edge<2?-1.:1.;bool vertical=edge%2==1;
 float reach=side*(1.13+.33*c),across=(b-.5)*2.1;
 vec2 start=vertical?vec2(across,reach):vec2(reach,across);
 float delay=.40*d*d+.045*b,finish=.64+.36*a;
 float t=clamp((seedForm-delay)/(finish-delay),0.,1.);
 float flow=t*t*(3.-2.*t),r=1.-flow,depth=-center.z;
 vec2 fov=viewTan*vec2(viewAspect,1.),target=center.xy/(depth*fov);
 float curl=(c-.5)*.75,lean=(d-.5)*.56;
 vec2 b1=mix(start,target,.20)+(vertical?vec2(curl,lean):vec2(lean,curl));
 vec2 b2=mix(start,target,.73)+(vertical?vec2(-.50*lean,.54*curl):vec2(.54*curl,-.50*lean));
 vec2 screen=r*r*r*start+3.*r*r*flow*b1+3.*r*flow*flow*b2+flow*flow*flow*target;
 float dz=r*(b-.49)*depth*.23,roll=r*((b-.5)*1.5+.45*sin(t*6.+c*7.));
 float cr=cos(roll),sr=sin(roll);
 vertex.xy=screen*(depth-dz)*fov+mat2(cr,sr,-sr,cr)*(vertex.xy-center.xy)*(1.+r*(.18+.19*c));
 vertex.z+=dz;
 opacity=smoothstep(0.,.09,seedForm-delay+.04);
}
`;
