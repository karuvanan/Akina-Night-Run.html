// Portable track inputs use [east,south,height,width]. Convert to editor
// metres exactly once. Only constructed fields are carried into the world.
(function(root){
'use strict';
function identify(src){
 if(src?.schema===1&&Array.isArray(src.regions))return 'project';
 if(src?.type==='Feature')src=src.geometry;
 if(src?.type==='LineString')return 'geo';
 if(src?.type==='FeatureCollection'){
  if(!Array.isArray(src.features)||src.features.length!==1||src.features[0]?.geometry?.type!=='LineString')throw Error('GeoJSON 请先按行驶顺序合为一条 LineString');
  return 'geo'
 }
 if(Array.isArray(src?.segments))return 'segments';
 if(Array.isArray(src?.points)||Array.isArray(src))return 'points';
 throw Error('请选择含 points、segments 或单条 GeoJSON LineString 的赛道文件')
}
function parse(src,filename='road.json'){
 const format=identify(src);
 if(format==='project')return {format,world:src,name:src.name};
 const val=src.type==='FeatureCollection'?src.features[0]:src;
 const geo=val.type==='Feature'?val.geometry:val;
 const name=String(src.name||val.properties?.name||filename.replace(/\.json$/i,'')).trim();
 if(!name||name.length>48||/[<>\x00-\x1f]/.test(name))throw Error('请用 1 至 48 个普通字符命名赛道');
 if(src.schema!==undefined&&src.schema!=='city-track-v1')throw Error('地图格式不兼容，请使用 city-track-v1');
 const circuit=src.closed??(src.type==='circuit');
 if(typeof circuit!=='boolean')throw Error('closed 必须是 true 或 false');
 const raw=format==='geo'?geo.coordinates:format==='segments'?src.segments.flat():src.points||src;
 if(!Array.isArray(raw)||raw.length<2||raw.length>12000)throw Error('赛道需要 2 至 12000 个坐标点');
 const arr=[];
 for(const [i,v] of raw.entries()){
  if(!Array.isArray(v)||v.length<2||v.length>4||!v.every(Number.isFinite))throw Error('第 '+(i+1)+' 个点应为 [X,Z,高度,宽度] 数字数组');
  if(format==='geo'&&(Math.abs(v[0])>180||Math.abs(v[1])>85))throw Error('GeoJSON 需要经度、纬度，可选高程');
  const x=v[0]-raw[0][0],z=v[1]-raw[0][1];
  const p=[format==='geo'?x*111320*Math.cos(raw[0][1]*Math.PI/180):x,(v[2]??raw[0][2]??0)-(raw[0][2]??0),format==='geo'?-z*111320:z];
  if(!p.every(Number.isFinite))throw Error('坐标超出可用范围');
  arr.push(p)
 }
 const gap=(p,q)=>Math.hypot(p[0]-q[0],p[2]-q[2]);
 let total=0;
 for(let i=1;i<arr.length;i++)total+=gap(arr[i-1],arr[i]);
 if(circuit)total+=gap(arr.at(-1),arr[0]);
 const measured=src.lapM||src.lapMeters||(Array.isArray(src.sectionLengths)?src.sectionLengths.reduce((a,b)=>a+b,0):0);
 const factor=src.schema==='city-track-v1'||format==='geo'||!measured?1:measured/total;
 const width=src.width??raw[0][3]??12;
 if(!Number.isFinite(width)||width<6||width>28)throw Error('道路宽度需在 6 至 28 米之间');
 if(src.flow!==undefined&&!['both','forward','reverse'].includes(src.flow))throw Error('flow 只接受 both、forward 或 reverse');
 if(!circuit&&src.flow&&src.flow!=='both')throw Error('只有一个出入口的开放路线需要双向通行');
 const objects=src.objects??[];
 if(!Array.isArray(objects)||objects.length>500)throw Error('objects 需要数组，最多 500 个物件');
 const props=objects.map((o,i)=>{
  if(!o||!['sign','tree','house','station','garage','lamp','rail'].includes(o.kind)||!Number.isFinite(o.at)||o.at<0||o.at>1||!['left','right'].includes(o.side)||!Number.isFinite(o.size)||o.size<1||o.size>65||typeof o.name!=='string'||!o.name.trim()||o.name.length>48||/[<>\x00-\x1f]/.test(o.name))throw Error('第 '+(i+1)+' 个场景物件需检查名称、类型、大小、位置与左右侧');
  return {name:o.name,size:o.size,kind:o.kind,at:o.at,side:o.side}
 });
 if(src.landmarks&&Array.isArray(src.landmarks)){
  for(const o of src.landmarks.slice(0,65))if(Number.isInteger(o?.at)&&arr[o.at]&&typeof o.name==='string'&&o.name.trim()&&!/[<>\x00-\x1f]/.test(o.name)){
   props.push({name:o.name.slice(0,46),kind:'sign',index:o.at,side:'right',size:7})
  }
 }
 if(!Number.isFinite(total)||total<=0||!Number.isFinite(factor)||factor<=0)throw Error('道路长度无效');
 return {format,name,src:arr,width,flow:src.flow||'both',closed:circuit,factor,props,length:total*factor,
  style:['rainforest','city','coast','neon'].includes(src.style)?src.style:'city',
  description:typeof src.description==='string'?src.description.slice(0,640):'',
  credits:Array.isArray(src.sources)?src.sources.filter(x=>typeof x==='string').slice(0,20).map(x=>x.slice(0,370)):[]}
}
function integrate(doc,atlas,entry,api,options={}){
 const graph=api.compile(doc,atlas);
 if(graph.errors.length)throw Error('请先修复工程 · '+graph.errors[0].msg);
 const {name,width,flow,style}=entry,closed=options.closed??entry.closed,scale=options.scale??entry.factor;
 if(!Number.isFinite(scale)||scale<=0||scale>1000)throw Error('请检查米制比例');
 if(!closed&&flow!=='both')throw Error('开放式单出口需要双向行驶');
 const pt=entry.src.map(p=>[p[0]*scale,p[1],p[2]*scale]);
 const d=api.dist;
 let points=[];
 for(const v of pt)if(!points.length||d(points.at(-1),v)>1.3)points.push(v);
 if(closed&&points.length&&d(points[0],points.at(-1))<2.2)points.pop();
 if(points.length<(closed?4:2))throw Error('有效点不足。请加大点距或增加控制点');
 if(points.some(p=>Math.abs(p[0])>85000||Math.abs(p[2])>85000||Math.abs(p[1])>3500))throw Error('坐标跨度过大，请核对单位与比例');
 // Use the supporting line of a loop to approach it from outside.
 if(closed){
  const i=points.reduce((a,v,j)=>v[0]<points[a][0]?j:a,0);
  points=points.slice(i).concat(points.slice(0,i))
 }
 const start=points[0];
 points=points.map(v=>v.map((x,i)=>x-start[i]));
 const length=points.slice(1).reduce((v,p,i)=>v+d(p,points[i]),0)+(closed?d(points.at(-1),points[0]):0);
 if(length<25||length>91000)throw Error('请检查实际长度，需在 25 米至 90 公里之间');
 const idSet=new Set([...doc.regions,...doc.nodes,...doc.roads,...doc.objects].map(o=>o.id));
 let serial=1;
 const tag=(k)=>{let id;do{id='add-'+k+'-'+serial++}while(idSet.has(id));idSet.add(id);return id};
 const area=tag('zone'),a=tag('in'),b=closed?a:tag('end'),main=tag('line'),link=tag('link');
 const world=JSON.parse(JSON.stringify(doc));
 const label=name.slice(0,38);
 const zone={id:area,name,x:0,y:0,z:0,angle:0,native:false,style,credits:entry.credits,description:entry.description};
 const edge=(id,title)=>({id,name:title,area,width,kind:'street',flow:'both',rails:'none',via:[]});
 const targetId=options.anchor;
 const orig=graph.nodes.get(targetId);
 let connection,origin,initial;
 if(orig){
  connection={node:orig.id};origin=orig.pos;
  const gate=orig.links[0];
  if(gate){
   const w=graph.paths.get(gate.road),y=api.station(w.points,gate.end?w.length-14:14);
   initial=Math.atan2(origin[0]-y[0],origin[2]-y[2])
  }else initial=0
 }else{
  const reg=graph.regions.get(targetId);
  if(!reg?.native)throw Error('请选择现有路口或原地区主线');
  const lane=atlas[reg.id].roads.main.points;
  const s=options.at??lane.at(-1)[3]*.25;
  if(!Number.isFinite(s)||s<0||s>lane.at(-1)[3])throw Error('接口里程超出原道路');
  connection={area:reg.id,edge:'main',s,side:'either'};
  const get=n=>api.transform(reg,api.station(lane,n)),p=get(s-4),v=get(s+4);
  initial=Math.atan2(v[0]-p[0],v[2]-p[2])+Math.PI/2;origin=get(s)
 }
 // Divide long lines without turning every shape point into a road junction.
 const stop={id:a,area,name:label+'入口',p:[0,0,0],dead:false};
 const terminal={id:b,area,name:label+'终点',p:points.at(-1),dead:true};
 world.regions.push(zone);world.nodes.push(stop);if(!closed)world.nodes.push(terminal);
 const paths=[];
 for(let i=0;i<points.length-1;){
  let end=Math.min(i+1023,points.length-1);
  if(end===points.length-1&&closed)end++;
  const last=end>=points.length-1;
  const to=last?b:tag('split');
  if(!last)world.nodes.push({id:to,area,name:label+'路口 '+paths.length,p:points[end],dead:false});
  const path={...edge(paths.length?tag('line'):main,label+(paths.length?' · '+(paths.length+1):'')),from:{node:paths.at(-1)?.to.node||a},to:{node:to},flow,via:points.slice(i+1,end)};
  paths.push(path);i=end
 }
 const bridge={...edge(link,label+' · 接入路'),from:connection,to:{node:a}};
 world.roads.push(bridge,...paths);
 const reverse=flow==='reverse';
 world.spawn={road:main,at:reverse?.88:.12,reverse};
 const span=Math.min(6000,Math.max(...points.map(p=>Math.hypot(p[0],p[2]))));
 const direction=closed?Math.PI/2:Math.atan2(points[1][0],points[1][2]);
 const coins=entry.props.map(()=>tag('prop'));
 // Index the short native road chords once, then evaluate only the
 // neighbouring buckets for every tested position (including flyovers).
 const tiles=new Map();
 for(const reg of graph.regions.values())if(reg.native){
  for(const edge of Object.values(atlas[reg.id].roads)){
   const pts=edge.points.map(q=>[...api.transform(reg,q),q[3]]);
   for(let i=1;i<pts.length;i++){
    const a=pts[i-1],b=pts[i];
    for(let x=Math.floor((Math.min(a[0],b[0])-38)/64);x<=Math.floor((Math.max(a[0],b[0])+38)/64);x++)
     for(let z=Math.floor((Math.min(a[2],b[2])-38)/64);z<=Math.floor((Math.max(a[2],b[2])+38)/64);z++){
      const key=x*65536+z;
      if(!tiles.has(key))tiles.set(key,[]);
      tiles.get(key).push({pair:[a,b],area:reg.id,half:edge.width*.5})
     }
   }
  }
 }
 const nearStock=(v,radius,skip)=>tiles.get(Math.floor(v[0]/64)*65536+Math.floor(v[2]/64))?.some(seg=>{
  if(seg.area===skip)return false;
  const n=api.nearest(seg.pair,v[0],v[2]);
  return n.d<radius+seg.half&&Math.abs(n.p[1]-v[1])<5.2
 });
 const gates=graph.nodes.get(targetId);
 if(!gates&& !connection.area)throw Error('连接口未找到');
 let error,tries=0;
 const offsets=[0,.51,-.51,1.02,-1.02,1.57,-1.57,2.14,-2.14,Math.PI];
 for(const rise of [0,22])for(const rot of offsets){
  for(const reach of [Math.max(100,Math.min(320,span*.14)),Math.max(225,span*.53),span+120,Math.max(1400,span*1.55)]){
   if(rise&&reach<148)continue;
   const theta=initial+rot;
   Object.assign(zone,{x:origin[0]+reach*Math.sin(theta),y:origin[1]+rise,z:origin[2]+reach*Math.cos(theta),angle:(theta-direction)*180/Math.PI});
   if(Math.hypot(zone.x,zone.z)>88000)continue;
   world.objects.length=doc.objects.length;
   bridge.kind=rise?'ramp':'street';
   const g=api.compile(world,atlas);
   if(g.errors.length){
    error=g.errors[0].msg;
    if(g.errors.some(x=>paths.some(r=>r.id===x.ref)&&/急折|坡|控制点/.test(x.msg)))break;
    continue
   }
   const list=paths.map(r=>g.paths.get(r.id));let sum=0;
   const roadAnchors=list.map(r=>{const off=sum;sum+=r.length;return {r,off}});
   // Preserve object stations even when a loop has been rotated for the connector.
   const inv=v=>api.transform(zone,v,true);
   tries++;
   let overlap=false;
   for(const {r} of [...roadAnchors,{r:g.paths.get(link)}])for(let j=0;j<r.points.length;j+=3){
    const v=r.points[j];
    overlap=nearStock(v,width*.5,r.id===link&&j<9?connection.area:null);
    if(overlap)break
   }
   if(overlap){error='与原赛道重叠，请换一个接入口';continue}
   const placed=[];
   for(const [i,o] of entry.props.entries()){
    const v=entry.src[o.index??0],source=entry.src[0];
    const startPoint=api.transform(zone,[source[0]*scale-start[0],source[1]-start[1],source[2]*scale-start[2]]);
    let from=0,closest=Infinity;
    if(closed)for(const e of roadAnchors){
     const v=api.nearest(e.r.points,startPoint[0],startPoint[2]);if(v.d<closest){closest=v.d;from=e.off+v.p[3]}
    }
    let s=closed?(from+(o.at||0)*sum)%sum:(o.at||0)*sum;
    if(o.index!==undefined){
     const a=api.transform(zone,[v[0]*scale-start[0],v[1]-start[1],v[2]*scale-start[2]]);
     let smallest=Infinity;
     for(const pair of roadAnchors){const hit=api.nearest(pair.r.points,a[0],a[2]);if(hit.d<smallest){s=pair.off+hit.p[3];smallest=hit.d}}
    }
    const offset=roadAnchors.findLast(v=>v.off<=s);
    const r=offset.r,h=s-offset.off;
    const u=api.station(r.points,h-2),w=api.station(r.points,h+2),p=api.station(r.points,h);
    const side=o.side==='right'?1:-1,yaw=Math.atan2(w[0]-u[0],w[2]-u[2]);
    let position;
    for(const setback of [5,12,24,37,...(o.kind==='sign'?[-6,-14,-21,-30]:[])]){
     const gap=r.width/2+o.size*.85+Math.abs(setback);
     const q=[p[0]+side*Math.sign(setback)*gap*Math.cos(yaw),p[1],p[2]-side*Math.sign(setback)*gap*Math.sin(yaw)];
     if(nearStock(q,o.size*.8+2))continue;
     if(g.places.some(z=>api.dist(q,z.pos)<o.size*.64+z.size*.65)||placed.some(z=>api.dist(q,z.pos)<o.size*.67+z.size*.67))continue;
     if([...g.paths.values()].some(k=>api.nearest(k.points,q[0],q[2]).d<k.width*.5+o.size*.8+1))continue;
     position=q;break
    }
    if(!position)break;
    placed.push({id:coins[i],name:o.name,area,kind:o.kind,size:o.size,angle:(yaw-zone.angle*Math.PI/180)*180/Math.PI,p:inv(position),pos:position})
   }
   if(placed.length!==entry.props.length){error='场景物件过密，请拉开里程间距或减小尺寸';continue}
   for(const {pos,...o} of placed)world.objects.push(o);
   const result=api.compile(world,atlas);
   if(result.errors.length){error=result.errors[0].msg;continue}
   return {world,main,area,link,rise,length:sum,connector:g.paths.get(link).length,attempts:tries,preview:result,source:entry}
  }
 }
 throw Error('无法安全接入 · '+(error||'请更换接入口，或检查折返路段和高差'))
}
const api={identify,parse,integrate};
if(typeof module==='object'&&module.exports)module.exports=api;else root.CityTransfer=api
})(globalThis);
