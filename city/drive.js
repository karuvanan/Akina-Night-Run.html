// Free City roads are in shared metre coordinates. The existing five tracks
// retain their own local frames, physics, race gates and original hub portals.
let cityLane=null,cityLayer=null,cityOwner=null,cityFollow=null,citySpatial;
const cityRoutes=[...cityGraph.paths.values()];

const cityOpenings=new Map();
for(const r of cityRoutes)for(const [i,e] of [r.from,r.to].entries()){
 if(e.node)continue;
 let list=cityOpenings.get(e.area);
 if(!list){list=[];cityOpenings.set(e.area,list)}
 const group=cityGraph.regions.get(e.area),mid=r.points[i?r.points.length-1:0];
 const inn=cityAPI.station(r.points,i?r.length-10:10);
 const road=cityBase[e.area].roads[e.edge],v=cityAPI.transform(group,inn,true);
 const lo=cityAPI.station(road.points,e.s-2),hi=cityAPI.station(road.points,e.s+2);
 const dir=Math.sign((v[0]-lo[0])*(hi[2]-lo[2])-(v[2]-lo[2])*(hi[0]-lo[0]));
 list.push({edge:e.edge,side:dir,s:e.s,range:r.width*.74+6,p:cityAPI.transform(group,mid,true),name:r.name})
}
function cityGap(id,s,side){
 const openings=cityOpenings.get(id);
 return openings?.some(g=>g.edge==='main'&&Math.abs(s-g.s)<g.range&&(!g.side||g.side===side))
}
function cityMouthClear(x,y,z){
 const list=cityOpenings.get(track.id);
 if(!list||!list.some(g=>Math.hypot(g.p[0]-x,g.p[2]-z)<50))return false;
 const q=cityQuery(cityGlobal({x,y,z}));
 return q&&q.dist<q.r.width*.5-.9
}

