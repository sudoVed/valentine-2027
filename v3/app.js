
import * as T from './vendor/three.module.min.js';
import {makeRose, unpackPoses} from './rose.js?v=35-review';
import {matchLanguages} from './language-search.js?v=10';


const $=id=>document.getElementById(id);
const toggle=(id,on)=>{$(id).hidden=!on;};
const load=$('load'), garden=$('garden');
let app=null, ink=null, support=null, growthPointer=null;
function clearGrowthPointer(){growthPointer=null;garden.removeAttribute('data-await-growth-pointer');}
garden.addEventListener('pointermove',e=>{
 if(growthPointer&&Math.hypot(e.clientX-growthPointer.x,e.clientY-growthPointer.y)>3)clearGrowthPointer();
});
const error=message=>{
 stopScore();app=null;
 phase('unavailable');
 load.textContent=message;
 $('world').setAttribute('aria-label','3D rose view unavailable');
};
const getJSON=async path=>{const r=await fetch(path);if(!r.ok)throw new Error('The interactive assets could not load.');return r.json()};
function findOpen(open,{focus=true}={}){
 toggle('find-panel',open);$('find').setAttribute('aria-expanded',String(open));
 if(open){$('search').value='';results();if(focus)$('search').focus();}
}
const resetPopups=()=>{findOpen(false,{focus:false});};
// A phone keyboard can cover a panel even though the layout viewport is unchanged.
const vv=window.visualViewport;
if(vv){
 const screen=()=>{
  garden.style.setProperty('--keyboard-cover',Math.max(0,innerHeight-vv.height-vv.offsetTop)+'px');
  garden.style.setProperty('--visible-window',vv.height+'px');
 };
 vv.addEventListener('resize',screen);vv.addEventListener('scroll',screen);screen();
}

