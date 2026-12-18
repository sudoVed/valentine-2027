import {createServer} from 'node:http';
import {createReadStream, realpathSync, statSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve, extname, sep} from 'node:path';
const root=realpathSync(fileURLToPath(new URL('../dist/',import.meta.url)));
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8',
 '.css':'text/css; charset=utf-8','.json':'application/json','.png':'image/png','.mp3':'audio/mpeg',
 '.gz':'application/octet-stream','.txt':'text/plain; charset=utf-8'};
const port=Number(process.argv[2]||4173);
if(!Number.isInteger(port)||port<1||port>65535)throw new Error('Preview port must be between 1 and 65535.');
createServer((req,res)=>{
 if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405,{Allow:'GET, HEAD'}).end();return;}
 try {
  const path=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
  const rel=path==='/'?'index.html':path.replace(/^\/+/, '');
  const file=realpathSync(resolve(root,rel));
  if(!file.startsWith(root+sep)||!statSync(file).isFile())throw new Error('Not found');
  res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream','Content-Length':statSync(file).size,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  if(req.method==='HEAD')res.end();else createReadStream(file).pipe(res);
 } catch {res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'}).end('Not found');}
}).listen(port,'127.0.0.1',()=>console.log('Preview: http://127.0.0.1:'+port+'/'));
