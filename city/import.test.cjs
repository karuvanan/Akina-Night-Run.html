const test=require('node:test'),assert=require('node:assert/strict');
const transfer=require('./transfer.js'),core=require('./core.js');
const seed=require('./harbour.json'),atlas=require('./basemap.json');
const anchor=seed.nodes.find(n=>n.dead).id,makeGraph=require('./routes.js');
const mini={schema:"city-track-v1",name:'鹤岭',points:[[0,0],[40,72],[86,130],[165,161]],objects:[]};
const merge=src=>transfer.integrate(seed,atlas,transfer.parse(src),core,{anchor});

test('AI 示例、GeoJSON、原生五区均能并入且保留原图',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const sample=fs.readFileSync(path.join(__dirname,'workshop.js'),'utf8').split('const exampleTrack=')[1].split('};')[0];
 const loop=require('node:vm').runInNewContext('('+sample+'})');
 const expected=JSON.stringify(seed);
 const tmp=merge(JSON.parse(JSON.stringify(loop)));
 assert.ok(tmp.preview.errors.length===0);
 assert.equal(tmp.world.regions.length,seed.regions.length+1);
 assert.equal(tmp.world.objects.length,seed.objects.length+loop.objects.length);
 assert.equal(tmp.world.spawn.road,tmp.main);
 assert.equal(tmp.world.roads.at(-1).from.node,tmp.world.roads.at(-1).to.node);
 const topology=makeGraph(tmp.preview,atlas,core);
 const a=topology.roads.get(seed.spawn.road),b=topology.roads.get(tmp.main);
 assert.ok(topology.route(topology.spot(a,30),topology.spot(b,12)).legs.some(x=>x.way.key===tmp.link));
 assert.ok(topology.route(topology.spot(b,36),topology.spot(a,30)));
 const line=merge({type:'LineString',coordinates:[[101.47,3.4,250],[101.47,3.399,251],[101.47,3.398,252]]});
 assert.ok(Math.abs(line.length-222.64)<1);
 for(const row of require('../tracks/catalog.json').tracks){
  const result=merge(require('../tracks/'+row.file));
  assert.ok(result.preview.paths.has(result.main),row.id);
  assert.equal(result.preview.errors.length,0);
  assert.notEqual(result.main,row.id)
 }
 assert.equal(JSON.stringify(seed),expected)
});
test('拒绝错误字段、同高自交和不兼容地图包',()=>{
 assert.throws(()=>merge({...mini,points:[[0,0],[3,null]]}));
 assert.throws(()=>merge({...mini,points:[[0,0],[0,0],[0,0]]}));
 assert.throws(()=>merge({...mini,flow:'forward'}));
 assert.throws(()=>merge({...mini,objects:[{kind:'script',name:'x',at:.5,side:'right',size:5}]}));
 assert.throws(()=>merge({...mini,points:[[0,0],[61,79],[0,79],[61,0]]}));
 assert.throws(()=>merge({...mini,schema:'other'}));
 assert.equal(transfer.parse(seed).format,'project')
});

test('发布与回滚写入临时完整版。禁止发布错误地图，禁止导入外部路径',async t=>{
 const {makeServer}=require('./server.cjs'),packer=require('./bake.cjs');
 const fs=require('node:fs'),path=require('node:path'),dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'city-stage-'));
 const html=path.join(dir,path.basename(packer.game));
 fs.copyFileSync(packer.game,html);
 const content=()=>fs.readFileSync(html,'utf8');
 const snapshot=()=>packer.embedded(content());
 const server=makeServer(path.join(dir,'store'),html);
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 t.after(()=>{server.close();fs.rmSync(dir,{recursive:true,force:true})});
 const origin='http://127.0.0.1:'+server.address().port;
 const auth=(await(await fetch(origin+'/edit/')).text()).match(/name="local" content="([a-f0-9]+)"/)[1];
 const get=async name=>(await fetch(origin+name)).json();
 const head=await get('/api/current');
 async function post(op,doc,version){
  const current=await get('/api/current');
  return fetch(origin+'/api/'+op,{method:'POST',headers:{Origin:origin,'content-type':'application/json','X-Editor-Key':auth},body:JSON.stringify({base:current.version,doc,version})})
 }
 const next=merge(mini).world;
 next.regions.at(-1).description='Price $& </script><script>throw new Error(1)</script>';
 const original=content();
 assert.ok((await post('draft',next)).ok);assert.equal(content()===original,true);
 assert.ok((await post('publish',next)).ok);
 assert.deepEqual(snapshot(),next);
 assert.equal(content().includes(next.regions.at(-1).description),false);
 assert.equal((await post('publish',{...next,nodes:[]})).status,400);
 assert.deepEqual(snapshot(),next);
 assert.ok((await post('rollback',null,head.version)).ok);
 assert.equal(content()===original,true);
 assert.equal((await fetch(origin+'/api/inbox?read='+encodeURIComponent('tracks/../../city/server.cjs'))).status,400);
 const names=await get('/api/inbox');
 assert.ok(!names.files.some(x=>require('../tracks/catalog.json').tracks.some(y=>y.file===x.name)&&!x.path.startsWith('tracks/inbox/')))
});