const smooth=x=>{const p=Math.max(0,Math.min(1,x));return p*p*(3-2*p);};
function flight(p,kind){
 const first=kind==='settling';
 const caption=first?smooth((p-.26)/.58):kind==='returning'?smooth((p-.28)/.62):1;
 const controls=first?smooth((p-.58)/.42):1;
 const out=1-smooth(p/.31);
 garden.style.setProperty('--caption-alpha',caption);
 garden.style.setProperty('--caption-offset',(1-caption)*11+'px');
 garden.style.setProperty('--tools-alpha',controls);
 garden.style.setProperty('--tools-offset',(1-controls)*9+'px');
 garden.style.setProperty('--old-alpha',out);
}
const phase=(p,{willReplay=false}={})=>{
 const first=p==='settling',returning=p==='returning',moving=first||returning,ready=p==='bloom';
 garden.dataset.phase=p;
 if(p!=='growing')clearGrowthPointer();
 if(moving)flight(0,p);
 else {
  flight(1,'finished');
  garden.style.setProperty('--old-alpha','1');
 }
 const assembling=p==='forming';
 toggle('intro',assembling||p==='seed'||p==='unavailable');toggle('seed-tools',assembling||p==='seed');
 $('plant').disabled=p!=='seed';
 toggle('play-tools',p==='growing'||first);$('play-tools').inert=p!=='growing';
 toggle('bloom-tools',ready||moving);$('bloom-tools').inert=!ready;
 $('bloom-tools').setAttribute('aria-hidden',String(!ready));
 $('world').tabIndex=p==='seed'||ready?0:-1;
 toggle('bloom-caption',ready||first||(returning&&!willReplay));
 if(!returning)toggle('reader',false);
 resetPopups();
 $('pause').textContent='Pause';if(!returning)$('read').textContent='Read';
 if(ready){$('live').textContent='The rose has bloomed. Read mode is available.';$('read').focus({preventScroll:true});}
 if(p==='growing'){$('live').textContent='The seed is opening.';if(!growthPointer)$('pause').focus({preventScroll:true});}
 if(p==='forming')$('live').textContent='Letters are gathering into a seed.';
 if(p==='replaying')$('live').textContent='The rose is unraveling back into a seed.';
 if(p==='seed'){$('live').textContent='The seed is ready.';$('plant').focus({preventScroll:true});}
};
const read=q=>{
 toggle('reader',!!q);toggle('bloom-caption',!q&&garden.dataset.phase==='bloom');
 $('read').textContent=q?'Next phrase':'Read';
 if(!q)return;
 $('language').textContent=q.variant?q.name+' · '+q.variant:q.name;$('spoken').textContent=q.phrase;
 $('spoken').dir=q.rtl?'rtl':'auto';$('live').textContent=q.name+': '+q.phrase+' means I love you.';
};
function results(){
 if(!ink||!support)return;
 const list=matchLanguages(ink.phrases,support,$('search').value);
 const elements=list.map(({e,i})=>{
  const li=document.createElement('li'), b=document.createElement('button'), name=document.createElement('strong'), phrase=document.createElement('span');
  name.textContent=e.name;phrase.textContent=e.phrase;phrase.dir=e.rtl?'rtl':'auto';
  b.type='button';b.append(name,phrase);b.addEventListener('click',()=>{findOpen(false,{focus:false});app.select(i);$('read').focus({preventScroll:true});});li.append(b);return li;
 });
 $('results').replaceChildren(...elements);$('results').scrollTop=0;
 if(!elements.length){const li=document.createElement('li');li.textContent='No matching phrase.';$('results').append(li);}
}
$('search').addEventListener('input',results);
$('search').addEventListener('keydown',e=>{
 if(e.isComposing)return;
 const first=$('results').querySelector('button');
 if(e.key==='Enter'||e.key==='ArrowDown'){
  e.preventDefault();
  if(e.key==='Enter')first?.click();else first?.focus();
 }
});
$('results').addEventListener('keydown',e=>{
 const b=e.target.closest('button');
 if(!b||!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
 const options=[...$('results').querySelectorAll('button')],i=options.indexOf(b);
 const to=e.key==='Home'?options[0]:e.key==='End'?options.at(-1):
   e.key==='ArrowDown'?options[i+1]:options[i-1]||$('search');
 if(to){e.preventDefault();to.focus();}
});
// An outside click closes search without consuming the click or stealing focus.
document.addEventListener('click',e=>{
 if(!$('find-panel').hidden&&!e.target.closest('#find-panel,#find'))findOpen(false,{focus:false});
});
// Call audio.play synchronously inside the same user gesture as planting.
const score=$('score');
const playScore=()=>{score.play().catch(()=>{/* Growth is still available if audio is blocked. */});};
const stopScore=()=>{score.pause();if(score.readyState)score.currentTime=0;};
function plant(event){
 if(!app||app.phase!=='seed')return;
 clearGrowthPointer();
 if(event?.detail>0){growthPointer={x:event.clientX,y:event.clientY};garden.setAttribute('data-await-growth-pointer','');}
 stopScore();playScore();app.start();
}
function replay(){if(app?.phase!=='bloom')return;stopScore();app.replay();}
$('plant').onclick=plant;
$('read').onclick=()=>{findOpen(false,{focus:false});app?.select();};
$('overview').onclick=()=>{findOpen(false,{focus:false});app?.overview();};
$('replay').onclick=replay;
$('skip').onclick=()=>{if(app?.phase!=='growing')return;stopScore();app.skip();};
$('find').onclick=()=>findOpen($('find-panel').hidden);
$('pause').onclick=()=>{
 if(app?.phase!=='growing')return;
 const paused=app.pause();
 if(paused)score.pause();else playScore();
 $('pause').textContent=paused?'Continue':'Pause';
};
window.addEventListener('keydown',e=>{
 if(e.isComposing)return;
 if(e.key==='Escape'){
  if(!$('find-panel').hidden){findOpen(false);$('find').focus();return;}
  app?.overview();return;
 }
 if(!app||!['seed','growing','bloom'].includes(app.phase)||e.target.closest('input,button,a,textarea,select'))return;
 const moves={ArrowLeft:[-24,0],ArrowRight:[24,0],ArrowUp:[0,-22],ArrowDown:[0,22]};
 if(moves[e.key]){e.preventDefault();app.spin(...moves[e.key]);}
 if(e.key==='+'||e.key==='=')app.zoomBy(1.35);
 if(e.key==='-')app.zoomBy(1/1.35);
 if(e.code==='Space'){e.preventDefault();if(e.repeat)return;if(app.phase==='seed')plant();else if(app.phase==='growing')$('pause').click();else replay();}
});
Promise.all([
 getJSON('./assets/plant.json'),unpackPoses('./assets/poses.bin.gz?v=10-delta'),getJSON('./assets/ink.json?v=6'),
 new T.TextureLoader().loadAsync('./assets/ink.png?v=6'),
]).then(([d,raw,atlas,map])=>{
 if(raw.length!==d.count*d.frames.length*3)throw new Error('Animation assets did not finish loading. Please reload.');
 ink=atlas;
 app=makeRose($('world'),d,raw,atlas,map,{phase,read,flight,isLanguagePickerOpen:()=>!$('find-panel').hidden,failure:error,painted:()=>{load.textContent='';if(app.phase==='seed')$('plant').disabled=false;}});
 support=new Set(app.readLanguages);
 $('phrase-count').textContent=app.words.toLocaleString('en-US');
 if(new URLSearchParams(location.search).has('inspect'))window.__rose=app.inspect;
}).catch(e=>{console.warn(e);error('The 3D rose couldn’t load. Try reloading the page.');});

