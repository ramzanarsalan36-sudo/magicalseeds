const http=require('http'),fs=require('fs');
http.createServer((q,r)=>{
let p=q.url.split('?')[0];if(p==='/')p='/index.html';
if(!/^\/(styles\.css|index\.html|admin\.html|image\/[\w.%-]+\.(jpg|png|jpeg|webp|svg|gif|mp4|avif|ico))$/i.test(p))return r.writeHead(404).end();
fs.readFile('.'+p,(e,data)=>{if(e)return r.writeHead(404).end();let ext=p.split('.').pop().toLowerCase();r.setHeader('Content-Type',({css:"text/css",html:'text/html; charset=utf-8',jpg:'image/jpeg',svg:'image/svg+xml',mp4:'video/mp4'})[ext]||'image/'+ext);r.end(data)})
}).listen(8093,'127.0.0.1');
import(require('url').pathToFileURL(process.cwd()+'/worker.js')).then(({default:w})=>http.createServer(async(q,r)=>{
if(q.headers.host!=='127.0.0.1:8787' || (q.headers.origin && q.headers.origin!=='http://127.0.0.1:8093')) return r.writeHead(403).end();
try{let chunks=[];for await(const c of q)chunks.push(c);
let a=await w.fetch(new Request('http://127.0.0.1:8787'+q.url,{method:q.method,headers:q.headers,body:chunks.length?Buffer.concat(chunks):undefined}),require("./.env.seeds.json"),{waitUntil:p=>p.catch(()=>{})});r.writeHead(a.status,Object.fromEntries(a.headers));r.end(Buffer.from(await a.arrayBuffer()))}catch{r.writeHead(500).end()}
}).listen(8787,'127.0.0.1'))
