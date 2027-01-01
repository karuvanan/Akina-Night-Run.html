/* World coordinates [east, elevation, south] in metres. Browser + publishing server. */
(function(root){
 'use strict';
 const id=/^[a-z][a-z0-9_-]{0,60}$/,finite=Number.isFinite;
 const dot=(p,q)=>p[0]*q[0]+p[2]*q[2],delta=(p,q)=>p.map((x,i)=>x-q[i]);
 const mix=(p,q,t)=>p.map((x,i)=>x+(q[i]-x)*t);
 const dist=(p,q)=>Math.hypot(p[0]-q[0],p[2]-q[2]);
 const clamp=(n,l,h)=>Math.min(h,Math.max(l,n));
 const okID=k=>typeof k==='string'&&id.test(k);
 function transform(r,p,inv=false){
  const a=r.angle*Math.PI/180*(inv?-1:1),c=Math.cos(a),s=Math.sin(a);
  const x=p[0]-(inv?r.x:0),z=p[2]-(inv?r.z:0);
  return [x*c+z*s+(inv?0:r.x),p[1]+(inv?-r.y:r.y),z*c-x*s+(inv?0:r.z)]
 }
 function station(points,s){
  let i=0,n=points.length-1;
  while(n-i>1){const j=(i+n)>>1;if(points[j][3]<=s)i=j;else n=j}
  const a=points[i],b=points[n];
  return mix(a,b,clamp((s-a[3])/(b[3]-a[3]||1),0,1))
 }
 function nearest(points,x,z){
  let best=Infinity,r;
  for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i],dx=b[0]-a[0],dz=b[2]-a[2];
   const t=clamp(((x-a[0])*dx+(z-a[2])*dz)/(dx*dx+dz*dz||1),0,1);
   const d2=(x-a[0]-dx*t)**2+(z-a[2]-dz*t)**2;
   if(d2<best){best=d2;r={p:mix(a,b,t),i,d:Math.sqrt(d2),yaw:Math.atan2(dx,dz)}}
  }
  return r
 }
 function smooth(a){
  const out=[a[0].slice()];out[0][3]=0;
  for(let i=1;i<a.length;i++){
   const b=a[i-1],c=a[i],p=a[i-2]||b,q=a[i+1]||c,L=dist(b,c);
   const n=Math.ceil(L/3);
   for(let j=1;j<=n;j++){
    const t=j/n,h=t*t*(3-2*t);
    const v=[0,1,2].map(k=>b[k]+(c[k]-b[k])*h+t*(1-t)*L*((1-t)*(c[k]-p[k])/Math.max(1,dist(c,p))-t*(q[k]-b[k])/Math.max(1,dist(q,b))));
    const last=out.at(-1);v[3]=last[3]+dist(last,v);
    if(v[3]-last[3]>.001)out.push(v)
   }
  }
  return out
 }
 function compile(doc,base){
  const errors=[],warnings=[],regions=new Map(),nodes=new Map(),paths=new Map(),places=[],ids=new Set();
  const error=(ref,msg)=>{if(errors.length<90)errors.push({ref,msg})};
  const warn=(ref,msg)=>{if(warnings.length<48)warnings.push({ref,msg})};
  const label=n=>typeof n==='string'&&n.trim()&&n.length<=48&&!/[<>\x00-\x1f]/.test(n);
  const vec=p=>Array.isArray(p)&&p.length===3&&p.every(v=>finite(v)&&Math.abs(v)<90000)&&Math.abs(p[1])<=4000;
  const check=o=>{
   if(!o||!okID(o.id)||ids.has(o.id)||!label(o.name)){error(o?.id,'名称或编号无效 / 编号重复');return false}
   ids.add(o.id);return true
  };
  const bad=()=>({errors,warnings,regions,nodes,paths,places});
  if(doc?.schema!==1||!label(doc.name)||!['regions','nodes','roads','objects'].every((k,i)=>Array.isArray(doc[k])&&doc[k].length<=[48,550,400,900][i])){
   error('world','地图版本、名称、数量或数组格式错误');return bad()
  }
  for(const r of doc.regions){
   if(!check(r))continue;
   if(!vec([r.x,r.y,r.z])||!finite(r.angle)||Math.abs(r.angle)>3600||r.native!==Object.hasOwn(base,r.id))error(r.id,'地区坐标、类型或旋转无效');
   regions.set(r.id,r)
  }
  for(const k of Object.keys(base))if(!regions.has(k))error(k,'缺少原赛道');
  if(errors.length)return bad();
  const local=(area,p)=>transform(regions.get(area),p);
  for(const node of doc.nodes){
   if(!check(node))continue;
   if(!regions.has(node.area)||typeof node.dead!=='boolean'||!vec(node.p)){error(node.id,'路口缺少地区或坐标');continue}
   nodes.set(node.id,{...node,pos:local(node.area,node.p),links:[]})
  }
  function end(e,r){
   if(e&&nodes.has(e.node))return nodes.get(e.node).pos;
   const path=base[e?.area]?.roads?.[e?.edge];
   if(!path||!Array.isArray(path.points)||!regions.has(e.area)||!finite(e.s)||e.s<0||e.s>path.points.at(-1)[3]||!['left','right','either'].includes(e.side)){
    error(r.id,'接口未吸附或原道路不存在');return
   }
   return local(e.area,station(path.points,e.s))
  }
  let total=0;
  for(const r of doc.roads){
   if(!check(r))continue;
   if(!regions.has(r.area)||!Array.isArray(r.via)||r.via.length>1024||!r.via.every(vec)||!finite(r.width)||r.width<6||r.width>28||
      !['street','ramp','bridge'].includes(r.kind)||!['both','forward','reverse'].includes(r.flow)||!['both','left','right','none'].includes(r.rails)){
    error(r.id,'检查地区、宽度 (6–28 m)、高程、方向和边界类型');continue
   }
   const a=end(r.from,r),b=end(r.to,r);if(!a||!b)continue;
   const pts=[a,...r.via.map(q=>local(r.area,q)),b];
   let size=0,invalid=false;
   for(let i=1;i<pts.length;i++){
    const d=dist(pts[i],pts[i-1]);size+=d;
    if(d<1||d>8000){error(r.id,'控制点重复或距离超过 8 km · '+i);invalid=true;break}
   }
   if(invalid)continue;
   if((total+=size)>90000){error(r.id,'新增道路合计超过 90 km');break}
   const points=smooth(pts);
   let grade=0,bend=0;
   for(let j=1;j<points.length;j++){
    const q=points[j],p=points[j-1];
    grade=Math.max(grade,Math.abs(q[1]-p[1])/(q[3]-p[3]));
    if(j>1){
     const a=delta(p,points[j-2]),b=delta(q,p);
     bend=Math.max(bend,Math.acos(clamp(dot(a,b)/((q[3]-p[3])*(p[3]-points[j-2][3])),-1,1)))
    }
   }
   if(grade>.48)error(r.id,'道路错层或陡坡超过 48%，请延长坡道');
   else if(grade>.15)warn(r.id,'最大坡度 '+(grade*100).toFixed(1)+'%');
   if(bend>.75)error(r.id,'急折造成路面折叠，请拉开控制点');
   else if(bend>.20)warn(r.id,'急弯，建议放缓曲线');
   if(r.width<8)warn(r.id,'窄路，注意会车空间');
   const item={...r,points,length:points.at(-1)[3],control:pts};
   paths.set(r.id,item);
   for(const [i,e]of [r.from,r.to].entries()){
    const node=nodes.get(e.node);
    if(node){node.links.push({road:r.id,end:i});continue}
    if(e.side==='either')continue;
    const ref=base[e.area].roads[e.edge].points,v=station(ref,e.s+2),u=station(ref,e.s-2);
    const q=transform(regions.get(e.area),pts[i?pts.length-2:1],true);
    const side=(q[0]-u[0])*(v[2]-u[2])-(q[2]-u[2])*(v[0]-u[0]);
    if(side*(e.side==='right'?1:-1)>1)error(r.id,'接入侧与道路走向不符，检查左右开口')
   }
  }
  if(!paths.size)error('world','至少需要一条可试玩的道路');
  for(const n of nodes.values()){
   if(!n.links.length)warn(n.id,'孤立路口');
   if(n.links.length===1&&!n.dead)error(n.id,'未连接，请接另一条道路或标为尽头路');
   if(n.links.length>1){
    const edges=n.links.map(t=>paths.get(t.road));
    if(edges.every((e,i)=>e.flow===(n.links[i].end?'forward':'reverse')))error(n.id,'单行道路没有可用出口');
    if(Math.max(...edges.map(e=>e.width))-Math.min(...edges.map(e=>e.width))>5)warn(n.id,'路口宽度突变')
   }
  }
  const reachable=new Set();
  for(const r of paths.values())if(!r.from.node||!r.to.node)reachable.add(r.id);
  for(const id of reachable)for(const e of [paths.get(id).from,paths.get(id).to])
   for(const link of nodes.get(e.node)?.links||[])reachable.add(link.road);
  for(const k of paths.keys())if(!reachable.has(k))error(k,'孤立道路，请连接原赛道');
  // A crossing in plan view is not a junction. At the same elevation it
  // needs an explicit graph node. A high enough overpass remains separate.
  const checked=new Set(),tiles=new Map();
  function testCross(A,B){
   const {a,b,road:r}=A,{a:c,b:d,road:s}=B;
   if(r===s&&Math.abs(a[3]-c[3])<20)return;
   const mx=b[0]-a[0],mz=b[2]-a[2],nx=d[0]-c[0],nz=d[2]-c[2],det=mx*nz-mz*nx;
   if(Math.abs(det)<1e-7)return;
   const dx=c[0]-a[0],dz=c[2]-a[2];
   const f=(dx*nz-dz*nx)/det,h=(dx*mz-dz*mx)/det;
   if(f<0||f>1||h<0||h>1)return;
   const lower=mix(a,b,f),upper=mix(c,d,h),dy=Math.abs(lower[1]-upper[1]);
   if(dy>=5.2)return;
   for(const v of [r.from,r.to]){
    if(v.node&&(s.to.node===v.node||s.from.node===v.node)&&dist(nodes.get(v.node).pos,lower)<16)return;
    if(!v.node&&[s.to,s.from].some(e=>v.edge===e.edge&&v.area===e.area&&Math.abs(e.s-v.s)<2)&&dist(end(v,r),lower)<13)return
   }
   const pair=[r.id,s.id].sort().join('/');
   if(checked.has(pair))return;checked.add(pair);
   error(r.id,(dy<.7?'交叉未设路口，请用路口工具分段连接':'桥下净空不足 5.2 m')+' · '+s.name+' / '+Math.round(lower[3])+' m')
  }
  for(const r of paths.values()){
   for(let i=1;i<r.points.length;i++){
    const a=r.points[i-1],b=r.points[i],piece={a,b,road:r};
    for(let x=Math.floor(Math.min(a[0],b[0])/20);x<=Math.floor(Math.max(a[0],b[0])/20);x++)for(let z=Math.floor(Math.min(a[2],b[2])/20);z<=Math.floor(Math.max(a[2],b[2])/20);z++){
     const key=x*65536+z;let box=tiles.get(key);
     if(!box){box=[];tiles.set(key,box)}
     for(const other of box)testCross(piece,other);
     if(box.length<120)box.push(piece);else if(box.length===120){error(r.id,'路口密度过高，请处理重叠道路');box.push(piece)}
    }
   }
  }
  for(const o of doc.objects){
   if(!check(o))continue;
   if(!regions.has(o.area)||!vec(o.p)||!finite(o.angle)||!['sign','tree','lamp','house','station','garage','rail'].includes(o.kind)||!finite(o.size)||o.size<1||o.size>70){
    error(o.id,'场景属性不完整');continue
   }
   const p=local(o.area,o.p);places.push({...o,pos:p});
   if(o.kind==='sign')continue;
   const clearance=o.kind==='house'?o.size*.72:['station','garage'].includes(o.kind)?o.size*.63:o.kind==='rail'?o.size/2:.75;
   const blocked=r=>{const near=nearest(r.points,p[0],p[2]);return near&&near.d<clearance+r.width/2&&Math.abs(p[1]-near.p[1])<4};
   for(const road of paths.values())if(blocked(road)){error(o.id,'占用道路 · '+road.name);break}
   for(const [key,area]of regions)if(area.native){
    const q=transform(area,p,true);
    if(Object.values(base[key].roads).some(r=>{
     const near=nearest(r.points,q[0],q[2]);
     return near.d<clearance+r.width*.5&&Math.abs(q[1]-near.p[1])<4
    })){error(o.id,'占用原赛道 · '+area.name);break}
   }
  }
  if(doc.spawn&&(!paths.has(doc.spawn.road)||!finite(doc.spawn.at)||doc.spawn.at<0||doc.spawn.at>1||typeof doc.spawn.reverse!=='boolean'))error('spawn','出生点不在道路上');
  return bad()
 }
 const api={compile,transform,nearest,station,dist,clamp,mix};
 if(typeof module==='object'&&module.exports)module.exports=api;else root.CityRoads=api
})(globalThis);
