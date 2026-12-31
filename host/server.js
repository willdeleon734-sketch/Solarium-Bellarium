'use strict';
const http=require('http'),fs=require('fs'),path=require('path'),os=require('os'),dgram=require('dgram'),crypto=require('crypto');
const {createArena}=require('./arena-engine');
const port=Math.max(1024,Math.min(65534,Number(process.env.PORT)||8765)),discoveryPort=8766;
const arena=createArena({name:'SOLARIUM BELLARIUM • '+os.hostname().slice(0,36),token:()=>crypto.randomBytes(18).toString('hex')});
const files={'/':['index.html','text/html; charset=utf-8'],'/index.html':['index.html','text/html; charset=utf-8'],'/assets/menu.webp':['assets/menu.webp','image/webp'],'/assets/ovni.png':['assets/ovni.png','image/png']};
const staticFiles=new Map(Object.entries(files).map(([k,[f,type]])=>[k,{bytes:fs.readFileSync(path.join(__dirname,f)),type}]));
function json(res,data,status=200){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));}
function body(req,res,fn){
  if(!String(req.headers['content-type']||'').startsWith('application/json'))return json(res,{error:'JSON necessário.'},415);
  const origin=req.headers.origin;if(origin&&origin!=='http://'+req.headers.host)return json(res,{error:'Origem inválida.'},403);
  let n=0,chunks=[];req.on('data',c=>{n+=c.length;if(n>16384){chunks=[];req.destroy();}else chunks.push(c);});
  req.on('end',()=>{if(n>16384)return;try{const data=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!data||typeof data!=='object'||Array.isArray(data))return json(res,{error:'Dados inválidos.'},400);json(res,fn(data));}catch(e){json(res,{error:'Dados inválidos.'},400);}});
}
const server=http.createServer((req,res)=>{
  const p=(req.url||'').split('?')[0];
  if(req.method==='GET'&&p==='/api/info')return json(res,arena.info());
  if(req.method==='POST'&&['/api/join','/api/sync','/api/leave'].includes(p))return body(req,res,arena[p.slice(5)]);
  const f=staticFiles.get(p);if(req.method==='GET'&&f){res.writeHead(200,{'Content-Type':f.type,'Content-Length':f.bytes.length,'Cache-Control':p.startsWith('/assets/')?'public,max-age=86400':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});return res.end(f.bytes);}
  json(res,{error:'Não encontrado.'},404);
});
server.requestTimeout=10000;server.headersTimeout=5000;server.maxHeadersCount=40;
const addresses=()=>{try{return Object.values(os.networkInterfaces()).flat().filter(a=>a&&a.family==='IPv4'&&!a.internal).map(a=>a.address);}catch(e){console.warn('Não foi possível listar os IPs locais. Consulte a configuração de rede do anfitrião.');return [];}};
let udp;
server.listen(port,'0.0.0.0',()=>{
  console.log('\nSOLARIUM BELLARIUM • ARCADE WI-FI LOCAL\nNo anfitrião: http://localhost:'+port);
  for(const ip of addresses())console.log('Nos outros aparelhos: http://'+ip+':'+port);
  console.log('Conecte os aparelhos à mesma rede privada, abra o endereço e escolha WI-FI LOCAL. Não redirecione portas no roteador.\n');
  udp=dgram.createSocket({type:'udp4',reuseAddr:true});
  udp.on('error',e=>console.warn('Descoberta UDP indisponível:',e.message,'(o endereço HTTP continua funcionando).'));
  udp.on('message',(msg,r)=>{if(msg.toString('utf8')!=='PLANETA_DISCOVER_V1')return;const data=Buffer.from(JSON.stringify({type:'PLANETA_OFFER_V1',name:arena.info().name,port,players:arena.info().count,max:8,protocol:2}));udp.send(data,r.port,r.address,()=>{});});
  udp.bind(discoveryPort,'0.0.0.0',()=>console.log('Descoberta nativa UDP: porta '+discoveryPort));
});
const timer=setInterval(()=>arena.tick(1000/60),1000/60);
function stop(){clearInterval(timer);try{udp?.close();}catch(e){}server.close(()=>process.exit(0));setTimeout(()=>process.exit(0),800).unref();}
process.on('SIGINT',stop);process.on('SIGTERM',stop);
