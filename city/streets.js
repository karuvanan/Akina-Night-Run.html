// Shared graph positions survive scene reparenting. Native street stations
// remain local to their edge, not the timing spline of the current district.
let prefetchSide=null;
const nav=CityNetwork(cityGraph,cityBase,cityAPI);
const street={goal:null,route:null,race:null,report:null,pit:null,last:null,clock:0,revision:0};
function streetHere(){
 if(cityLane)return nav.spot(nav.roads.get(cityLane.q.r.id),cityLane.q.s);
 if(linkRoad||onRamp)return null;
 const hit=bayCar?.hit;
 if(hit&&hit.distance>18)return null;
 const w=nav.roads.get(track.id+'/'+(hit?.edge?.id||'main'));
 return w?nav.spot(w,hit?.s??course):null
}
function streetHeading(){return (cityLane?.c.yaw??bayCar?.yaw??currentYaw)+cityAngle()}
function streetReset(){
 street.goal=street.route=street.race=street.report=street.pit=street.last=null;
 street.gateway=prefetchSide=null;street.clock=0;street.revision++;
 if($('streetGuide'))$('streetGuide').hidden=true
}
function streetPlan(src){
 street.clock=.24;
 const before=street.route?.legs[0]?.way;
 street.route=nav.route(src,street.goal,streetHeading());
 if(!street.route){street.gateway=districtGoal(street.goal);prefetchSide=street.gateway;return}
 if(before!==street.route.legs[0]?.way)street.revision++;
 prefetchSide=street.route.legs.find(e=>e.way.area&&e.way.area!==track.id)?.way.area||null
}
function streetService(src){
 if(!cityLane||!src||duel||street.race)return null;
 let best=null,gap=100;
 for(const site of nav.destinations)if(site.type!=='street'&&site.way===src.way&&Math.abs(site.s-src.s)<gap){
  gap=Math.abs(site.s-src.s);best={...site,distance:gap}
 }
 return best
}
function streetStop(){
 if(stationParked){leaveStation();return}
 const site=streetService(streetHere());
 if(!site||site.distance>23||Math.abs(velocity)>2.25){announce('PIT','在服务点 23 m 范围停车后按 E',2);return}
 stationSavedAuto=false;street.pit=site;parkAtStation(site);
 announce(site.type==='garage'?'WORKSHOP':'FUEL',site.name+' · 已停车',1.6)
}
function streetPitHUD(panel,site){
 const parked=!!stationParked,garage=site.type==='garage';
 panel.classList.remove('hidden');panel.classList.toggle('parked',parked);
 $('stationName').textContent=site.name;$('stationDistance').textContent=parked?'已停车':Math.round(site.distance)+' m';
 $('stationStatus').textContent=parked?(garage?'车损 '+shellDamage.percent+'% · '+(shellDamage.marked?shellDamage.description:'车况良好'):refueling?'正在加油 · '+Math.round(freeFuel)+'%':'油量 '+Math.round(freeFuel)+'%'):'路侧停靠 · 低于 8 km/h 按 E';
 for(const [id,show]of Object.entries({Enter:!parked,Exit:parked,Fuel:parked&&!garage,Rest:parked,Repair:parked&&garage})){
  $('station'+id+'Btn').classList.toggle('hidden',!show)
 }
 const enter=$('stationEnterBtn');enter.textContent='停车进站 · E';enter.disabled=site.distance>23||Math.abs(velocity)>2.25;
 $('stationRepairBtn').disabled=!shellDamage.marked;$('stationRepairBtn').textContent=shellDamage.marked?'维修车身与车灯':'车况良好';
 $('stationFuelBtn').disabled=refueling||freeFuel>=99.9;
 $('stationFuelBtn').textContent=refueling?'正在加油…':'加满油';
 $('stationRestBtn').disabled=restAdvance>0
}
function streetUpdate(dt){
 if(!freeDriving()||!cityFollow&&!cityLane&&!street.goal)return;
 street.clock-=dt;
 const here=streetHere();
 if(!here){
  street.route=street.last=null;
  if(street.race)streetCancel();
  else if(street.goal&&street.clock<=0){street.clock=.35;street.gateway=districtGoal(street.goal);prefetchSide=street.gateway}
  return
 }
 if(street.race){
  const r=street.race;
  if(r.started)r.time+=dt;
  if(!r.started&&forwardSpeed>.85){r.started=true;r.time=0;announce('GO',r.goal.name,1)}
  if(r.started){
   const left=here.way===r.goal.way?Math.abs(here.s-r.goal.s):Infinity;
   const crossed=street.last?.way===here.way&&Number.isFinite(left)&&(street.last.s-r.goal.s)*(here.s-r.goal.s)<=0;
   if((left<3||crossed)&&r.time>.1)endSprint(true);
   else if(r.time>r.limit)endSprint(false,'超时')
  }
 }
 if(street.goal&&(street.clock<=0||street.last?.way!==here.way||street.last&&Math.abs(street.last.s-here.s)>16)){
  streetPlan(here);
  if(!street.race&&street.route&&street.route.length<12){
   announce('到达目的地',street.goal.name,2);street.goal=street.route=null
  }
 }
 street.last=here
}
function aiSpawn(a,where,dir){
 const w=where.way,s=where.s;
 if(s<.5||w.length-s<.5)return null;
 const u={a,travel:0,point:where,pos:where.p,yaw:0,dir,wait:0,decision:0,dist:0,goal:null,plan:null,gap:-20};
 const p=nav.spot(w,s-dir*3).p;
 u.yaw=Math.atan2(where.p[0]-p[0],where.p[2]-p[2]);
 Object.assign(a,{active:true,direction:1,street:null,fork:null,merging:false,region:track.id,v:0,s:course,d:0,targetD:0,heading:0,turn:0,acc:0});
 return u
}
function startCityRival(){
 if(cityFollow)return;
 const a=duel?.rival||ambientCars.find(v=>v.direction>0&&v.root&&!v.servicePair&&(!v.active||!v.root.visible))||ambientCars.find(v=>v.root&&!v.root.visible);
 const here=streetHere();if(!a||!here)return;
 let u;
 if(duel){
  const view=visibleRoad(a);
  if(!view)return;
  const v=cityGlobal(offset(view,a.d));
  const w=nav.roads.get(a.region+'/'+(a.street?.id||'main'));
  if(!w)return;
  const near=cityAPI.nearest(w.points,v[0],v[2]);
  if(near.d>13||Math.abs(near.p[1]-v[1])>4)return;
  const sign=Math.cos(view.yaw+cityAngle()-near.yaw)>0?1:-1;
  const speed=a.v;
  u=aiSpawn(a,nav.spot(w,near.p[3]),sign);
  if(!u)return;
  a.v=speed;u.pos=v;u.yaw=view.yaw+cityAngle();u.gap=duel.gap
 }else{
  const dir=here.way.flow==='reverse'?-1:here.way.flow==='forward'?1:Math.cos(streetHeading()-cityLane.q.yaw)>=0?1:-1;
  u=aiSpawn(a,nav.spot(here.way,here.s-dir*24),dir);
  if(!u)u=aiSpawn(a,nav.spot(here.way,here.s+dir*24),dir);
  if(u){u.gap=(u.point.s-here.s)*dir;a.v=9}
 }
 cityFollow=u
}
function releaseRival(){
 if(!cityFollow)return;
 const {a,point,dir}=cityFollow;
 cityFollow=null;
 if(duel?.rival===a)stopDuel('返回原区 · 追走结束');
 if(point.way.area===track.id){
  const lane=activeWorld.marina?.routes.find(x=>x.id===point.way.key.split('/')[1]);
  const branch=lane&&lane!==activeWorld.marina.primary?lane:null;
  
  Object.assign(a,{region:track.id,street:branch,s:point.s+(branch?.start||0),direction:dir,d:0,
   heading:0,planTimer:0});
 }else a.active=false
}
function chooseRoute(u,here){
 const r=street.race;
 let dst=r?.goal;
 if(r&&u.goal===dst&&u.plan&&u.travel<u.plan.length-.01)return;
 if(!dst&&duel){
  // Intercept a moving target along its current street, not its tyre marks.
  const heading=streetHeading(),ahead=nav.spot(here.way,here.s+3).p;
  const behind=nav.spot(here.way,here.s-3).p;
  const sign=Math.cos(heading-Math.atan2(ahead[0]-behind[0],ahead[2]-behind[2]))>0?1:-1;
  const aim=nav.spot(here.way,here.s+sign*Math.min(56,Math.abs(velocity)*1.4));
  dst=here.way!==u.point.way&&nav.route(u.point,aim)?aim:here
 }
 if(!dst){
  if(u.goal&&u.plan&&u.travel<u.plan.length-3)return;
  const options=nav.destinations.map(d=>nav.route(u.point,d,u.yaw)).filter(p=>p&&p.length>120&&p.length<1600);
  if(options.length)dst=options[Math.floor(Math.random()*options.length)].dst
 }
 u.goal=dst;
 u.plan=nav.route(u.point,dst,u.yaw);u.travel=0;
 // Compare the cost of taking a clear branch with the time lost queuing
 // behind the driver. Commit once. A sprint rival cannot jump to another arm.
 if(r&&u.plan&&!r.decided){
  r.decided=true;
  const shared=u.plan.legs.find(e=>e.way!==here.way&&e.way!==dst.way&&e.len>42);
  if(shared){
   const bypass=nav.route(u.point,dst,u.yaw,shared.way.key);
   if(bypass&&bypass.length<u.plan.length*1.17&&bypass.length>u.plan.length+4){
    u.plan=bypass;r.detour=true
   }
  }
 }
 if(!u.plan&&dst!==here&&duel)u.plan=nav.route(u.point,here,u.yaw);
 if(!u.plan||!u.plan.legs.length)return;
 const first=u.plan.legs[0],second=u.plan.legs[1];
 u.choice=second?.way.name||first.way.name;
 if(u.previous&&first.way!==u.previous)u.turns=(u.turns||0)+1;
 u.previous=first.way
}
function rememberCityTrail(dt){
 streetUpdate(dt);
 if(!cityFollow&&cityLane&&!stationParked)startCityRival();
 const u=cityFollow;
 if(!u)return;
 if(!freeDriving()){releaseRival();return}
 const a=u.a,r=street.race;
 const here=street.last;
 if(!here||onRamp||linkRoad||!cityLane&&!bayCar&&!cityOpenings.has(track.id)){
  releaseRival();return
 }
 if(!cityLane&&!duel&&!r&&u.point.way.area===track.id&&here.way===u.point.way&&
    !cityOpenings.get(track.id)?.some(g=>g.edge===bayCar?.hit?.edge.id&&Math.abs(g.s-here.s)<160)){
  releaseRival();return
 }
 if(duel&&duel.rival!==a){releaseRival();return}
 if(r&&!r.started)return;
 if(!cityLane&&!duel&&!r&&!u.point.way.area&&(!cityOpenings.has(track.id)||cityAPI.dist(u.pos,here.p)>260)){releaseRival();return}
 u.wait-=dt;
 if(u.wait<=0||duel&&here.way!==u.targetWay){
  u.targetWay=here.way;
  u.wait=.24;
  const gapPlan=nav.route(u.point,here);
  const distance=gapPlan?.length??nav.route(here,u.point)?.length;
  const ahead=nav.spot(here.way,here.s+(here.s>here.way.length-3?-2:2)).p;
  const side=Math.cos(streetHeading()-Math.atan2(ahead[0]-here.p[0],ahead[2]-here.p[2]))*(ahead[3]>here.s?1:-1);
  const leg=gapPlan?.legs[0],same=here.way===u.point.way;
  const front=same?(u.point.s-here.s)*side>0:leg?.dir!==u.dir;
  u.gap=distance===undefined?Infinity:(front?1:-1)*distance;
  u.split=!same&&distance>45;
  chooseRoute(u,here);
  if(duel&&u.split&&distance<450)duel.away=0
 }
 if(!u.plan){a.v=Math.max(0,a.v-6*dt);return}
 const plan=u.plan,remain=plan.length-u.travel;
 const peek=nav.at(plan,u.travel+Math.min(18,Math.max(6,a.v*.8)));
 const turn=Math.abs(wrap(Math.atan2(peek.p[0]-u.point.p[0],peek.p[2]-u.point.p[2])-u.yaw));
 const cap=(28+selectedDifficulty*3.8)*(1-roadWetness*.21);
 let wanted=cap/(1+turn*1.75);
 const risk=wetGrip(a.v);
 const v2=nav.at(plan,u.travel+Math.min(45,remain));
 const bend=Math.abs(wrap(Math.atan2(v2.p[0]-peek.p[0],v2.p[2]-peek.p[2])-u.yaw));
 if(remain>23&&bend>.44)wanted=Math.min(wanted,Math.sqrt(9*risk*32/bend+2*5.8*risk*7));
 if(duel&&remain<40)wanted=Math.min(wanted,Math.max(0,Math.abs(velocity)+(remain-9)*.51));
 if(!r&&remain<7)wanted=0;
 const limit=dt*(wanted<a.v?7*wetGrip(a.v):4.3);
 const old=a.v;
 a.v+=clamp(wanted-a.v,-limit,limit);a.acc=(a.v-old)/dt;
 let dx=Math.min(remain,a.v*dt);
 // Keep a physical clearance when both cars converge on the same lane.
 if(r&&u.point.way===here.way){
  const ego=cityGlobal(cityLane?.c||bayCar||carP),delta=cityAPI.dist(ego,u.pos);
  const right=(ego[0]-u.pos[0])*Math.cos(u.yaw)-(ego[2]-u.pos[2])*Math.sin(u.yaw);
  if((here.s-u.point.s)*u.dir>0&&delta<6.2&&Math.abs(right)<1.76){
   dx=Math.min(dx,Math.max(0,delta-4.65));a.v=Math.min(a.v,Math.abs(velocity)+1)
  }
 }
 if(duel)dx=Math.min(dx,Math.max(0,remain-5));
 const loc=nav.at(plan,u.travel+dx);
 const p=loc.p,before=nav.spot(loc.way,loc.s-loc.dir*2).p,after=nav.spot(loc.way,loc.s+loc.dir*3).p;
 const yaw=Math.atan2(after[0]-before[0],after[2]-before[2]);
 // Arc progress and rendered pose have separate state. Round a sharp turn
 // within the drivable strip and respect height even at stacked crossings.
 const lane=-Math.min(r?2.48:1.85,(cityGraph.paths.get(loc.way.key)?.width||12)*.22);
 const shift=Math.min(1,Math.min(loc.s,loc.way.length-loc.s)/9)*lane;
 const dest=[p[0]+shift*Math.cos(yaw),p[1]+.09,p[2]-shift*Math.sin(yaw)];
 const delta=Math.hypot(dest[0]-u.pos[0],dest[2]-u.pos[2]);
 const mix=Math.min(1,(dx+dt*3.5)/(delta||1));
 u.pos=cityAPI.mix(u.pos.length===3?u.pos:u.pos.slice(0,3),dest,mix);
 const steer=wrap(yaw-u.yaw);u.yaw+=clamp(steer,-dt*3.9,dt*3.9);a.turn=clamp(steer*3,-1.3,1.3);a.steer=a.turn*.39;
 u.travel+=dx;u.dist+=dx;u.point=loc;u.dir=loc.dir;
 for(let i=0;i<4;i++)a.wheel[i]=(a.wheel[i]+dx/a.shape.radius)%TAU;
 if(r&&u.plan.dst===r.goal&&remain-dx<.05&&cityAPI.dist(u.pos,r.goal.p)<5)endSprint(false);
 else if(!duel&&!r&&remain-dx<2)u.wait=0
}