function cityRegion(id=track.id){return cityGraph.regions.get(id)}
function cityXYZ(p){return [p.x,p.y,p.z]}
function cityPoint(v){return {x:v[0],y:v[1],z:v[2]}}
function cityLocal(v){return cityPoint(cityAPI.transform(cityRegion(),v,true))}
function cityGlobal(p){return cityAPI.transform(cityRegion(),cityXYZ(p))}
function cityAngle(r=cityRegion()){return r.angle*Math.PI/180}
function cityQuery(q,prior=null){
 let best=null,score=Infinity;
 const rows=citySpatial?.get(Math.floor(q[0]/32)*65536+Math.floor(q[2]/32));
 if(!rows)return null;
 for(const seg of rows){
  const {a,b,dx,dz,r}=seg;
  const t=clamp(((q[0]-a[0])*dx+(q[2]-a[2])*dz)*seg.inv,0,1);
  const y=lerp(a[1],b[1],t),dy=Math.abs(q[1]-y);
  if(dy>3.25)continue;
  const x=a[0]+dx*t,z=a[2]+dz*t,dist=Math.hypot(q[0]-x,q[2]-z);
  const cost=dist+dy*2+(prior===r?0:.18);
  if(cost<score){
   score=cost;best={r,dist,p:[x,y,z],s:lerp(a[3],b[3],t),yaw:seg.yaw,
    side:(q[0]-x)*Math.cos(seg.yaw)-(q[2]-z)*Math.sin(seg.yaw),slope:(b[1]-a[1])/(b[3]-a[3])}
  }
 }
 return best
}
function cityRoadFrame(){
 const c=cityLane.c,yaw=cityLane.q.yaw-cityAngle();
 return {x:c.x-lateral*Math.cos(yaw),z:c.z+lateral*Math.sin(yaw),y:c.y,s:course,yaw,k:0,localK:0}
}
function cityActive(hit){
 const {c,q}=hit;cityLane=hit;bayCar=null;freePose=null;
 lateral=q.side;heading=wrap(c.yaw-q.yaw+cityAngle())
}
function cityNative(q,anchor){
 const w=districts.get(anchor.area),reg=cityRegion(anchor.area);
 const pos=cityPoint(cityAPI.transform(reg,q,true));
 const lane=w.marina?.locate(pos.x,pos.z,pos.y);
 let s=anchor.s,pt,dist;
 if(lane){
  pt=lane;s=lane.edge===w.marina.primary?lane.s:lane.edge.start;dist=lane.distance;
 }else{
  const near=w.nearestRoad(pos.x,pos.z);pt=near.q;s=pt.s;dist=near.d
 }
 return {w,pos,s,pt,dist,lane}
}
function cityAtMouth(v,road){
 let best;
 for(const a of [road.from,road.to]){
  if(a.node)continue;
  const near=cityNative(v,a);
  if(Math.abs(near.pt.y-near.pos.y)>2.95||near.dist>16)continue;
  if(!best||near.dist<best.dist)best=near
 }
 return best
}
function cityTakeLane(){
 if(!manualWorld()||cityLane||onRamp||linkRoad||!citySpatial)return;
 const p=driverRoad(),u=offset(p,lateral),v=cityGlobal(u);
 const q=cityQuery(v);
 if(!q||q.dist>q.r.width*.5+1.1)return;
 const n=cityAtMouth(v,q.r);
 if(!n||n.w!==activeWorld||n.dist<=q.dist+.12)return;
 const yaw=p.yaw+heading;
 if(n.dist<3.6&&Math.abs(Math.sin(yaw-n.pt.yaw))<.19)return;
 startCityRival();
 cityActive({c:{...u,yaw},q});
 announce('FREE CITY',q.r.name,1.35,'#99eccc')
}
function cityMerge(hit,c){
 const {w,s,pos}=hit,old=track.id,reg=cityRegion(w.track.id);
 const yaw=wrap(c.yaw+cityAngle()-cityAngle(reg));
 // enterDistrict rebinds terrain & road sampling. Move the live camera
 // before taking another simulation step in the new coordinate frame.
 if(w!==activeWorld){
  moveCoordinates({...c,yaw:c.yaw},{...pos,yaw});
  enterDistrict(w.track.id);roadsBudget.crossings++;
  if(duel)duel.legs++;
  announce('FREE CITY',track.name,2,'#88ffda')
 }
 course=wrapCourse(s);onRamp=false;linkRoad=null;driverEntry=null;
 const p=mainRoad(course);
 lateral=(pos.x-p.x)*Math.cos(p.yaw)-(pos.z-p.z)*Math.sin(p.yaw);
 heading=wrap(yaw-p.yaw);cityLane=null;clearBayCar();freePose=null;
 if(w.marina){
  placeOnStreet();Object.assign(bayCar,{...pos,yaw,y:hit.pt.y,hit:hit.lane,surface:'road',safe:{...pos,yaw,y:hit.pt.y}})
 }else savePose({...pos,y:hit.pt.y});

 if(old!==track.id)cityLeaderReset();
}
function driveCity(dt){
 const {c,q:prev}=cityLane,oldX=c.x,oldZ=c.z;
 const sn=Math.sin(c.yaw),cs=Math.cos(c.yaw);
 c.x+=dt*(forwardSpeed*sn+sideSpeed*cs);
 c.z+=dt*(forwardSpeed*cs-sideSpeed*sn);c.yaw=wrap(c.yaw+yawRate*dt);
 const xy=cityGlobal(c);
 let q=cityQuery(xy,prev.r)||prev;
 const near=cityAtMouth(xy,q.r);
 const dist=Math.hypot(c.x-oldX,c.z-oldZ)*Math.sign(forwardSpeed);
 if(near&&near.dist<q.dist+.08&&near.dist<(near.lane?near.lane.edge.width*.5+1:near.w.roadHalf(near.s))){
  cityMerge(near,c);tickPursuit(dt,dist);return
 }
 let blocked=false;
 for(const o of cityGraph.places){
  if(o.kind==='sign'||o.kind==='lamp')continue;
  const dx=xy[0]-o.pos[0],dz=xy[2]-o.pos[2];
  const a=o.angle*Math.PI/180,sn=Math.sin(a),co=Math.cos(a),lx=dx*co-dz*sn,lz=dx*sn+dz*co;
  const hh=o.kind==='rail'?1.1:o.kind==='tree'?o.size:['station','garage'].includes(o.kind)?6:cityRegion(o.area)?.style==='rainforest'?Math.max(5,o.size*.82):18+o.size*1.7+Math.abs(Math.sin(o.pos[0]*.2))*39;
  if(xy[1]<o.pos[1]-1.5||xy[1]>o.pos[1]+hh)continue;
  const w=o.kind==='tree'?.38:o.size*.5;
  const d=o.kind==='rail'?.18:o.kind==='tree'?.38:o.size*.43;
  if(Math.abs(lx)<1+w&&Math.abs(lz)<1+d){blocked=true;break}
 }
 // At a junction the car may use either connected strip. One-way gates
 // apply only at the entry mouth so a driver can still back out.
 if(q.r!==prev.r||prev.s<3||prev.s>prev.r.length-3){
  const nearStart=q.s<q.r.length*.5;
  const wrong=q.r.flow===(nearStart?'reverse':'forward');
  if(wrong&&(q.r!==prev.r||nearStart&&prev.s<3&&q.s>prev.s||!nearStart&&prev.s>prev.r.length-3&&q.s<prev.s))blocked=true
 }
 if(blocked){
  c.x=oldX;c.z=oldZ;forwardSpeed*=.45;sideSpeed*=.45;updateVehicleSpeed();q=prev
 }else{
  const bound=q.r.width*.5-1.04-1.17*Math.abs(Math.sin(c.yaw+cityAngle()-q.yaw));
  if(q.dist>bound){
   const local=cityLocal(q.p),nx=(c.x-local.x)/q.dist,nz=(c.z-local.z)/q.dist;
   const push=q.dist-bound;
   c.x-=nx*push;c.z-=nz*push;
   const lx=nx*cs-nz*sn,lz=nx*sn+nz*cs,closing=forwardSpeed*lz+sideSpeed*lx;
   if(closing>0){
    forwardSpeed-=1.09*closing*lz;sideSpeed-=1.09*closing*lx;yawRate*=.72;
    const side=Math.sign(q.side)||1;
    railImpact(side,side*closing,forwardSpeed,bound,dt,{...c,yaw:q.yaw-cityAngle()});
    updateVehicleSpeed()
   }
   q=cityQuery(cityGlobal(c),q.r)||prev
  }
 }
 c.y=damp(c.y,q.p[1]-cityRegion().y+.08,35,dt);
 cityActive({c,q});tickPursuit(dt,blocked?0:dist)
}
function launchCityDrive(spawn=cityProject.spawn){
 if(!spawn)return;
 if(travelModal.open){beforeNet=null;travelModal.close()}
 showOverlay('pauseOverlay',false);
 const r=cityGraph.paths.get(spawn.road);
 const a=cityAPI.station(r.points,spawn.at*r.length),b=cityAPI.station(r.points,spawn.at*r.length+1),d=cityAPI.station(r.points,spawn.at*r.length-1);
 const hint=cityProject.regions.filter(u=>u.native).sort((x,y)=>Math.hypot(x.x-a[0],x.z-a[2])-Math.hypot(y.x-a[0],y.z-a[2]))[0];
 const anchor=r.from.area||r.to.area||hint.id;
 if(track.id!==anchor)enterDistrict(anchor);
 startFree(false);input.clear();endFlyover();setAuto(false);
 const c=cityLocal(a);c.yaw=Math.atan2(b[0]-d[0],b[2]-d[2])-cityAngle()+(spawn.reverse?Math.PI:0);
 cityActive({q:cityQuery(a,r),c});startCityRival();
 camReady=false;updateCar(0);updateCamera(.016);updateHUD();
 announce('FREE CITY',r.name+'   ·   W 加速　A / D 选路',2.4,'#97fbc9')
}
function cityLeaderReset(){
 for(const a of roadUsers)if(a!==duel?.rival&&a!==cityFollow?.a){a.active=false;a.fork=null;a.merging=false;a.street=null}
 for(const a of raceRivals)if(a!==duel?.rival&&a!==cityFollow?.a){a.region=track.id;a.s=wrapCourse(course+140+a.id*96);a.v=16;a.planTimer=0}
}
function drawCityMap(ctx,w,h,full=false){
 const api=cityAPI;ctx.clearRect(0,0,w,h);ctx.fillStyle='#0b1b28';ctx.fillRect(0,0,w,h);
 const all=cityRoutes.flatMap(r=>r.points.filter((_,i)=>i%6===0));
 const c=cityLane?cityGlobal(cityLane.c):cityGlobal(carP);
 let k=.31,cx=c[0],cz=c[2];
 if(full){
  const x=all.map(a=>a[0]),z=all.map(a=>a[2]);
  for(const [key,area]of cityGraph.regions)if(area.native)for(const v of cityBase[key].roads.main.points){const p=api.transform(area,v);x.push(p[0]);z.push(p[2])}
  const X=Math.min(...x),Z=Math.min(...z),X2=Math.max(...x),Z2=Math.max(...z);
  k=Math.min((w-75)/(X2-X||1),(h-55)/(Z2-Z||1));cx=(X+X2)*.5;cz=(Z+Z2)*.5
 }
 const pos=a=>[(a[0]-cx)*k+w/2,(a[2]-cz)*k+h/2];
 function draw(pts,color,weight){
  ctx.beginPath();for(const p of pts)ctx.lineTo(...pos(p));ctx.lineWidth=weight;ctx.strokeStyle=color;ctx.stroke()
 }
 for(const [key,area]of cityGraph.regions)if(area.native){
  if(!full&&Math.hypot(cx-area.x,cz-area.z)>2400)continue;
  for(const r of Object.values(cityBase[key].roads))draw(r.points.map(v=>api.transform(area,v)),'#628094',full?1:2);
  if(full){ctx.fillStyle='#dcebf3';ctx.font='12px system-ui';ctx.fillText(area.name.split('·')[0],...pos([area.x,0,area.z]))}
 }
 for(const r of cityRoutes)draw(r.points,'#ffb04b',full?2:4);
 streetInk(ctx,pos);const [x,z]=pos(c),yaw=(cityLane?.c.yaw??currentYaw)+cityAngle();
 ctx.save();ctx.translate(x,z);ctx.rotate(-yaw);ctx.fillStyle='#fff';ctx.beginPath();ctx.moveTo(0,8);ctx.lineTo(5,-6);ctx.lineTo(-5,-6);ctx.closePath();ctx.fill();ctx.restore()
}

