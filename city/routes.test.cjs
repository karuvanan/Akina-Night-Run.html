'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const atlas=require('./basemap.json'),seed=require('./harbour.json'),api=require('./core.js');
const network=require('./routes.js');
const graph=api.compile(seed,atlas);
const nav=network(graph,atlas,api);
const street=(id,k=.5)=>nav.spot(nav.roads.get(id),nav.roads.get(id).length*k);
const [entry,avenue,gate,east,west,night,dock,water,view]=seed.roads.map(r=>r.id);

test('导航覆盖街区、原生支路与两个服务点，错误转弯重算',()=>{
 assert.deepEqual(graph.errors,[]);
 const src=street(entry),end=nav.destinations[2],plan=nav.route(src,end);
 assert.deepEqual(plan.legs.map(a=>a.way.key),[entry,avenue,gate]);
 assert.deepEqual(nav.at(plan,plan.length).p,end.p);
 assert.equal(nav.route(street(night,.75),end).legs[1].way.key,water);
 assert.equal(nav.route(street(dock),end).legs[0].dir,-1);
 for(const dst of nav.destinations){
  const forward=nav.route(src,dst),back=nav.route(dst,src);
  assert.ok(forward&&back,dst.name);
  assert.ok(Math.abs(forward.length-back.length)<.01);
  let loc=src;
  for(let d=1;d<=forward.length;d+=2){
   const p=nav.at(forward,d);assert.ok(api.dist(loc.p,p.p)<2.35,dst.name);loc=p
  }
 }
 assert.equal(nav.destinations.filter(p=>p.type!=='street').length,2);
 const external=nav.route(nav.destinations[0],nav.destinations[3]);
 assert.ok(external.legs.some(x=>x.way.area)&&external.legs.some(x=>!x.way.area));
 assert.equal(nav.route(src,nav.spot(nav.roads.get(nav.main(seed.regions[0].id)),35)),null)
});
test('单行街约束转向，替代路径仍然可走，桥面不连接桥下',()=>{
 const local=structuredClone(seed);
 local.roads.find(r=>r.id===avenue).flow='forward';
 const n=network(api.compile(local,atlas),atlas,api);
 const w=n.roads.get(avenue);
 const detour=n.route(n.spot(w,600),n.spot(w,30));
 assert.ok(detour.length>w.length);
 assert.ok(detour.legs.some(e=>e.way.key===water));
 assert.ok(detour.legs.filter(e=>e.way===w).every(e=>e.dir===1));
 assert.equal(n.route(null,n.destinations[0]),null);
 const fly=structuredClone(graph);
 const path=fly.paths.get(night);
 // Crossing points in the middle of a lane do not create extra nodes.
 path.points.splice(3,0,[...nav.roads.get(avenue).points[12].slice(0,3),path.points[3][3]-.1]);
 path.points[3][1]+=8;
 const elevated=network(fly,atlas,api);
 assert.equal(elevated.roads.get(night).cuts.length,2);
 assert.equal(elevated.roads.get(avenue).cuts.length,2)
});
test('同一终点可选不同线路，目标改道后从对手所在位置连续重算',()=>{
 const src=street(entry),end=nav.destinations[2];
 const standard=nav.route(src,end),alternative=nav.route(src,end,undefined,avenue);
 assert.ok(standard.length<alternative.length);
 assert.notEqual(standard.legs[1].way,alternative.legs[1].way);
 const ai=nav.at(standard,405);
 const next=nav.route(ai,street(view,.7));
 assert.ok(next.legs.length>1);
 assert.deepEqual(nav.at(next,0).p,ai.p);
 const one=street(avenue,.8),two=street(avenue,.2);
 assert.ok(Math.abs(nav.route(one,two).length-(one.s-two.s))<.01);
 assert.equal(nav.route(one,one).length,0);
});