// Point-to-point street sprints keep Free Run physics, opponents and the
// current release. Both cars have the same finish, with no prescribed line.
function endSprint(win,why=''){
 const r=street.race;if(!r)return;
 const time=r.time.toFixed(2);
 let pb='';
 if(win)try{
  const key='city-best:'+cityRev+':'+r.start+':'+r.goal.way.key+':'+Math.round(r.goal.s);
  if(Number(localStorage.getItem(key)||Infinity)>r.time){localStorage.setItem(key,time);pb=' · 新纪录'}
 }catch{}
 const score=(win?'胜利':why||'落败')+'  '+time+' s'+pb;
 street.report={text:score,name:r.goal.name,until:freeTime+8};
 street.race=street.goal=street.route=null;
 announce('STREET SPRINT',score,4,win?'#8fffd3':'#ff926c');
 if(cityFollow){cityFollow.goal=cityFollow.plan=null;cityFollow.wait=0}
}
function streetSet(goal,race=false){
 const report=$('streetStatus'),here=streetHere();
 if(!goal)return;
 if(!freeDriving()||stationParked||duel||street.race||!here&&(!districtGoal(goal)||race)){
  report.textContent='请先结束当前挑战或离站，进入可通行的自由城街道。';return
 }
 const route=nav.route(here,goal,streetHeading());
 if(!route){
  const area=districtGoal(goal);
  if(race||!area){report.textContent='两点间缺少可通行的道路';return}
  street.gateway=area;street.goal=goal;street.last=here;street.route=null;street.clock=0;prefetchSide=area;
  if(travelModal.open)travelModal.close();
  announce('NAV','经交通圈前往 '+goal.name,1.85);return
 }
 if(race){
  if(Math.abs(velocity)>1){report.textContent='请先停车，再发起街头赛。';return}
  if(route.length<150||route.length>8000){report.textContent='请选择 150 m 至 8 km 内的终点。';return}
  if(cityFollow&&cityAPI.dist(cityFollow.pos,here.p)>140)releaseRival();
  if(!cityFollow)startCityRivalAt(here,route);
  if(!cityFollow){report.textContent='起点空间不足，请开到路中段再发车。';return}
  const u=cityFollow;
  const sign=route.legs[0].dir,grid=nav.spot(here.way,here.s-sign*7);
  if(grid.s<5||grid.s>here.way.length-5||!nav.route(grid,goal)){report.textContent='请离开路口，在直道上停车。';return}
  
  const car=aiSpawn(u.a,grid,sign);
  cityFollow=car;
  street.race={start:here.way.key+'-'+Math.round(here.s/10),time:0,length:route.length,started:false,limit:route.length/5+95,goal};
  street.report=null;duelReport=null;setAuto(false);input.clear();
  announce('STREET SPRINT','踩油门起跑 · '+goal.name,2.3,'#ffca85')
 }
 street.goal=goal;street.last=here;streetPlan(here);
 if(travelModal.open)travelModal.close();
 if(!race)announce('NAV',goal.name,1.4)
}
function startCityRivalAt(here,route){
 const a=ambientCars.find(a=>a.root&&!a.servicePair&&(!a.active||!a.root.visible));
 const p=nav.spot(here.way,here.s-route.legs[0].dir*8);
 if(a)cityFollow=aiSpawn(a,p,route.legs[0].dir)
}
function streetCancel(){
 street.gateway=prefetchSide=null;street.goal=street.route=street.race=street.report=null;
 if(cityFollow){cityFollow.goal=cityFollow.plan=null;cityFollow.wait=0}
 if(travelModal.open)travelModal.close();
 announce('FREE RUN','继续自由驾驶',1.4)
}
function streetMenu(){
 const controls=document.createElement('div');
 controls.innerHTML='<div class="cityRow"><strong>自由城导航</strong><select id="streetGoal" aria-label="自由城目的地"></select><button id="streetSet">开始导航</button><button id="streetRace">街头竞赛</button><button id="streetCancel">结束路线</button></div><div id="streetStatus"></div>';
 $('city-console').append(controls);
 const select=$('streetGoal');
 const order=[...nav.destinations].sort((x,y)=>Number(x.type==='street')-Number(y.type==='street'));
 for(const [id,w] of districts){
  const main=nav.roads.get(nav.main(id));
  if(main&&w.restZones)for(const stop of w.restZones){
   const p=w.mainRoad(stop.s),n=cityAPI.nearest(cityBase[id].roads.main.points,p.x,p.z);
   if(n&&n.d<25)order.push({...nav.spot(main,n.p[3]),name:stop.name,type:'native'})
  }
 }
 for(const [i,p] of order.entries())select.add(new Option(p.name,i));
 const detail=()=>{
  const g=order[select.value],here=streetHere(),r=nav.route(here,g);
  const portal=g&&districtGoal(g);
  $('streetStatus').textContent=street.race?'街头赛进行中 · 先结束当前路线再改终点':r?Math.round(r.length)+' m　·　错过路口自动重算　·　停车后可发起街头赛':portal?'经山脚交通圈 · 按路牌手动转向 · 街头赛在连通街区内发车':'从地图出生点出发，或驶入已接通的街区。';
  $('streetRace').disabled=!r||!!street.race||r.length<150||r.length>8000||Math.abs(velocity)>1;
  $('streetSet').disabled=!r&&!portal||!!street.race;
  $('streetCancel').disabled=!street.goal
 };
 // Recheck when the road map is opened from a paused game as well.
 select.onchange=detail;travelModal.addEventListener('toggle',()=>{if(travelModal.open)detail()});
 $('streetSet').onclick=()=>streetSet(order[select.value]);
 $('streetRace').onclick=()=>streetSet(order[select.value],true);
 $('streetCancel').onclick=streetCancel;
 const style=document.createElement('style');
 style.textContent='#streetGoal{min-width:0;max-width:260px;padding:7px;border:1px solid #455d74;background:#132537;color:white}#streetStatus{color:#aac6dd;margin-top:6px}#streetRace{background:#ad382f!important}#city-console button:disabled{opacity:.46;cursor:default}#streetGuide{position:fixed;z-index:8;left:50%;bottom:76px;transform:translateX(-50%);width:min(350px,42vw);background:linear-gradient(110deg,#0c1a2bf5,#0c1929e8);border:1px solid #375269;border-left:3px solid #76e6cb;border-radius:5px;padding:10px 14px;pointer-events:none;color:#f8fcff;font:600 14px system-ui;box-shadow:0 6px 22px #0005}#streetGuide[hidden]{display:none}#streetGuide strong{font-size:17px}#streetGuide header{display:flex;align-items:center;justify-content:space-between;gap:12px}#streetInfo{color:#a9cddd;margin-top:4px;font:600 12px system-ui}#streetGuide.racing{border-left-color:#ff755d}#streetGuide b{font:bold 16px monospace;color:#9cefd6}#streetGuide.racing b{color:#ffb08d}@media(max-width:940px){#streetGuide{bottom:42px;width:34vw;padding:6px 8px}#streetGuide strong{font-size:13px}#streetInfo{font-size:11px}}';
 document.head.append(style);
 const card=document.createElement('aside');card.id='streetGuide';card.hidden=true;
 card.innerHTML='<header><strong id="streetTurn"></strong><b id="streetLeft"></b></header><div id="streetInfo"></div>';
 document.body.append(card)
}
function streetCue(plan,here){
 const e=plan.legs[0],next=plan.legs[1];if(!e)return '即将到达';
 const q=nav.spot(e.way,e.a+e.dir*5).p;
 if(Math.cos(streetHeading()-Math.atan2(q[0]-here.p[0],q[2]-here.p[2]))<-.6&&e.len>8)return '↶  掉头';
 if(!next)return '↑  沿路行驶';
 const a=nav.spot(e.way,e.b-e.dir*10).p,b=nav.spot(e.way,e.b).p,c=nav.spot(next.way,next.a+next.dir*12).p;
 const angle=wrap(Math.atan2(c[0]-b[0],c[2]-b[2])-Math.atan2(b[0]-a[0],b[2]-a[2]));
 return (Math.abs(angle)<.32?'↑  直行':angle>0?'↱  右转':'↰  左转')+' · '+Math.ceil(e.len)+' m'
}
function streetHUD(){
 const card=$('streetGuide');if(!card)return;
 const r=street.race,result=street.report?.until>freeTime&&street.report,plan=street.route;
 card.hidden=!freeDriving()||stationParked||!!document.querySelector('dialog[open]')||!street.goal&&!result;
 if(card.hidden)return;
 card.classList.toggle('racing',!!r);
 $('streetTurn').textContent=plan?streetCue(plan,street.last):street.goal?'当前路段未连通':'街头赛结束';
 $('streetLeft').textContent=plan?Math.ceil(plan.length)+' m':street.goal?'—':'FINISH';
 const cue=districtDirections();
 if(cue){
  $('streetTurn').textContent=cue[0];$('streetLeft').textContent=cue[1];
  $('streetInfo').textContent='跨区指引  ·  '+street.goal.name;return
 }
 const left=cityFollow?.plan?.length-cityFollow?.travel;
 const margin=plan&&Number.isFinite(left)?left-plan.length:NaN;
 $('streetInfo').textContent=r?(r.started?r.time.toFixed(1)+' s   ·   '+(Number.isFinite(margin)?(margin>=0?'领先 ':'落后 ')+Math.abs(margin).toFixed(0)+' m':'对手选路中'):'踩油门起跑')+'   /   '+r.goal.name:street.goal?(plan?.legs[1]?.way.name||'目的地')+'  →  '+street.goal.name:result.text+'  ·  '+result.name;
}
function streetInk(ctx,xy){
 const plan=street.route;
 if(plan){
  ctx.lineJoin='round';ctx.beginPath();
  for(let t=0;t<Math.min(plan.length,940);t+=5)ctx.lineTo(...xy(nav.at(plan,t).p));
  if(plan.length<940)ctx.lineTo(...xy(plan.dst.p));
  ctx.strokeStyle='#77ffe0';ctx.lineWidth=3.5;ctx.stroke();
 }
 for(const [v,color,radius]of [[cityFollow?.pos,'#ff674a',4],[street.goal?.p,'#fbcc5a',5]])if(v){
  ctx.fillStyle=color;ctx.beginPath();ctx.arc(...xy(v),radius,0,TAU);ctx.fill()
 }
}

