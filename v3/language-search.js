const alphabetic=new Intl.Collator('en',{sensitivity:'base'});
function fold(value=''){
 return value.normalize('NFD').replace(/(\p{Script=Latin})\p{M}+/gu,'$1').normalize('NFC')
  .replace(/[’‘ʼʻ]/g,"'").toLocaleLowerCase('en').trim().replace(/\s+/g,' ');
}
export function matchLanguages(entries,supported,query=''){
 const q=fold(query),tokens=q?q.split(' '):[];
 const hits=[];
 for(let i=0;i<entries.length;i++){
  if(!supported.has(i))continue;
  const e=entries[i],n=fold(e.name),p=fold(e.phrase),code=fold(e.code),note=fold(e.variant);
  if(!tokens.every(word=>[n,p,code,note].some(x=>x.includes(word))))continue;
  const rank=!q?0:n===q||code===q?0:n.startsWith(q)?1:n.includes(q)?2:p===q?3:p.startsWith(q)?4:p.includes(q)?5:6;
  hits.push({e,i,rank});
 }
 return hits.sort((a,b)=>a.rank-b.rank||alphabetic.compare(a.e.name,b.e.name));
}
