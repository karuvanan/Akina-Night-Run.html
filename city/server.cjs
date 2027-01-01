'use strict';
// No package installation. Node 18+ serves only the allow-listed game and city files.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),os=require('node:os');
const {createHash,randomBytes}=require('node:crypto');
const {compile}=require('./core.js');
const root=path.dirname(__dirname),native=path.join(root,'tracks'),file=name=>path.join(__dirname,name);
const read=p=>fs.readFileSync(p,'utf8').replace(/^\uFEFF/,'');
const json=p=>JSON.parse(read(p));
const game="Akina-Night-Run.html";
const base=json(file('basemap.json')),initial=json(file('harbour.json'));
const catalog=json(path.join(native,'catalog.json'));
const names=['catalog.json','network.json',...catalog.tracks.map(t=>t.file)];
const sources=names.map(n=>[n,read(path.join(native,n))]);
const hash=data=>createHash('sha256').update(data).digest('hex');
function sum(bytes){
 let n=2166136261;for(const b of bytes)n=Math.imul(n^b,16777619);return (n>>>0).toString(16)
}
const abi='free-city-1',rev=/^r[0-9a-f]{16}$/;
function store(dir,first=initial){
 const here=name=>path.join(dir,name),dirFor=id=>here(id);
 fs.mkdirSync(dir,{recursive:true});
 function write(target,data){
  const tmp=target+'.'+randomBytes(6).toString('hex')+'.tmp';
  const fd=fs.openSync(tmp,'wx');
  try{fs.writeFileSync(fd,data);fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
  fs.renameSync(tmp,target)
 }
 function load(id){
  if(!rev.test(id))throw Error('无效版本');
  const folder=dirFor(id),raw=fs.readFileSync(path.join(folder,'manifest.json'));
  const m=JSON.parse(raw);
  if(m.version!==id||m.engine!==abi||!Array.isArray(m.files)||m.files.length!==names.length+1)throw Error('版本或清单错误');
  for(const [i,k]of [...names,'world.json'].entries()){
   const f=m.files[i],bytes=fs.readFileSync(path.join(folder,k));
   if(f.name!==k||hash(bytes)!==f.sha||f.size!==bytes.length||sum(bytes)!==f.check)throw Error(k+' 文件校验失败')
  }
  return m
 }
 const current=()=>json(here('current.json'));
 const draft=()=>fs.existsSync(here('draft.json'))?json(here('draft.json')):initial;
 function select(id){
  const m=load(id);write(here('current.json'),JSON.stringify({version:id,name:m.name,engine:abi,seq:Date.now(),digest:hash(read(path.join(dir,id,'manifest.json')))}));return current()
 }
 function publish(doc){
  const {errors}=compile(doc,base);if(errors.length)throw Error(errors.map(e=>e.ref+' · '+e.msg).join('\n'));
  const ver='r'+randomBytes(8).toString('hex'),folder=dirFor(ver);
  fs.mkdirSync(folder);
  const files=[];
  for(const [name,text] of [...sources,['world.json',JSON.stringify(doc)]]){
   const b=Buffer.from(text);write(path.join(folder,name),b);
   files.push({name,size:b.length,sha:hash(b),check:sum(b)})
  }
  write(path.join(folder,'manifest.json'),JSON.stringify({engine:abi,version:ver,name:doc.name,created:new Date().toISOString(),files}));
  load(ver);write(here('draft.json'),JSON.stringify(doc));
  return select(ver)
 }
 function history(){
  return fs.readdirSync(dir).filter(s=>rev.test(s)).map(id=>{
   try{const {created,name}=json(path.join(dir,id,'manifest.json'));return {version:id,created,name}}catch{return null}
  }).filter(Boolean).sort((a,b)=>b.created.localeCompare(a.created))
 }
 if(!fs.existsSync(here('current.json')))publish(first);
 return {load,select,publish,current,history,draft,dir,save:doc=>write(here('draft.json'),JSON.stringify(doc))}
}
function makeServer(dir,standalone){
 // Custom data stores used by isolated tests must not write to the
 // developer's real HTML. The command-line host explicitly opts in.
 const baker=require('./bake.cjs');
 const target=standalone===undefined?(path.resolve(dir)===file('releases')?baker.game:null):standalone;
 const db=store(dir,target&&!fs.existsSync(path.join(dir,'current.json'))?baker.embedded(read(target)):initial),key=randomBytes(24).toString('hex');
 const gamePath=target||path.join(root,game);
 let cache=null;
 function page(){
  if(!cache){
   const src=read(gamePath).replace("from 'three/addons/loaders/GLTFLoader.js'","from '/vendor/GLTFLoader.js'").replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/three@[^/]+\/build\/three.module.js/g,'/vendor/three.module.js')
   .replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/three@[^/]+\/examples\/jsm\//g,'/vendor/');
   if(!src.includes('city-loader-v1'))throw Error('游戏与编辑器版本不匹配');
   cache=require('node:zlib').gzipSync(src,{level:3})
  }
  return cache
 }
 const assets=new Map(['editor.css','editor.js','transfer.js','workshop.js','workshop.css','core.js','basemap.json','harbour.json','vendor/three.module.js','vendor/GLTFLoader.js','vendor/BufferGeometryUtils.js'].map(n=>['/'+n,file(n)]));
 const ips=Object.values(os.networkInterfaces()).flat().filter(a=>a.family==='IPv4'&&!a.internal&&/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address)).map(a=>a.address);
 ips.sort((a,b)=>Number(/^192\.168\.(?:0|1)\./.test(b))-Number(/^192\.168\.(?:0|1)\./.test(a)));
 const server=http.createServer(async(req,res)=>{
  const send=(code,body,type='application/json',headers={})=>{
   if(res.writableEnded)return;
   res.writeHead(code,{'Content-Type':type+(type.startsWith('text/')||type==='application/json'?'; charset=utf-8':''),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',...headers});
   res.end(Buffer.isBuffer(body)||typeof body==='string'?body:JSON.stringify(body))
  };
  try{
   const local=['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
   const port=server.address().port,host=req.headers.host;
   const admin=local&&['127.0.0.1:'+port,'localhost:'+port].includes(host);
   const uri=new URL(req.url,'http://localhost'),name=uri.pathname;
   if(!local&&!/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(req.socket.remoteAddress))return send(403,{error:'仅开放给局域网'});
   if(req.method==='GET'){
    if(name==='/')return send(302,'','text/plain',{Location:admin?'/edit/':'/play/'});
    if(name==='/edit/'&&admin)return send(200,read(file('editor.html')).replace('__LOCAL_KEY__',key),'text/html',{'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"});
    if(name==='/api/inbox'&&admin){
     const inbox=path.join(native,'inbox'),entries=[];
     for(const dir of [inbox,native]){
      if(!fs.existsSync(dir)||fs.lstatSync(dir).isSymbolicLink())continue;
      for(const ent of fs.readdirSync(dir,{withFileTypes:true})){
       const k=ent.name;
       if(!ent.isFile()||!k.toLowerCase().endsWith('.json')||dir===native&&names.includes(k))continue;
       const stats=fs.statSync(path.join(dir,k));
       entries.push({name:k,path:(dir===native?'tracks/':'tracks/inbox/')+k,size:stats.size,modified:stats.mtimeMs})
      }
     }
     entries.sort((a,b)=>b.modified-a.modified);
     if(uri.searchParams.has('read')){
      const x=entries.find(v=>v.path===uri.searchParams.get('read'));
      if(!x||x.size>3*1024*1024)return send(400,{error:'找不到此文件或体积超过 3 MB'});
      const source=path.join(root,x.path);
      if(!fs.lstatSync(source).isFile())throw Error('必须选择普通文件');
      return send(200,{text:read(source)})
     }
     return send(200,{files:entries.slice(0,120)})
    }
    if(name==='/api/project'&&admin)return send(200,{game,world:db.draft(),history:db.history(),current:db.current(),links:ips.map(ip=>'http://'+ip+':'+port+'/play/')});
    if(name==='/play/'||name==='/play')return send(200,page(),'text/html',{'Content-Encoding':'gzip'});
    if(name==='/api/current')return send(200,db.current());
    if(name==='/favicon.ico')return send(204,'','text/plain');
    if(assets.has(name)&&(!/^\/(editor|workshop|transfer)\./.test(name)||admin))return send(200,fs.readFileSync(assets.get(name)),name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'application/json');
    const parts=name.match(/^\/v\/(r[0-9a-f]{16})\/([a-z0-9-]+\.json)$/);
    if(parts&&[...names,'manifest.json','world.json'].includes(parts[2])){
     const [,id,k]=parts;
     if(k==='manifest.json')db.load(id);
     const raw=fs.readFileSync(path.join(dir,id,k));
     if(k!=='manifest.json'&&hash(raw)!==json(path.join(dir,id,'manifest.json')).files.find(f=>f.name===k)?.sha)throw Error('文件不完整 '+k);
     return send(200,raw)
    }
    return send(404,{error:'找不到此资源'})
   }
   if(req.method!=='POST'||!admin||req.headers.origin!=='http://'+host||req.headers['x-editor-key']!==key)return send(403,{error:'发布仅限编辑主机'});
   const parts=[];let size=0;
   for await(const b of req){
    if((size+=b.length)>3*1024*1024)return send(413,{error:'地图包超过 3 MB'});
    parts.push(b)
   }
   const body=JSON.parse(Buffer.concat(parts).toString());
   if(body.base!==db.current().version&&name!=='/api/draft')throw Error('当前版本已变化，请刷新编辑器再操作');
   let output;
   function sync(doc,select){
    const before=db.current().version;
    const priorDraft=db.draft();
    const job=target?baker.stage(target,doc):null;
    try{
     job?.commit();
     select();cache=null;
     if(job)output={name:path.basename(target),bytes:job.size}
    }catch(err){
     job?.cancel();
     if(db.current().version!==before)db.select(before);
     if(JSON.stringify(db.draft())!==JSON.stringify(priorDraft))db.save(priorDraft);
     throw err
    }
   }
   if(name==='/api/draft'||name==='/api/publish'){
    if(body.doc?.schema!==1)throw Error('地图格式不兼容');
    if(name==='/api/draft'){db.save(body.doc);return send(200,{saved:true})}
    sync(body.doc,()=>db.publish(body.doc))
   }else if(name==='/api/rollback'){
    db.load(body.version);
    const oldDoc=json(path.join(dir,body.version,'world.json'));
    sync(oldDoc,()=>db.select(body.version))
   }else return send(404,{error:'未知操作'});
   send(200,{history:db.history(),current:db.current(),output})
  }catch(e){send(400,{error:e.code?'文件读取失败 · '+e.code:e.message})}
 });
 server.lan=ips;server.db=db;return server
}
if(require.main===module){
 const office=makeServer(process.env.CITY_HOME||file('releases'),path.join(root,game)),port=Number(process.env.CITY_PORT||8080);
 office.on('error',e=>{console.error('启动失败',e.message);process.exitCode=1});
 office.listen(port,process.env.CITY_LOCAL?'127.0.0.1':'0.0.0.0',()=>{
  const url='http://127.0.0.1:'+office.address().port+'/edit/';
  console.log('自由城  /  P3 · Free City\n编辑器（本机） '+url);
  for(const ip of office.lan)console.log('玩家地址        http://'+ip+':'+office.address().port+'/play/');
  console.log('保持此窗口开启，Ctrl+C 停止服务。');
  if(process.argv.includes('--open')&&process.platform==='win32')require('node:child_process').spawn('cmd.exe',['/d','/c','start','',url],{windowsHide:true})
 })
}
module.exports={store,makeServer};