// A single translucent finish marker is reused for navigation and sprint gates.
function streetBeacon(){
 if(!street.beacon){
  const group=new THREE.Group();
  const gold=new THREE.MeshBasicMaterial({color:0xffc969,transparent:true,opacity:.82,depthWrite:false});
  const pole=new THREE.BoxGeometry(.17,4.8,.17);
  for(const side of [-1,1]){
   const post=new THREE.Mesh(pole,gold);post.position.set(side*5.7,2.4,0);group.add(post)
  }
  const strip=new THREE.Mesh(new THREE.BoxGeometry(11.4,.35,.18),gold);
  strip.position.y=4.8;group.add(strip);
  const mark=new THREE.Mesh(new THREE.BoxGeometry(11.4,.025,.6),gold);
  mark.position.y=.17;group.add(mark);
  scene.add(group);street.beacon=group
 }
 const gate=street.beacon,d=street.goal;
 gate.visible=!!d&&freeDriving()&&!!street.last&&cityAPI.dist(street.last.p,d.p)<330;
 if(!gate.visible)return;
 const here=cityLocal(d.p),p=nav.spot(d.way,d.s-3).p;
 gate.position.set(here.x,here.y,here.z);gate.rotation.y=Math.atan2(d.p[0]-p[0],d.p[2]-p[2])-cityAngle();
 gate.scale.x=((cityGraph.paths.get(d.way.key)?.width||14)-1)/11.4
}
// Keep the resident scenes independent. A tiny offscreen draw prepares
// the actual entry pavement, instancing attributes and lighting variants.
async function primeStreetGates(){
 const previous=renderer.getRenderTarget(),buffer=film.image;
 const rect=buffer.scissor.clone(),test=buffer.scissorTest;
 const shadow=renderer.shadowMap.needsUpdate,active=activeWorld.world.visible;
 const lens=camera.clone(),oldCity=cityLayer.visible;
 lens.far=320;lens.updateProjectionMatrix();
 const warm=async w=>{
  const p=w.mainRoad(w.START+14),look=w.mainRoad(w.START+51);
  const inbound=w.arriveAt(-65),entrance=offset(inbound,0,2.5);
  lens.position.copy(offset(p,0,2.45));lens.lookAt(offset(look,0,.8));
  const saved=[];
  for(const cell of w.cells){
   const b=cell.boundingSphere||cell.geometry.boundingSphere;
   const near=!b||b.center.distanceToSquared(lens.position)<(b.radius+320)**2||
     b.center.distanceToSquared(entrance)<(b.radius+260)**2;
   if(cell.visible!==near){saved.push(cell);cell.visible=near}
  }
  scene.add(w.world);
  try{
   renderer.setRenderTarget(buffer);renderer.shadowMap.needsUpdate=true;
   // Lighting, fog, shadow defines and the HDR render target must all
   // match the moving camera. Let the driver finish linking in parallel.
   if(renderer.extensions.has('KHR_parallel_shader_compile')&&renderer.compileAsync){
    await renderer.compileAsync(scene,lens)
   }
   renderer.render(scene,lens);
   await yieldBoot();
   // The first hub camera sees the ramp, not the time-trial start line.
   // Touch its depth variants and the far-end road markings as well.
   lens.position.copy(entrance);lens.lookAt(offset(w.arriveAt(-29),0,.85));
   renderer.setRenderTarget(buffer);renderer.shadowMap.needsUpdate=false;
   renderer.render(scene,lens)
  }finally{
   scene.remove(w.world);renderer.setRenderTarget(previous);
   for(const o of saved)o.visible=!o.visible
  }
 };
 try{
  activeWorld.world.visible=false;cityLayer.visible=false;
  buffer.scissor.set(0,0,3,3);buffer.scissorTest=true;
  const todo=[...districts.values()].filter(w=>w!==activeWorld&&!w.world.parent);
  todo.sort((a,b)=>Number(!!b.highland)-Number(!!a.highland));
  for(const w of todo){
   $('mapStatus').textContent='准备跨区入口 · '+w.track.name;
   await yieldBoot();await warm(w);
  }
  await yieldBoot()
 }finally{
  activeWorld.world.visible=active;cityLayer.visible=oldCity;
  buffer.scissor.copy(rect);buffer.scissorTest=test;
  renderer.setRenderTarget(previous);renderer.shadowMap.needsUpdate=shadow
 }
}

