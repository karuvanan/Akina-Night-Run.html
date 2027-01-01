// Directed graph. Only explicit ports, street ends and named nodes connect.
// Station pairs are split at junctions so a bridge cannot turn onto the road below.
(function(root){
'use strict';
function network(graph,atlas,api){
 const roads=new Map(),edges=new Map(),destinations=[],main=id=>id+'/main';
 const join=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
 function add(key,r,area){
  const pts=area?r.points.map(p=>[...api.transform(area,p),p[3]]):r.points;
  const way={key,area:area?.id,name:r.name,points:pts,length:pts.at(-1)[3],flow:r.flow||'both',cuts:[]};
  roads.set(key,way);
  return way
 }
 function cut(way,s,id){
  s=api.clamp(s,0,way.length);
  const match=way.cuts.find(x=>Math.abs(x.s-s)<.01);
  if(match)return match.id;
  way.cuts.push({s,id});return id
 }
 function spot(way,s){
  s=api.clamp(s,0,way.length);
  return {way,s,p:api.station(way.points,s)}
 }
 for(const [id,g] of graph.regions)if(g.native){
  const base=atlas[id].roads;
  const m=add(main(id),base.main,g);
  cut(m,0,m.key);cut(m,m.length,join(m.points[0],m.points.at(-1))<4?m.key:m.key+'$');
  for(const [key,road] of Object.entries(base))if(key!=='main'){
   const w=add(id+'/'+key,road,g);
   for(const s of [0,w.length]){
    const p=spot(w,s).p,n=api.nearest(m.points,p[0],p[2]);
    const node=w.key+'@'+s;
    cut(w,s,n.d<12&&Math.abs(n.p[1]-p[1])<4?cut(m,n.p[3],node):node)
   }
  }
 }
 for(const r of graph.paths.values()){
  const w=add(r.id,r);
  for(const [i,e]of [r.from,r.to].entries()){
   const id=e.node||cut(roads.get(e.area+'/'+e.edge),e.s,'@'+r.id+i);
   cut(w,i?w.length:0,id)
  }
 }
 function arc(a,b){
  if(!edges.has(a.id))edges.set(a.id,[]);
  edges.get(a.id).push({to:b.id,leg:leg(a.way,a.s,b.s)})
 }
 const allowed=(way,d)=>way.flow==='both'||way.flow===(d>0?'forward':'reverse');
 const leg=(way,a,b)=>({way,a,b,len:Math.abs(b-a),dir:b>=a?1:-1});
 for(const w of roads.values()){
  w.cuts.sort((a,b)=>a.s-b.s);
  w.cuts.forEach((a,i)=>{
   a.way=w;
   if(!i)return;
   const prev=w.cuts[i-1];
   if(allowed(w,1))arc(prev,a);
   if(allowed(w,-1))arc(a,prev)
  })
 }
 function exits(p,end){
  const list=[];
  for(const a of p.way.cuts){
   const d=(a.s-p.s)*(end?-1:1);
   if(Math.abs(d)<.005||allowed(p.way,d))list.push({id:a.id,leg:end?leg(p.way,a.s,p.s):leg(p.way,p.s,a.s)});
   if(a.s>p.s+.005)break;
   if(a.s<p.s-.005)list.length=allowed(p.way,d)?1:0;
   if(Math.abs(d)<.005)return [list.at(-1)]
  }
  return list
 }
 // A search starts and ends inside a lane. A heading penalty is used for
 // choosing a route, never included in the reported physical distance.
 function route(src,dst,yaw,avoid){
  if(!src||!dst)return null;
  const cost=new Map(),prev=new Map(),open=new Set(),finish=exits(dst,true);
  let best=Infinity,win=null,tail;
  const weight=e=>{
   let t=e.len;
   if(e.way.key===avoid)t*=1.85;
   if(Number.isFinite(yaw)&&e.len>.01){
    const a=spot(e.way,e.a).p,b=spot(e.way,e.a+e.dir*Math.min(e.len,4)).p;
    if(Math.cos(Math.atan2(b[0]-a[0],b[2]-a[2])-yaw)<-.4)t+=38
   }
   return t
  };
  function offer(id,d,parent,e){
   if(d>=(cost.get(id)??Infinity))return;
   cost.set(id,d);prev.set(id,{parent,e});open.add(id)
  }
  if(src.way===dst.way){
   const e=leg(src.way,src.s,dst.s);
   if(!e.len||allowed(e.way,e.dir)){best=weight(e);tail=e}
  }
  for(const a of exits(src,false))offer(a.id,weight(a.leg),null,a.leg);
  while(open.size){
   let key,low=Infinity;
   for(const k of open)if(cost.get(k)<low){key=k;low=cost.get(k)}
   if(low>=best)break;
   open.delete(key);
   for(const f of finish)if(f.id===key&&low+f.leg.len<best){
    best=low+f.leg.len;win=key;tail=f.leg
   }
   for(const a of edges.get(key)||[])offer(a.to,low+a.leg.len*(a.leg.way.key===avoid?1.85:1),key,a.leg)
  }
  if(!tail)return null;
  const legs=[tail];
  while(win!==null){const item=prev.get(win);legs.push(item.e);win=item.parent}
  legs.reverse();
  return {legs:legs.filter(e=>e.len>.001),length:legs.reduce((d,e)=>d+e.len,0),dst}
 }
 function at(plan,d){
  for(const e of plan.legs){
   if(d<e.len)return {...spot(e.way,e.a+Math.max(d,0)*e.dir),dir:e.dir};
   d-=e.len
  }
  return {...plan.dst,dir:plan.legs.at(-1)?.dir||1}
 }
 function target(name,way,s,type='street'){
  if(way)destinations.push({...spot(way,s),name,type})
 }
 for(const r of graph.paths.values()){
  const w=roads.get(r.id);
  for(const [i,ref] of [r.from,r.to].entries())if(!ref.node){
   const native=roads.get(ref.area+'/'+ref.edge);
   target(r.name+' · '+native.name,native,ref.s)
  }
  if(r.from.node&&r.to.node)target(w.name,w,w.length*.54)
 }
 for(const item of graph.places)if(['station','garage'].includes(item.kind)){
  let best=Infinity,p;
  for(const r of graph.paths.values()){
   const w=roads.get(r.id),n=api.nearest(w.points,item.pos[0],item.pos[2]),d=n.d+Math.abs(n.p[1]-item.pos[1])*3;
   if(d<best){best=d;p=spot(w,n.p[3])}
  }
  if(p&&best<65)target(item.name,p.way,p.s,item.kind)
 }
 return {roads,spot,route,at,destinations,main}
}
if(typeof module==='object'&&module.exports)module.exports=network;else root.CityNetwork=network
})(globalThis);
