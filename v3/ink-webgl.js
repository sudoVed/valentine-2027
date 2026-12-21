import * as T from './vendor/three.module.min.js';
import {INK_CELL,depthShadeGLSL} from './ink-depth.js?v=16-ink';
import {escapeGLSL} from './replay-ink.js?v=32-clean';
import {seedFormGLSL} from './seed-ink.js';
const vertexCommon = [
 'precision highp float; precision highp int;',
 'uniform highp sampler2D poses; uniform int rows; uniform int f0; uniform int f1; uniform float blendPose; uniform float timeline;',
 'uniform mat4 modelMatrix; uniform mat4 viewMatrix; uniform mat4 projectionMatrix; uniform vec3 cameraPosition;',
 'vec3 pt(int k,int f){return texelFetch(poses,ivec2(k%1024,k/1024+f*rows),0).xyz;}',
 'vec3 vertexAt(int k){return mix(pt(k,f0),pt(k,f1),blendPose);}',
 'vec3 surface(vec4 o,vec2 uv){vec2 m=clamp(uv,0.,1.)*(o.yz-1.); ivec2 k=ivec2(min(floor(m),o.yz-2.)); vec2 f=m-vec2(k); int i=int(o.x)+k.y*int(o.y)+k.x; int s=int(o.y); return mix(mix(vertexAt(i),vertexAt(i+1),f.x),mix(vertexAt(i+s),vertexAt(i+s+1),f.x),f.y);}',
].join('\n');

const inkVertex = vertexCommon + '\n' + escapeGLSL + seedFormGLSL + '\n' + [
 'in vec3 position; in vec4 organ; in vec4 anchor; in vec4 tile; in vec4 stage; in vec2 shade; in vec4 escapeRoute; out float freeInk; out float heroInk; out vec2 uvInk; out vec3 tone; out float appear; out float eyeDepth; flat out float partKind; uniform float chosen; uniform float lift; uniform float quiet; uniform float replayAlpha;',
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
 ' p+=n*front*mix(.0020,.0013,float(k==0.)); vec4 qView=viewMatrix*modelMatrix*vec4(p,1.); freeInk=0.;heroInk=max(0.,escapeRoute.w); if(escapeT>0.&&escapeRoute.y>0.&&escapeT>=escapeRoute.x){float age=escapeT-escapeRoute.x; if(age>=escapeRoute.y){gl_Position=vec4(3.,3.,3.,1.);return;} vec4 centerView=viewMatrix*modelMatrix*vec4(c,1.); vec2 halfSize=vec2(length(u)*wh.x,length(v)*wh.y)/.008; flyInk(qView,centerView,soft,halfSize,escapeRoute,freeInk); } if(k==0.&&seedForm<1.){vec4 cView=viewMatrix*modelMatrix*vec4(c,1.);float seedAlpha;assembleSeed(qView,cView,gl_InstanceID,seedAlpha);appear*=seedAlpha;} appear*=replayAlpha; eyeDepth=-qView.z; partKind=k; gl_Position=projectionMatrix*qView;',
 '}'
].join('\n');
const inkFragment = `
precision highp float; precision highp int;
uniform sampler2D ink,nearInk;
 uniform float overviewInk;
uniform vec2 screenPixels; uniform float seedForm;
in float freeInk; in vec2 uvInk; in vec3 tone; in float appear; in float eyeDepth; flat in float partKind; in float heroInk;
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
 float stillLayered=(1.-freeInk)*(partKind==0.?smoothstep(.69,1.,seedForm):1.);
 shade=softContrast(shade)*stillLayered;
 float tucked=partKind>0.&&partKind<5.?softContrast(petalShade)*stillLayered:0.;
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
 stroke*=mix(1.,mix(.59,.79,heroInk),freeInk);
 if(stroke<.012)discard;
 pixel=vec4(color,stroke);
}
`;

const anchorVertex=vertexCommon+`
in vec4 organ; in vec4 anchor; in vec4 stage; in vec4 escapeRoute;
uniform float escapeT;
out float eyeDepth; flat out float isPetal;
uniform float chosen,lift;
void main(){
 if(escapeT>0.&&escapeRoute.y>0.&&escapeT>escapeRoute.x+.026){gl_Position=vec4(3.,3.,3.,1.);gl_PointSize=1.;return;}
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
export function makeInkField(renderer,U,style){
 const target=new T.WebGLRenderTarget(1,1,{minFilter:T.NearestFilter,magFilter:T.NearestFilter,depthBuffer:true,stencilBuffer:false});
 target.texture.generateMipmaps=false;
 const a=new T.BufferGeometry(),n=style.instanceCount;
 a.setAttribute('position',new T.BufferAttribute(new Float32Array(n*3),3));
 for(const key of ['organ','anchor','stage','escapeRoute']){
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
  routesChanged(){a.getAttribute('escapeRoute').needsUpdate=true;},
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

export function makeInkMesh(g,U){
 // The visible scene has no surface meshes. The shader uses the ink field for soft contrast.
 const ink=new T.Mesh(g,new T.RawShaderMaterial({
  glslVersion:T.GLSL3,uniforms:U,side:T.DoubleSide,depthTest:false,depthWrite:false,
  transparent:true,forceSinglePass:true,vertexShader:inkVertex,fragmentShader:inkFragment
 }));
 ink.frustumCulled=false;ink.renderOrder=2;return ink;
}
export function makeReadMesh(focusU){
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
 focus.renderOrder=10;focus.visible=false;return focus;
}
