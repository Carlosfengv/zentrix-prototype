import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, basename } from 'node:path';
const root=fileURLToPath(new URL('../.zeron/registry/',import.meta.url));
createServer(async(req,res)=>{
 const name=basename(new URL(req.url,'http://localhost').pathname);
 if(!/^[a-z0-9-]+\.json$/.test(name)){res.writeHead(404).end();return;}
 try{const data=await readFile(join(root,name));res.writeHead(200,{'content-type':'application/json'}).end(data);}catch{res.writeHead(404).end();}
}).listen(3051,'127.0.0.1',()=>console.log('Frozen Zeron Registry: http://127.0.0.1:3051'));
