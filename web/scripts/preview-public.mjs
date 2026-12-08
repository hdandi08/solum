// Local-only preview of the same public HTML rewrites used by Amplify.
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../dist/',import.meta.url));
const rules=JSON.parse(await readFile(resolve(root,'seo-amplify-rules.json'),'utf8'));
const port=Number(process.argv[2]??4198);
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid local preview port');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.woff':'font/woff','.xml':'application/xml; charset=utf-8','.json':'application/json','.mp4':'video/mp4','.webm':'video/webm'};
createServer(async(req,res)=>{
 try{
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);res.end();return;}
  const pathname=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
  const rule=rules.find(item=>item.source===pathname&&item.target.startsWith('/')&&!item.target.includes('<*>'));
  let path=resolve(root,`.${rule?.target??pathname}`);
  if(!path.startsWith(root.endsWith(sep)?root:root+sep)){res.writeHead(403);res.end();return;}
  try{if((await stat(path)).isDirectory())path=resolve(path,'index.html');}catch{if(!extname(pathname))path=resolve(root,'app.html');}
  const bytes=await readFile(path);
  res.writeHead(200,{'Content-Type':types[extname(path)]??'application/octet-stream'});
  res.end(req.method==='HEAD'?undefined:bytes);
 }catch{res.writeHead(404);res.end('Not found');}
}).listen(port,'127.0.0.1',()=>console.log(`Public HTML preview: http://127.0.0.1:${port}`));