// Detached time-trial worlds use the existing physical exits. Never invent a
// straight segment between their overview-map origins or change the steering.
function districtDirections(){
 if(!street.goal||street.route||street.race||!freeDriving())return null;
 const area=street.goal.way.area||street.gateway;
 if(onRamp||linkRoad)return ['沿联络路行驶','驶入下一段'];
 if(area===track.id)return [bayCar?.hit?'返回相连的街道':'驶回铺装路面',street.goal.name];
 if(city){
  const distance=wrapCourse(cityExit.s-course);
  return ['↰  驶往山脚交通圈',Math.ceil(distance)+' m']
 }
 const port=ports.find(p=>p.to===area);
 if(!port)return ['前往山脚交通圈','沿出口路牌行驶'];
 return ['出口 '+port.key+' · '+cityRegion(area).name.split('·')[0],Math.round(Math.max(0,port.s-course))+' m']
}
function districtGoal(goal){
 if(!goal)return null;
 const start=cityOpenings.has(track.id)&&!linkRoad&&!onRamp;
 if(start&&(!goal.way.area||cityOpenings.has(goal.way.area)))return null;
 if(goal.way.area)return goal.way.area===track.id?null:goal.way.area;
 const gate=nav.destinations.find(x=>x.way.area&&nav.route(x,goal));
 return gate?.way.area
}