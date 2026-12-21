import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {decodePoseBytes} from '../v3/pose-codec.js';
const p='v3/assets/';
const motion=JSON.parse(readFileSync(p+'plant.json','utf8'));
const ink=JSON.parse(readFileSync(p+'ink.json','utf8'));
const zipped=readFileSync(p+'poses.bin.gz');
const inflated=gunzipSync(zipped);
const poseCopy=Uint8Array.from(inflated).buffer;
const data=decodePoseBytes(poseCopy);
assert(zipped.length<1450000,'lossless poses should stay light');
assert.equal(createHash('sha256').update(Buffer.from(data.buffer,data.byteOffset,data.byteLength)).digest('hex'),'a40707891b8646e491f1d2d71126206aec3202e03c994b142a4adb51cc757a43','every coordinate matches original Blender poses');
assert.equal(data.byteLength, motion.count*motion.frames.length*6);
assert.equal(motion.frames[0],1);assert.equal(motion.frames.at(-1),384);
assert.equal(motion.objects.filter(o=>o.kind==='petal').length,42);
assert.equal(motion.objects.filter(o=>o.kind==='seed').length,1);
assert(motion.objects.some(o=>o.name.includes('Emergence collar')));
assert.equal(ink.phrases.length,149);
assert.equal(new Set(ink.phrases.map(x=>x.code)).size,149);
assert.equal(new Set(ink.phrases.map(x=>x.phrase)).size,146);
assert.equal(readFileSync('v3/phrases.tsv','utf8').trimEnd().split('\n').length,150);
assert(ink.phrases.some(o=>o.name==='Tamil'&&o.phrase.includes('கா')));
assert(ink.phrases.some(o=>o.rtl&&o.name==='Arabic'));
assert(ink.phrases.every(p=>p.uv.every(n=>Number.isFinite(n))&&p.ratio>0));
assert.equal(readFileSync(p+'ink.png')[25],6,'atlas PNG must encode RGBA');
const pngSize=b=>[b.readUInt32BE(16),b.readUInt32BE(20)];
const [inkW,inkH]=pngSize(readFileSync(p+'ink.png'));
for(const e of ink.phrases){
 assert.deepEqual(pngSize(readFileSync(p+'read/'+e.code+'.png')),
  [Math.round(e.uv[2]*inkW)*3,Math.round(e.uv[3]*inkH)*3],
  e.name+' close-up must use a 3x mask with the original aspect ratio');
}
console.log('Verified all 149 full-resolution Read masks.');


