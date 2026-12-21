import {cp,mkdir,rm} from 'node:fs/promises';
const base=new URL('../',import.meta.url);
const dist=new URL('dist/',base);
await rm(dist,{recursive:true,force:true});await mkdir(dist,{recursive:true});
for(const p of ['index.html','style.css','rose.js','paper.js','ink-depth.js','ink-model.js','ink-webgl.js','replay-ink.js','seed-ink.js','language-search.js','pose-codec.js','app.js','assets','vendor']){
 await cp(new URL('v3/'+p,base),new URL(p,dist),{recursive:true});
}
