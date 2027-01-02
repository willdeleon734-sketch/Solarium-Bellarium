'use strict';
const http=require('http'),fs=require('fs'),path=require('path'),os=require('os'),dgram=require('dgram'),crypto=require('crypto');
const {createArena}=require('./arena-engine');
const port=Math.max(1024,Math.min(65534,Number(process.env.PORT)||8765)),discoveryPort=8766;
const arena=createArena({name:'SOLARIUM BELLARIUM • '+os.hostname().slice(0,36),token:()=>crypto.randomBytes(18).toString('hex')});
const files={'/':['index.html','text/html; charset=utf-8'],'/index.html':['index.html','text/html; charset=utf-8'],'/arena-engine.js':['arena-engine.js','application/javascript; charset=utf-8'],'/assets/menu.webp':['assets/menu.webp','image/webp'],'/assets/ovni.png':['assets/ovni.png','image/png']};
for(const f of ['ovni-aurora.png','ovni-vortex.png','ovni-titan.png','et-explorador.png','et-cacador.png','et-parasita.png'])files['/assets/'+f]=['assets/'+f,'image/png'];
for(const f of ['anim-explorador.webp','anim-cacador.webp','anim-parasita.webp','anim-piloto.webp','pilot-piloto-v20.webp','pilot-reptiliano-v20.webp','pilot-cefalopode-v20.webp','pilot-insetoide-v21.webp','ovni-helix.webp','ovni-quasar.webp','ovni-eclipse.webp','ovni-seraph.webp'])files['/assets/'+f]=['assets/'+f,'image/webp'];
for(const k of ['classic','hd','aurora','vortex','titan','helix','quasar','eclipse','seraph']){const f='ship-anim-'+k+'-v23.webp';files['/assets/'+f]=['assets/'+f,'image/webp'];}
files['/assets/hangar-v23.webp']=['assets/hangar-v23.webp','image/webp'];
for(const k of ['ion','flux','vector','prism','pulse','nova','cryo','router','singularity']){const f='modulo-'+k+'-v24.webp';files['/assets/'+f]=['assets/'+f,'image/webp'];}
// Read only shipped bitmap assets, including the HD showroom and V33 sprites.
for(const f of fs.readdirSync(path.join(__dirname,'assets'))){if(!/^[\w-]+\.(png|webp)$/.test(f))continue;files['/assets/'+f]=['assets/'+f,f.endsWith('.webp')?'image/webp':'image/png'];}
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
  if(req.method==='GET'&&p==='/api/info')return json(res,{...arena.info(),transport:"ws",localAddresses:addresses().map(ip=>ip+':'+port)});
  if(req.method==='POST'&&['/api/join','/api/sync','/api/leave'].includes(p))return body(req,res,arena[p.slice(5)]);
  const f=staticFiles.get(p);if(req.method==='GET'&&f){res.writeHead(200,{'Content-Type':f.type,'Content-Length':f.bytes.length,'Cache-Control':p.startsWith('/assets/')?'public,max-age=86400':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});return res.end(f.bytes);}
  json(res,{error:'Não encontrado.'},404);
});
/* Bounded RFC6455 server, no npm dependencies, same wire format as Android. */
let wsCount=0;
server.on('upgrade',(req,socket,head)=>{
  const key=req.headers['sec-websocket-key'],origin=req.headers.origin;
  if(req.url!=='/ws'||req.headers.upgrade?.toLowerCase()!=='websocket'||req.headers['sec-websocket-version']!=='13'||typeof key!=='string'||Buffer.from(key,'base64').length!==16||(origin&&origin!=='http://'+req.headers.host)||wsCount>=10){socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');return;}
  wsCount++;socket.setNoDelay(true);socket.setTimeout(0);socket.once('close',()=>wsCount--);
  const accept=crypto.createHash('sha1').update(key+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+accept+'\r\n\r\n');
  let buffer=Buffer.alloc(0),parts=[],total=0;
  function send(op,data){const b=Buffer.isBuffer(data)?data:Buffer.from(data),h=Buffer.alloc(b.length<126?2:b.length<=65535?4:10);h[0]=128|op;if(b.length<126)h[1]=b.length;else if(b.length<=65535){h[1]=126;h.writeUInt16BE(b.length,2);}else{h[1]=127;h.writeBigUInt64BE(BigInt(b.length),2);}socket.write(Buffer.concat([h,b]));}
  function message(b){
    const q=JSON.parse(b.toString('utf8'));
    if(!Number.isSafeInteger(q.id)||!['info','join','sync','leave'].includes(q.method)||!q.body||typeof q.body!=='object'||Array.isArray(q.body))throw Error('invalid request');
    const result=q.method==='info'?{...arena.info(),transport:'ws',localAddresses:addresses().map(ip=>ip+':'+port)}:arena[q.method](q.body);
    send(1,JSON.stringify({id:q.id,result}));
  }
  function consume(chunk){
    if(buffer.length+chunk.length>32768){socket.destroy();return;}
    buffer=Buffer.concat([buffer,chunk]);
    try{while(buffer.length>=2){
      const a=buffer[0],c=buffer[1],fin=!!(a&128),op=a&15;
      if((a&112)||!(c&128))throw Error('bad frame');let n=c&127,offset=2;
      if(n===126){if(buffer.length<4)return;n=buffer.readUInt16BE(2);offset=4;}else if(n===127){if(buffer.length<10)return;const big=buffer.readBigUInt64BE(2);if(big>16384n)throw Error('big frame');n=Number(big);offset=10;}
      if(n>16384||op>=8&&(!fin||n>125))throw Error('big frame');if(buffer.length<offset+4+n)return;
      const mask=buffer.subarray(offset,offset+4),data=Buffer.from(buffer.subarray(offset+4,offset+4+n));buffer=buffer.subarray(offset+4+n);for(let i=0;i<n;i++)data[i]^=mask[i&3];
      if(op===8){send(8,data);socket.end();return;}if(op===9){send(10,data);continue;}if(op===10)continue;
      if(op===1){if(parts.length)throw Error('fragment');if(fin){message(data);continue;}parts=[data];total=n;}
      else if(op===0&&parts.length){parts.push(data);total+=n;if(total>16384)throw Error('big message');if(fin){message(Buffer.concat(parts));parts=[];total=0;}}
      else throw Error('invalid opcode');
    }}catch(e){socket.destroy();}
  }
  socket.on('data',consume);socket.on('error',()=>socket.destroy());if(head.length)consume(head);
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