const sound=readFileSync(p+'germination.mp3');
assert(sound.length>10000);
assert(sound.subarray(0,3).toString()==='ID3'||(sound[0]===0xff&&(sound[1]&0xe0)===0xe0));
const html=readFileSync('v3/index.html','utf8');
assert(/id="bloom-tools"[^>]*hidden/.test(html));
assert(html.includes('<title>When Words Are Enough</title>'));
assert(/<audio id="score"[^>]+germination.mp3"/.test(html));
assert(!/<progress|Drag to turn|SoundCloud|id="credits"|class="monogram"|id="zoom"/i.test(html));
const footer=html.match(/<footer class="controls">([\s\S]*?)<\/footer>/)?.[1]||'';
assert(/id="reader"[\s\S]*id="language"[\s\S]*id="bloom-tools"/.test(footer),'Read label flows above the controls even on two rows');
const css=readFileSync('v3/style.css','utf8');
assert(!/\.reader\s*\{[^}]*(?:position:\s*(?:absolute|fixed)|bottom:)/.test(css),'Read label has no fixed bottom offset');
assert(!/:hover\s*\{/.test(css.replace(/^@media\(hover:hover\).*$/m,'')),'hover styles must stay inside the pointer media query');
assert(/@media\(hover:hover\) and \(pointer:fine\)\{button:hover\{[^}]*\}\.primary:hover/.test(css),'button hover excludes touch input');
assert(/button:active/.test(css),'touch press has momentary feedback');
console.log('Verified Read label layout and touch-safe button style rules.');
const ui=readFileSync('v3/app.js','utf8');
assert(ui.includes('stopScore();playScore();app.start();'));
assert(ui.includes("if(paused)score.pause();else playScore();"));
const app=readFileSync('v3/rose.js','utf8');
const model=readFileSync('v3/ink-model.js','utf8');
const webgl=readFileSync('v3/ink-webgl.js','utf8');
assert(model.includes('WORDS = 32800')&&app.includes("if(phase!=='bloom')return false"));
assert(app.includes('seedOpacity:1-ease((U.timeline.value-119)/72)'));
assert(app.includes('addScaledVector(outward,rise*pop)'));
assert(app.includes('group.add(makeInkMesh(g,U))'));
assert(app.includes('group.rotation.set(0,0,-orbit.az)'));
assert(app.includes('orbit.az=wrapAngle(orbit.az-dx*.0095)'));
assert(!/depthFrag|depthVertex|colorWrite|group.add\(shell/.test(webgl),'WebGL contains no solid depth masks');
const paper=readFileSync('v3/paper.js','utf8');
assert(!/ctx\.fillRect|depth\[|depth\.fill/.test(paper),'Canvas contains no solid color or depth masks');
assert(paper.includes("'#841a34'"));
console.log('Verified Blender poses, 149 phrase entries with 146 unique strings, ink-only renderers, stable model rotation, and one-click audio.');
const {depthShade,inkOpacity,inkBlend,softContrast}=await import('../v3/ink-depth.js');
for(const z of [.20,1,5]){
 assert.equal(depthShade(z,z),0,'front ink is not dimmed');
 assert.equal(depthShade(z,z+.2),0,'ink behind you cannot dim you');
 assert(depthShade(z,z-.03,0)>=depthShade(z,z-.03,1),'adjacent tiles shade less than direct overlap');
 assert(depthShade(z,z-.16)>.95,'clearly rearward ink recedes');
 assert(inkOpacity(depthShade(z,z-.16),true)<inkOpacity(depthShade(z,z-.16),false),'petals suppress any foliage layered behind them');
}
assert(webgl.includes("new T.Points(a,")&&app.includes("field?.sample(group,cam)"));
assert(paper.includes("nearestKind[cell]===5")&&paper.includes("const tucked=softContrast(hiddenByPetal)")&&paper.includes("inkOpacity(tucked,true)"));
console.log('Verified view-aware ink falloff: unobstructed, layered, and green-behind-petal cases.');

assert(Math.abs(inkBlend(.001)-inkBlend(0))<.00001,'no hard contrast shift at pixel cell edge');
assert(inkOpacity(1,false)>.29,'ordinary folded ink stays softly visible');
assert(inkOpacity(1,true)>.12,'green still fades through petals but is not cut out');
assert(app.includes("if(phase==='bloom'){cutToOrbit=true;resetRead();orbit.az"),'gesture applies in the next frame even if the pointer has already lifted');

assert(softContrast(.4)>.4&&softContrast(0)===0&&softContrast(1)===1,'layers retain contrast without a hard edge');
assert(model.includes('const glyphs=totals.seed||0, words=g.instanceCount-glyphs'),'caption count comes from generated geometry, not just a label');
assert(app.includes("if(takeoff)goHome('settling');")&&app.includes("renderer.render(scene,cam,landed||takeoff)"));
assert(app.includes("if(landed)land();")&&app.includes("overview:()=>goHome('returning')"));
assert(ui.includes("$('bloom-tools').inert=!ready"));
assert(app.includes("if(phase!=='seed'&&phase!=='bloom')return;"),'no drag during arrival');
assert(ui.includes("kind==='returning'?smooth((p-.28)/.62):1")&&ui.includes("toggle('bloom-caption',ready||first||(returning&&!willReplay))"),'all Overview returns share the Read fade; Replay stays caption-free');
console.log('Verified control locks, caption timing, flight handoff, and geometry-derived caption count.');

const {matchLanguages}=await import('../v3/language-search.js');
const usable=new Set(ink.phrases.map((_,i)=>i));
assert.equal(matchLanguages(ink.phrases,usable).length,149);
assert.equal(matchLanguages(ink.phrases,usable,'maori')[0].e.name,'Māori');
assert.equal(matchLanguages(ink.phrases,usable,'TAM')[0].e.name,'Tamil');
assert.equal(matchLanguages(ink.phrases,usable,'நான்')[0].e.name,'Tamil');
assert.equal(matchLanguages(ink.phrases,usable,'brazil')[0].e.name,'Portuguese');
assert.equal(matchLanguages(ink.phrases,usable,'no-such-language-2027').length,0);
assert(ui.includes("closest('#find-panel,#find')"));
assert(app.includes("if(dismiss)goHome('returning')"));
console.log('Verified all 149 search entries, accented and native-script queries, and outside dismissal.');

const {overviewInkStrength}=await import('../v3/ink-depth.js');
assert(overviewInkStrength(1,false)>.7,'wide desktop overview gets more contrast');
assert(overviewInkStrength(1,true)>=overviewInkStrength(1,false),'narrow touch framing keeps extra contrast');
assert(overviewInkStrength(1,false)>overviewInkStrength(1.25,false));
assert.equal(overviewInkStrength(2,false),0,'close orbit retains normal ink');
assert(css.includes('#fff4ef')&&css.includes('color-scheme:light')&&html.includes('content="#f4d8df"'));
assert(webgl.includes('(1.-quiet*.71)')&&paper.includes('1-U.quiet.value*.71'),'Read dims surrounding marks by alpha in both renderers');
assert(app.includes('flightAim.lerpVectors(s.startAim,orbitAim,k)'), 'Overview arrives at the same responsive aim as the orbit');
assert(webgl.includes('float stroke=min(1.,mask*(1.22+.35*front))*appear*alpha;'), 'all stages strengthen strokes without weakening the fade');
console.log('Verified blush theme, responsive framing, and stronger ink across stages.');

const {phraseRoute,petalLayer,petalLaunch,stalkLaunch,PETAL_DONE,STALK_START,REPLAY_SEED_AT,escapeInk,REPLAY_LANGUAGES}=await import('../v3/replay-ink.js');
assert.deepEqual(REPLAY_LANGUAGES.slice(0,3),['eng','fra','spa']);
assert(REPLAY_LANGUAGES.every(code=>ink.phrases.some(q=>q.code===code)));
for(const aspect of [.46,1.8])for(let edge=0;edge<4;edge++){
 const route=[.12,.18,edge*Math.PI/2,1], h=.31;
 const start=escapeInk([], .1,.45,5,h,aspect,...route,.12);
 assert(Math.abs(start[0]-.1)<1e-9&&Math.abs(start[1]-.45)<1e-9&&start[2]===5);
 const [x,y,z]=escapeInk([], .1,.45,5,h,aspect,...route,.30);
 const v=[x/(z*h*aspect),y/(z*h)];
 assert(v[edge%2]*(edge<2?1:-1)>1.6,'whole phrases travel off all four edges');
}
assert(!app.includes('swarmTime')&&!paper.includes('replayInk('),'only phrase trajectories dismantle the plant');
for(let j=0;j<32800;j++){
 const k=1+j%5;
 const a=phraseRoute([],j,k,(j%13)/13,(j%17)/17,j%234,.3,.8,j%8,j%6,(j%197)/100-.04);
 const start=k===5?petalLaunch(j,32800):stalkLaunch(j,32800);
 assert(k===5?start+Math.max(a[1],.146)<PETAL_DONE:start>=STALK_START&&a[3]===-1);
 assert(start>0&&a[1]>0&&start+a[1]<REPLAY_SEED_AT,'all non-seed places leave before seed return');
}
assert.deepEqual([...new Set(motion.objects.filter(o=>o.kind==='petal').map(o=>petalLayer(o.name)))],[0,1,2,3,4,5,6,7]);
for(let k=0;k<7;k++){
 const early=phraseRoute([],0,5,0,1,1,.3,.8,k,0,2)[0];
 const next=phraseRoute([],0,5,0,1,1,.3,.8,k+1,0,2)[0];
 const late=phraseRoute([],0,5,1,0,1,.3,.8,k,5,2)[0];
 assert(early<next&&next<late,'adjacent whorls overlap without changing which starts first');
}
const lastPetal=[petalLaunch(32799,32800),.113];
const firstStem=[stalkLaunch(0,100)];
assert(stalkLaunch(2,100)-stalkLaunch(1,100)<.003,'green lettering is paced per phrase, not per leaf');
assert(firstStem[0]<lastPetal[0]+lastPetal[1]&&firstStem[0]>petalLaunch(30000,32800),'the stalk starts as the last inner petals leave');
const h2=.31, regular=escapeInk([],0,0,5,h2,.46,.1,.2,.24,0,.222), closer=escapeInk([],0,0,5,h2,.46,.1,.2,.24,1,.222), green=escapeInk([],0,0,5,h2,.46,.1,.2,-.66,-1,.222);
assert(closer[2]<regular[2]&&closer[5]===regular[5],'featured phrases come closer without artificial scaling');
assert(green[4]===0&&green[1]<0,'foliage exits downwards without rolling');
assert(ui.includes("if(!growthPointer)$('pause').focus")&&css.includes('[data-await-growth-pointer] #play-tools button:not(:active)'));
assert(phraseRoute([],3,1,.5,.5,55,.3,.8,0,0,1.8)[0]<phraseRoute([],3,1,.5,.5,55,.3,.8,0,0,.2)[0],'stem unravels downward');
assert(css.includes('.controls>.toolset{grid-area:3/1;width:100%}')&&!css.includes('[data-phase=settling] .controls{display:grid}'),'arriving and resting buttons share the same layout');
const {seedMotion,SEED_FORM_SECONDS}=await import('../v3/seed-ink.js');
assert(SEED_FORM_SECONDS>1.5);
for(let j=0;j<1136;j++){
 const initial=seedMotion([],j,.25,.65,.29,.46),settled=seedMotion([],j,1,.65,.29,.46);
 const [dx,dy,dz]=seedMotion([],j,0,.65,.29,.46,.021,.039);
 assert(Math.max(Math.abs((.021+dx)/((.65-dz)*.29*.46)),Math.abs((.039+dy)/((.65-dz)*.29)))>1.12,'seed glyph begins outside a screen edge');
 assert(Math.hypot(initial[0],initial[1])>.008,'each seed character starts away from its anchor');
 assert(settled.slice(0,4).every(n=>Math.abs(n)<1e-12)&&settled[4]===1&&settled[5]===1,'each character lands on its original anchor');
}
assert(app.includes("phase=opts.reduced?'seed':'forming'")&&ui.includes("$('plant').disabled=p!=='seed'"));
assert(app.includes("if(opts.reduced){reset();return;}")&&ui.includes('stopScore();app.replay();'));
console.log('Verified replay motion, fade handoff and reduced-motion reset.');
assert(/#language\{[^}]*background:#fff8f6;color:#421629;font-size:clamp\(1rem,[^)]*\);font-weight:700/.test(css), "Read language name needs a solid high-contrast backing and at least 16px text");

const {makePoseTable,makeInkGeometry}=await import('../v3/ink-model.js');
const {inkShadersForTest}=await import('../v3/ink-webgl.js');
const cpuPose=makePoseTable(motion,data,{gpu:false});
const {point}=makePoseTable(motion,data);
assert.equal(cpuPose.poses,null,'Canvas does not allocate the GPU pose texture');
for(const organ of motion.objects)assert.deepEqual(cpuPose.point(organ,.23,.67).toArray(),point(organ,.23,.67).toArray());
const {g,candidates,words,glyphs}=makeInkGeometry(motion,ink,point);
assert.equal(words,32800);
assert.equal(glyphs,1136);
const fingerprint=parts=>{
 const hash=createHash('sha256');
 for(const part of parts)hash.update(part);
 return hash.digest('hex');
};
assert.equal(fingerprint(['organ','anchor','tile','stage','shade'].map(key=>Buffer.from(g.getAttribute(key).array.buffer))),
 'a4df0658cb5eef4a7385911e88b28987573095dc465c885bd5232fee0d0e7314','cleanup keeps all glyph and phrase placements');
assert.equal(fingerprint([JSON.stringify(candidates.map(p=>[p.id,p.lang,p.tier]))]),
 'c951141f1e91c9673dda19c94eda951c34358c6e9476d1d7e33d3d128a9711a9','Read still lands on the same eligible placements');
assert.equal(fingerprint(inkShadersForTest()),
 '1891fea36175eeb597eb084405e9bb821c32423578cd16bd8b12a44c369fb7a9','moved shaders must render exactly the accepted build');
console.log('Verified that the cleanup preserved the placements, Read candidates, and shaders.');