function cityRivalPose(a,extra){
 const obj=cityFollow;
 if(!obj.pos)return null;
 const p=cityLocal(obj.pos),yaw=obj.yaw-cityAngle();
 return {...p,x:p.x+extra*Math.sin(yaw),z:p.z+extra*Math.cos(yaw),yaw,s:a.s+extra,k:0}
}
function paintCityStreets(){
 const group=new THREE.Group();group.name='Free City • connectors';scene.add(group);
 const geometry=new THREE.BoxGeometry(1,1,1),batches=new Map(),mats={};
 function material(color,glow=0){
  const k=color+':'+glow;
  return mats[k]??=new THREE.MeshStandardMaterial({color,roughness:.77,metalness:.14,emissive:glow?color:0,emissiveIntensity:glow})
 }
 const ink=material(0x414956),white=material(0xe4e3d3,.12),amber=material(0xffb04f,.6),bar=material(0xb3bbc2),sea=material(0x122932),glass=material(0x213047);
 const dummy=new THREE.Object3D();
 function block(x,y,z,w,h,l,m,yaw=0,tilt=0){
  const key=m.uuid+'|'+Math.floor(x/300)+','+Math.floor(z/300);
  if(!batches.has(key))batches.set(key,{m,items:[]});
  dummy.position.set(x,y,z);dummy.rotation.set(tilt,yaw,0,'YXZ');dummy.scale.set(w,h,l);dummy.updateMatrix();batches.get(key).items.push(dummy.matrix.clone())
 }
 function sign(label,x,y,z,yaw){
  const cv=document.createElement('canvas');cv.width=768;cv.height=150;
  const g=cv.getContext('2d');g.fillStyle='#10493d';g.fillRect(0,0,768,150);g.lineWidth=6;g.strokeStyle='#daeee2';g.strokeRect(6,6,756,138);g.fillStyle='white';g.textAlign='center';g.font='bold 57px system-ui';g.fillText(label,384,96,714);
  const map=new THREE.CanvasTexture(cv);map.colorSpace=THREE.SRGBColorSpace;
  const panel=new THREE.Mesh(new THREE.PlaneGeometry(7.5,1.48),new THREE.MeshBasicMaterial({map,side:THREE.DoubleSide}));
  panel.position.set(x,y+6.9,z);panel.rotation.y=yaw+Math.PI;group.add(panel);
  block(x+4.4*Math.cos(yaw),y+3.9,z-4.4*Math.sin(yaw),.12,7.9,.12,bar);
  block(x,y+7.7,z,9,.14,.16,bar,yaw)
 }
 // Imported districts share one procedural asphalt and roughness map.
 // No map tiles, downloaded street photos or arbitrary remote materials.
 const districtSurface={};
 if(cityRoutes.some(r=>cityRegion(r.area)?.style)){
  const size=256,rgb=new Uint8Array(size*size*4);
  let n=3701;
  for(let i=0;i<size*size;i++){
   n=(Math.imul(1664525,n)+1013904223)>>>0;
   const shade=147+(n>>>25);
   rgb.set([shade,shade,Math.min(255,shade+3),255],i*4)
  }
  const tex=new THREE.DataTexture(rgb,size,size);tex.generateMipmaps=true;
  tex.magFilter=THREE.LinearFilter;tex.minFilter=THREE.LinearMipmapLinearFilter;
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.repeat.set(4,1);tex.needsUpdate=true;
  for(const [code,tint]of Object.entries({city:0x52606a,coast:0x555d65,neon:0x404859,rainforest:0x484e4c})){
   const m=material(tint);m.map=tex;m.roughnessMap=tex;m.roughness=.89;
   m.userData.cityAsphalt=true;districtSurface[code]=m
  }
 }
 const grid=citySpatial=new Map();
 for(const r of cityRoutes){
  let repeat=0;
  for(let i=1;i<r.points.length;i++){
   const a=r.points[i-1],b=r.points[i],dx=b[0]-a[0],dz=b[2]-a[2],len=b[3]-a[3],yaw=Math.atan2(dx,dz),tilt=-Math.atan2(b[1]-a[1],len);
   const seg={a,b,dx,dz,yaw,r,inv:1/(len*len)};
   for(let x=Math.floor((a[0]-26)/32);x<=Math.floor((a[0]+26)/32);x++)for(let z=Math.floor((a[2]-26)/32);z<=Math.floor((a[2]+26)/32);z++){
    const key=x*65536+z;if(!grid.has(key))grid.set(key,[]);grid.get(key).push(seg)
   }
   const [x,y,z]=cityAPI.mix(a,b,.5),L=Math.hypot(len,b[1]-a[1]),w=r.width*.5;
   const strip=(side,h,width,height,mat,size=L+.24)=>block(x+Math.cos(yaw)*side,y+h,z-Math.sin(yaw)*side,width,height,size,mat,yaw,tilt);
   strip(0,.03,r.width,.12,districtSurface[cityRegion(r.area)?.style]||ink);
   if(i%4<2)strip(0,.107,.14,.018,r.flow==='both'?white:amber);
   const open=a[3]<Math.max(w+2,10)||b[3]>r.length-Math.max(w+2,10);
   for(const side of [-1,1]){
    strip(side*(w-.49),.109,.14,.016,white);
    if(open)continue;
    strip(side*(w+.53),-.22,1.22,.73,bar);
    if(r.rails==='both'||r.rails===(side>0?'left':'right')){
     strip(side*w,.79,.21,.39,bar);
     strip(side*w,.48,.11,1,glass, .18);
     if(i%3===1)strip(side*(w-.12),.81,.04,.112,amber,.34)
    }
    if(i%17===3){
     strip(side*(w+.6),3.5,.12,7,bar,.14);strip(side*(w-.25),7.02,1.85,.11,white,.1);strip(side*(w-1.06),6.93,.65,.12,material(0xffedc1,2),.29)
    }
   }
   if(r.kind==='bridge'&&i%11===3)strip(0,-7.09,1.9,14,bar,2);
   if(i%31===1&&r.kind!=='bridge')strip(0,-13,Math.min(62,r.width+32),25.6,sea,L+88);
   if(!open&&r.kind==='street'){
    // A second row of reflective studs sits at the outer edge. The lamp
    // washes are batched into the same pass as the shoulder furniture.
    if(i%4===1)for(const side of [-1,1])strip(side*(w-.84),.121,.085,.025,amber,.24);
    if(i%17===3)for(const side of [-1,1]){
     strip(side*(w+.62),.8,.29,1.56,glass,.31);
     strip(side*(w+.52),5.58,.25,.6,amber,.19)
    }
   }
   if(r.flow!=='both'&&i%16===8){
    const dir=r.flow==='forward'?1:-1;
    strip(0,.119,.24,.016,white,2.8);
    for(const sign of [-1,1]){
     const v=yaw+sign*dir*.67;
     block(x+dir*Math.sin(yaw)*.85+sign*Math.cos(yaw)*.41,y+.122,z+dir*Math.cos(yaw)*.85-sign*Math.sin(yaw)*.41,.22,.026,1.32,white,v)
    }
   }
   if(!repeat&&a[3]>22&&a[3]<35){sign(r.name,x,y,z,yaw);repeat++}
  }
 }
 for(const n of cityGraph.nodes.values()){
  const [x,y,z]=n.pos;
  if(n.links.length>1){
   for(const gate of n.links){
    const lane=cityGraph.paths.get(gate.road);
    const u=cityAPI.station(lane.points,gate.end?lane.length-16:16);
    const a=Math.atan2(u[0]-x,u[2]-z),co=Math.cos(a),si=Math.sin(a);
    if(lane.length<46)continue;
    const direction=gate.end?'forward':'reverse',oneWay=lane.flow===direction;
    const far=gate.end?lane.from:lane.to;
    const region=far.area&&cityRegion(far.area);
    const title=region?region.name.split('·')[0]:lane.name;
    sign(oneWay?'禁止进入':title,x+si*18,u[1],z+co*18,a);
    for(let k=-2;k<=2;k++){
     const t=k*1.54;
     block(x+si*11.6+t*co,u[1]+.145,z+co*11.6-t*si,1.04,.018,2.6,white,a)
    }
   }
  }
  block(x,y-.026,z,n.dead?27:17,.19,n.dead?27:17,ink);
  if(n.dead)block(x,y-1.15,z,28,1.96,28,sea)
 }
 for(const o of cityGraph.places){
  const [x,y,z]=o.pos,yaw=o.angle*Math.PI/180,h=o.size;
  if(o.kind==='sign'){sign(o.name,x,y,z,yaw);continue}
  if(o.kind==='lamp'){block(x,y+h/2,z,.18,h,.18,bar);block(x,y+h,z,1,.28,.8,material(0xffdb96,2));continue}
  if(o.kind==='tree'){block(x,y+h*.25,z,.5,h*.55,.5,glass);block(x,y+h*.64,z,h*.48,h*.7,h*.49,material(0x295244),yaw);continue}
  if(o.kind==='rail'){block(x,y+.69,z,h,1.1,.34,bar,yaw);continue}
  if(o.kind==='garage'){
   block(x,y+2.8,z,h,5.6,h*.72,glass,yaw);
   block(x,y+5.7,z,h+.7,.35,h*.76,amber,yaw);
   for(const side of [-1,1]){
    const dx=Math.cos(yaw)*side*h*.365,dz=-Math.sin(yaw)*side*h*.365;
    block(x+dz,y+1.95,z-dx,h*.75,3.9,.21,ink,yaw);
    for(let j=1;j<12;j++)block(x+dz,y+j*.32,z-dx,h*.72,.055,.25,bar,yaw)
   }
   sign(o.name,x,y,z,yaw);continue
  }
  if(o.kind==='station'){
   block(x,y+5.1,z,h,.48,h*.72,material(0xd44531,.58),yaw);block(x,y+4.7,z,h,.18,h*.71,white,yaw);
   for(const k of [-1,0,1])block(x+k*4,y+2.3,z,.72,4.6,.86,bar,yaw);
   sign(o.name,x,y,z,yaw);continue
  }
  const style=cityRegion(o.area)?.style;
  const height=style==='rainforest'?Math.max(5,h*.82):18+h*1.7+Math.abs(Math.sin(x*.2))*39;
  if(style){
   const trim=material(style==='neon'?0xab48ed:style==='coast'?0x4fa7b7:0xffbc69,.82);
   block(x,y+height+.14,z,h+.44,.28,h*.86+.55,trim,yaw);
   block(x,y+4.3,z,h+.9,.26,h*.91,trim,yaw);
   if(style==='neon')for(const k of [-1,1])block(x+k*Math.cos(yaw)*h*.48,y+height*.5,z-k*Math.sin(yaw)*h*.48,.14,height,.28,trim,yaw)
  }
  block(x,y+height/2,z,h,height,h*.84,glass,yaw);
  for(let j=3;j<height;j+=3.15)for(const side of [-1,1]){
   block(x+Math.sin(yaw)*side*h*.425,y+j,z+Math.cos(yaw)*side*h*.425,h*.92,.91,.2,material((Math.floor(j+x)%3)?0x36789a:0xffc376,.68),yaw)
  }
 }
 for(const {m,items}of batches.values()){
  const pile=new THREE.InstancedMesh(geometry,m,items.length);
  items.forEach((m,i)=>pile.setMatrixAt(i,m));pile.computeBoundingSphere();group.add(pile)
 }
 group.userData.roadSurfaces=Object.values(districtSurface);group.visible=false;cityLayer=group;buildCityApproaches()
}
// Share the original GPU buffers at the other end of each link. Mesh bounds
// are in the neighbour's coordinates. Sort once at boot and admit small batches.
const cityApproaches=[];
function cityApproachView(){
 const here=cityGlobal(cityLane?.c||bayCar||carP);
 let next=null,closest=Infinity;
 for(const a of cityApproaches){
  let d=Infinity;
  for(const gate of a.anchors)d=Math.min(d,cityAPI.dist(here,gate));
  if(a.w===activeWorld||!cityLayer.visible||d>680){a.group.visible=false;continue}
  if(d<closest){closest=d;next=a.w.id}
  const q=cityAPI.transform(cityRegion(a.w.id),here,true);
  const range=d<185?475:360;
  if(d<610&&a.queue.length){
   const until=performance.now()+.9;
   for(let i=0;i<18&&a.queue.length&&performance.now()<until;i++){
    const item=a.queue.pop(),m=item.source.clone(false);
    m.matrixAutoUpdate=false;m.matrix.copy(item.source.matrixWorld);
    m.castShadow=false;m.visible=false;item.obj=m;a.group.add(m);a.ready.push(item)
   }
  }
  a.group.visible=d<515;
  if(!a.group.visible)continue;
  for(const {obj,sphere} of a.ready){
   const r=range+sphere.radius;
   obj.visible=(sphere.center.x-q[0])**2+(sphere.center.z-q[2])**2<r*r
  }
 }
 if(next)prefetchSide=next;
 else if(!street.goal||street.goal.way.area===track.id)prefetchSide=null
}
function buildCityApproaches(){
 for(const [id,ports]of cityOpenings){
  const w=districts.get(id),region=cityRegion(id);
  if(!w?.marina)continue;
  const group=new THREE.Group();group.matrixAutoUpdate=false;group.visible=false;
  group.matrix.makeRotationY(cityAngle(region)).setPosition(region.x,region.y,region.z);
  const anchors=ports.map(g=>cityAPI.transform(region,g.p));
  const queue=[];
  w.world.updateMatrixWorld(true);
  for(const source of w.cells){
   if(!source.isMesh)continue;
   if(!source.boundingSphere&&!source.geometry.boundingSphere)source.geometry.computeBoundingSphere();
   const sphere=(source.boundingSphere||source.geometry.boundingSphere).clone().applyMatrix4(source.matrixWorld);
   let near=Infinity;
   for(const {p} of ports)near=Math.min(near,Math.hypot(sphere.center.x-p[0],sphere.center.z-p[2])-sphere.radius);
   if(near<=550)queue.push({source,sphere,near})
  }
  queue.sort((x,y)=>y.near-x.near);
  cityLayer.add(group);cityApproaches.push({group,w,anchors,queue,ready:[]})
 }
}

function showCityLayer(){
 if(!cityLayer)return;
 if(cityLayer.userData.roadSurfaces)for(const m of cityLayer.userData.roadSurfaces)m.roughness=.91-roadWetness*.65;
 cityLayer.visible=freeDriving()&&!linkRoad&&!onRamp;
 cityApproachView();streetBeacon();
 if(!cityLayer.visible)return;
 if(cityOwner!==track.id){
  const r=cityRegion(),o=cityLocal([0,0,0]);
  cityLayer.position.set(o.x,o.y,o.z);cityLayer.rotation.y=-cityAngle();cityOwner=track.id
 }
 if(cityLane){
  $('stageName').textContent=cityLane.q.r.name;
  $('stageHint').textContent='FREE CITY　/　'+Math.round(cityLane.q.s)+' m';
  routeHUD.hidden=true
 }
}
