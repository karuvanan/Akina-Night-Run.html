'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {makeServer}=require('./server.cjs');
const seed=require('./harbour.json'),atlas=require('./basemap.json');
const {compile}=require('./core.js');
const draft=()=>structuredClone(seed);
test('地区、出入口、分叉和道路约束',()=>{
 const original=compile(seed,atlas);assert.deepEqual(original.errors,[]);
 assert.equal(original.paths.size,9);assert.equal(original.nodes.size,5);
 const moved=draft(),area=moved.regions.find(a=>!a.native);
 area.x+=40;area.angle=8;
 const edited=compile(moved,atlas);
 const key=seed.spawn.road;
 assert.deepEqual(original.paths.get(key).points[0],edited.paths.get(key).points[0]);
 assert.notDeepEqual(original.paths.get(key).points.at(-1),edited.paths.get(key).points.at(-1));
 const bad=draft();bad.roads[0].from.edge='unknown';assert.ok(compile(bad,atlas).errors.length);
 const slope=draft();slope.roads[0].via[0][1]+=320;assert.ok(compile(slope,atlas).errors.length);
 const building=draft();building.objects.push({...building.objects[0],id:'illegal',kind:'house',p:building.roads[0].via[0]});
 assert.ok(compile(building,atlas).errors.some(e=>e.ref==='illegal'));
 const script=draft();script.name='<img onerror=alert(0)>';assert.ok(compile(script,atlas).errors.length)
});
test('草稿隔离、玩家只读、完整发布、损坏文件、旧客户端、版本切换和重启',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'free-city-qa-'));
 const server=makeServer(dir);
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>{server.close();fs.rmSync(dir,{recursive:true,force:true})});
 const host='http://127.0.0.1:'+server.address().port;
 const get=p=>fetch(host+p),read=async p=>(await get(p)).json();
 const admin=await (await get('/edit/')).text(),key=admin.match(/name="local" content="([a-f0-9]+)"/)[1];
 function put(op,doc,base,version,secret=key){
  return fetch(host+'/api/'+op,{method:'POST',headers:{'content-type':'application/json',Origin:host,'X-Editor-Key':secret},body:JSON.stringify({doc,version,base})})
 }
 const old=(await read('/api/current')).version;
 assert.equal((await put('publish',seed,old,null,'guest')).status,403);
 const w=draft();w.name='临时版本';w.objects[0].name='机场南门';
 assert.ok((await put('draft',w,old)).ok);
 assert.equal((await read('/api/project')).world.name,w.name);
 assert.equal((await read('/api/current')).version,old);
 const invalid=draft();invalid.roads[1].to={node:'lost'};
 assert.equal((await put('publish',invalid,old)).status,400);
 assert.equal((await read('/api/current')).version,old);
 assert.ok((await put('publish',w,old)).ok);
 const v=(await read('/api/current')).version;
 assert.notEqual(v,old);
 assert.equal((await read('/v/'+v+'/world.json')).objects[0].name,'机场南门');
 assert.equal((await read('/v/'+old+'/world.json')).objects[0].name,seed.objects[0].name);
 assert.equal((await put('publish',seed,old)).status,400);
 assert.ok((await put('rollback',null,v,old)).ok);
 for(const name of ['world.json','network.json']){
  const f=path.join(dir,v,name),raw=fs.readFileSync(f);
  fs.writeFileSync(f,'{}');assert.equal((await get('/v/'+v+'/manifest.json')).status,400);
  assert.equal((await put('rollback',null,old,v)).status,400);
  fs.unlinkSync(f);assert.equal((await get('/v/'+v+'/'+name)).ok,false);
  fs.writeFileSync(f,raw);assert.equal((await read('/api/current')).version,old)
 }
 assert.ok((await put('rollback',null,old,v)).ok);
 assert.equal(makeServer(dir).db.current().version,v);
 const html=await (await get('/play/')).text();
 assert.ok(html.includes('city-loader-v1'));
 assert.ok(!html.includes('https://cdn.jsdelivr.net/npm/three@'));
 for(const url of [...html.matchAll(/from '(\/vendor\/[^']+)'/g)].map(m=>m[1]).concat('/vendor/three.module.js','/vendor/BufferGeometryUtils.js')){
  assert.equal((await get(url)).status,200,url)
 }
});
test('兼容五区、城市入口、街道交叉、立交与街区连接',()=>{
 const seedCopy=draft();
 assert.equal(seedCopy.regions.filter(r=>r.native).length,5);
 const gates=seedCopy.roads.flatMap(r=>[r.from,r.to]).filter(e=>e.area);
 assert.equal(gates.length,4);
 const ids=[...new Set(gates.map(e=>e.area))];
 assert.equal(ids.length,2);
 for(const id of ids)assert.equal(gates.filter(g=>g.area===id).length,2);
 const wrong=structuredClone(seedCopy);
 wrong.nodes[0].p[1]=1200;assert.ok(compile(wrong,atlas).errors.length);
 const invalid=structuredClone(seedCopy);
 invalid.roads[0].from.side='blind';assert.ok(compile(invalid,atlas).errors.length);
 const testDoc=draft();
 const node=testDoc.nodes[0];
 testDoc.nodes.push({...node,id:'qa-port',dead:true,p:[310,4,440]});
 const road={...testDoc.roads[0],id:'qa-link',from:{node:node.id},to:{node:'qa-port'},via:[]};
 testDoc.roads.push(road);
 const result=compile(testDoc,atlas);
 assert.ok(result.errors.some(e=>e.msg.includes('交叉未设路口')),JSON.stringify(result.errors));
 const badPreview=draft();badPreview.spawn.at=3;assert.ok(compile(badPreview,atlas).errors.length);
 const misplaced=draft();misplaced.areas=misplaced.regions;misplaced.regions=[];assert.ok(compile(misplaced,atlas).errors.length)
});