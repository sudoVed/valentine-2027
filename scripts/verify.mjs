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
assert(app.includes('WORDS = 32800')&&app.includes("if(phase!=='bloom')return false"));
assert(app.includes('seedOpacity:1-ease((U.timeline.value-119)/72)'));
assert(app.includes('addScaledVector(outward,rise*pop)'));
assert(app.includes('group.add(ink);'));
assert(app.includes('group.rotation.set(0,0,-orbit.az)'));
assert(app.includes('orbit.az=wrapAngle(orbit.az-dx*.0095)'));
assert(!/depthFrag|depthVertex|colorWrite|group.add\(shell/.test(app),'WebGL contains no solid depth masks');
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
assert(app.includes("new T.Points(a,")&&app.includes("field?.sample(group,cam)"));
assert(paper.includes("nearestKind[cell]===5")&&paper.includes("const tucked=softContrast(hiddenByPetal)")&&paper.includes("inkOpacity(tucked,true)"));
console.log('Verified view-aware ink falloff: unobstructed, layered, and green-behind-petal cases.');

assert(Math.abs(inkBlend(.001)-inkBlend(0))<.00001,'no hard contrast shift at pixel cell edge');
assert(inkOpacity(1,false)>.29,'ordinary folded ink stays softly visible');
assert(inkOpacity(1,true)>.12,'green still fades through petals but is not cut out');
assert(app.includes("if(phase==='bloom'){cutToOrbit=true;resetRead();orbit.az"),'gesture applies in the next frame even if the pointer has already lifted');

assert(softContrast(.4)>.4&&softContrast(0)===0&&softContrast(1)===1,'layers retain contrast without a hard edge');
assert(app.includes('const glyphs=totals.seed||0, words=g.instanceCount-glyphs'),'caption count comes from generated geometry, not just a label');
assert(app.includes("if(takeoff)goHome('settling');")&&app.includes("renderer.render(scene,cam,landed||takeoff)"));
assert(app.includes("if(landed)land();")&&app.includes("overview:()=>goHome('returning')"));
assert(ui.includes("$('bloom-tools').inert=!ready"));
assert(app.includes("if(phase!=='seed'&&phase!=='bloom')return;"),'no drag during arrival');
console.log('Verified control locks, flight handoff, and geometry-derived caption count.');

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
assert(app.includes('(1.-quiet*.71)')&&paper.includes('1-U.quiet.value*.71'),'Read dims surrounding marks by alpha in both renderers');
assert(app.includes('flightAim.lerpVectors(s.startAim,orbitAim,k)'), 'Overview arrives at the same responsive aim as the orbit');
assert(app.includes('float stroke=min(1.,mask*(1.22+.35*front))*appear*alpha;'), 'all stages strengthen strokes without weakening the fade');
console.log('Verified blush theme, responsive framing, and stronger ink across stages.');

assert(/#language\{[^}]*background:#fff8f6;color:#421629;font-size:clamp\(1rem,[^)]*\);font-weight:700/.test(css), "Read language name needs a solid high-contrast backing and at least 16px text");
