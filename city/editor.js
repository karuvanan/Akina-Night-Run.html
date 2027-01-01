'use strict';
const $=id=>document.getElementById(id), api=CityRoads, canvas=$('map'), ctx=canvas.getContext('2d');
const el=(tag,s,parent,cl='')=>{const v=document.createElement(tag);if(cl)v.className=cl;v.textContent=s;if(parent)parent.append(v);return v};
const button=(p,s,fn,cls='')=>{const v=el('button',s,p,cls);v.type='button';v.onclick=fn;return v};
const row=p=>el('div','',p,'row');
const block=(p,title)=>{const v=el('section','',p,'block');el('h3',title,v);return v};
const round=n=>Math.round(n*100)/100;
const key=()=> 'id'+Date.now().toString(36)+Math.round(Math.random()*30000).toString(36);
const lengthText=n=>n>=1000?(n/1000).toFixed(2)+' km':Math.round(n)+' m';
let doc,base,info,graph,originals=[],selected='harbour-ave',area='port',mode='pick',tab='list',pending=null,objectKind=null,drag=null,hover,dirty=false,car=null;
let centre=[0,0,-50],scale=.7,W=0,H=0,undo=[],redo=[],timeout;
let showProps=true,showLabels=true,publishing=false;
const icons={house:'▥',sign:'⚑',lamp:'◉',tree:'♠',garage:'▦',station:'▤',rail:'═'};
const names={house:'楼宇',sign:'指示牌',lamp:'路灯',tree:'树木',garage:'车库',station:'加油站',rail:'护栏'};
const presets={house:16,sign:6,lamp:7,tree:8,garage:16,station:16,rail:10};
const rowBy=k=>[...doc.regions,...doc.nodes,...doc.roads,...doc.objects].find(o=>o.id===k);
const toGlobal=(id,p)=>api.transform(graph.regions.get(id),p);
const toLocal=(id,p)=>api.transform(graph.regions.get(id),p,true).map(round);
const xy=p=>[(p[0]-centre[0])*scale+W/2,(p[2]-centre[2])*scale+H/2];
const at=(x,z)=>[centre[0]+(x-W*.5)/scale,4,centre[2]+(z-H*.5)/scale];
const objectPos=o=>toGlobal(o.area,o.p);
const nodeRef=n=>({node:n.id});
function toast(s){clearTimeout(timeout);$('snack').textContent=s;$('snack').hidden=false;timeout=setTimeout(()=>$('snack').hidden=true,3400)}
async function request(url,payload){
 const res=await fetch(url,payload?{method:'POST',headers:{'Content-Type':'application/json','X-Editor-Key':document.querySelector('meta[name=local]').content},body:JSON.stringify(payload)}:{cache:'no-store'});
 const result=await res.json();if(!res.ok)throw Error(result.error||'请求失败');return result
}
function ask(heading,desc,action,build=()=>{}){
 const dlg=$('promptBox');$('heading').textContent=heading;$('fields').replaceChildren();$('error').textContent='';
 el('p',desc,$('fields'));build($('fields'));$('cancel').onclick=()=>dlg.close();
 $('question').onsubmit=async e=>{
  e.preventDefault();$('confirm').disabled=true;
  try{if(await action()!==false)dlg.close()}catch(e){$('error').textContent=e.message}finally{$('confirm').disabled=false}
 };dlg.showModal()
}
function saveUndo(){
 undo.push(JSON.stringify(doc));if(undo.length>52)undo.shift();redo=[];dirty=true
}
function edit(fn){saveUndo();fn();refresh()}
function swap(a,b){if(!a.length)return;b.push(JSON.stringify(doc));doc=JSON.parse(a.pop());dirty=true;pending=null;graph=api.compile(doc,base);tool('pick');refresh()}
function refresh(){
 graph=api.compile(doc,base);
 if(!graph.regions.has(area))area=doc.regions.find(x=>!x.native)?.id||doc.regions[0].id;
 originals=[];
 for(const r of doc.regions)if(r.native)for(const [edge,data]of Object.entries(base[r.id].roads)){
  originals.push({area:r.id,edge,width:data.width,name:data.name,points:data.points.map(q=>api.transform(r,q))})
 }
 $('name').value=doc.name;$('state').textContent=dirty?'● 有未保存修改':'已保存';
 $('undo').disabled=!undo.length;$('redo').disabled=!redo.length;
 $('stats').textContent=doc.regions.length+' 地区　'+doc.roads.length+' 道路　'+graph.nodes.size+' 路口　'+lengthText([...graph.paths.values()].reduce((s,p)=>s+p.length,0));
 $('version').textContent=info.current.version;
 $('publish').disabled=!!graph.errors.length||publishing;
 $('test').disabled=graph.errors.length>0||!doc.spawn;
 const div=$('issues');div.replaceChildren();
 if(!graph.errors.length)el('span','✓　连接完整，允许发布',div,'passed');
 for(const [list,level]of [[graph.errors,'bad'],[graph.warnings,'warn']])for(const e of list){
  const b=button(div,'',()=>choose(e.ref,true),'line '+level);el('span',level==='bad'?'!':'△',b);el('span',(rowBy(e.ref)?.name||e.ref)+' · '+e.msg,b)
 }
 layoutList();inspector();draw()
}
function chosen(obj){return obj.id===selected}
function choose(id,locate=false){
 const o=rowBy(id);if(!o)return;
 selected=id;area=o.area||o.id;tool('pick');layoutList();inspector();
 if(locate)focusObject(o);draw()
}
function layoutList(){
 const pane=$('leftBody');pane.replaceChildren();
 for(const id of ['list','asset','history'])$(id+'Mode').classList.toggle('active',tab===id);
 function line(p,obj,symbol,detail=''){
  const b=button(p,'',()=>choose(obj.id,true),'line'+(chosen(obj)?' on':''));
  el('span',symbol,b,'symbol');el('span',obj.name,b);el('small',detail,b);b.title=obj.name;return b
 }
 if(tab==='list'){
  const a=block(pane,'赛道库　/　城市布局');
  for(const o of doc.regions)line(a,o,o.native?'◫':'⊞',o.native?'原区':'街区');
  const btns=row(a);
  button(btns,'＋ 新街区',()=>newRegion());button(btns,'导入 JSON',()=>intake());
  const r=block(pane,'联络道路　/　'+doc.roads.length);
  for(const o of doc.roads)line(r,o,'╱',graph.paths.has(o.id)?lengthText(graph.paths.get(o.id).length):'!');
  const x=block(pane,'交叉口');for(const o of doc.nodes)line(x,o,'⊕',String(graph.nodes.get(o.id)?.links.length||0));
  const t=block(pane,'工程文件');button(row(t),'导出地图包',exportProject);button(row(t),'重载港湾示范',()=>ask('恢复示范工程','将替换编辑中的内容，可以撤销。',async()=>install(await request('/harbour.json'))))
 }else if(tab==='asset'){
  const a=block(pane,'放置场景物件');
  for(const type of Object.keys(names))button(a,icons[type]+'　'+names[type],()=>{objectKind=type;tool('object')},'line');
  const p=block(pane,'已放置　/　'+doc.objects.length);
  for(const o of doc.objects)line(p,o,icons[o.kind]);
  button(row(a),showProps?'隐藏场景':'显示场景',()=>{showProps=!showProps;layoutList();draw()});
  button(row(a),showLabels?'隐藏标注':'显示标注',()=>{showLabels=!showLabels;layoutList();draw()})
 }else{
  const a=block(pane,'已发布版本');
  for(const h of info.history){
   const cur=h.version===info.current.version,b=el('div','',a,'block');
   el('strong',h.name,b);el('p',new Date(h.created).toLocaleString(),b);
   el('div',h.version,b,'mono');button(row(b),cur?'当前使用中':'切回此版本',()=>ask('回滚到 '+h.name,'游戏电脑将收到版本提醒。保留当前草稿。',()=>publish('rollback',{version:h.version}))).disabled=cur;
   button(row(b),'加载到草稿',()=>ask('加载历史地图','当前修改可用撤销恢复。',async()=>install(await request('/v/'+h.version+'/world.json'))))
  }
 }
}
function field(div,name,val,cb,options=null,props={}){
 const lab=el('label',name,div);
 const v=el(options?'select':'input','',lab);
 if(options)for(const [key,label]of options)v.add(new Option(label,key));
 else v.type=typeof val==='number'?'number':'text';
 if(v.type==='number')v.step=.1;
 Object.assign(v,props);v.value=val;
 if(cb)v.onchange=()=>edit(()=>cb(v.type==='number'?Number(v.value):v.value));
 return v
}
function inspector(){
 const p=$('inspect');p.replaceChildren();const o=rowBy(selected);
 el('div',o?o.id.toUpperCase():'WORLD SETTINGS',p,'tag');
 el('h2',o?.name||'选择道路或街区',p);
 const areas=doc.regions.map(a=>[a.id,a.name]);
 if(!o){
  field(p,'当前绘制地区',area,x=>area=x,areas);
  el('p','在原赛道或支路上点一下开始铺路。点空地添加曲线控制点，再点另一个路口接通。',p);
  button(row(p),'新建街区',()=>newRegion());return
 }
 field(p,'名称',o.name,v=>o.name=v,null,{maxLength:46});
 if(doc.regions.includes(o)){
  const box=row(p);
  for(const [k,label]of [['x','X / m'],['z','Z / m'],['y','高度']])field(box,label,round(o[k]),v=>o[k]=v);
  field(p,'区域旋转 / °',o.angle,v=>o.angle=v);
  el('p',o.native?'原赛道沿用原始弯道和计时设置。拖动地图上的地区标记调整位置，已连接道路随入口更新。':'拖动地区标记可整体移动本区街景、路口和控制点。',p);
  if(o.native){
   const edges=Object.entries(base[o.id].roads);
   field(p,'接入道路','main',null,edges.map(([k,d])=>[k,d.name])).onchange=e=>centrePath(originals.find(a=>a.area===o.id&&a.edge===e.target.value).points);
   button(row(p),'定位到主路',()=>centrePath(originals.find(a=>a.area===o.id&&a.edge==='main').points))
  }
  if(!o.native){
   field(p,'街景色调',o.style||'city',v=>o.style=v,[['city','城市'],['rainforest','山林'],['coast','海岸'],['neon','霓虹']]);
   if(o.description)el('p',o.description,p,'wkCitation');
   for(const src of (Array.isArray(o.credits)?o.credits:[]))el('p',String(src),p,'wkCitation')
  }
  button(row(p),'在这里铺路',()=>tool('road'));
 }else{
  field(p,'所属地区',o.area,newId=>{
   if(o.p)o.p=toLocal(newId,objectPos(o));
   else o.via=o.via.map(pos=>toLocal(newId,toGlobal(o.area,pos)));
   area=o.area=newId
  },areas);
  if(o.p){
   const g=row(p);['X','高度 Y','Z'].forEach((k,i)=>field(g,k,round(o.p[i]),v=>o.p[i]=v));
   if(doc.nodes.includes(o)){
    field(p,'路口类型',o.dead?'yes':'no',v=>o.dead=v==='yes',[['no','平交路口'],['yes','尽头路 / 回车场']]);
    button(row(p),'从此处分叉',()=>{tool('road');pending={first:nodeRef(o),via:[]}})
   }else{
    field(p,'场景类别',o.kind,v=>o.kind=v,Object.entries(names));
    const g=row(p);field(g,'尺寸 / m',o.size,v=>o.size=v);field(g,'旋转 / °',o.angle,v=>o.angle=v)
   }
  }else{
   field(p,'道路类型',o.kind,v=>o.kind=v,[['street','平面街道'],['ramp','连接匝道'],['bridge','高架桥']]);
   const g=row(p);
   field(g,'宽度 / m',o.width,v=>o.width=v,null,{min:6,max:28});
   field(g,'车流方向',o.flow,v=>o.flow=v,[['both','双向'],['forward','起 → 终'],['reverse','终 → 起']]);
   field(p,'可见护栏',o.rails,v=>o.rails=v,[['both','两侧'],['left','左侧'],['right','右侧'],['none','无']]);
   for(const [key,text]of [['from','起点'],['to','终点']]){
    const e=o[key],n=graph.nodes.get(e.node),r=base[e.area]?.roads[e.edge];
    const b=el('div','',p,'row');el('small',text+'　'+(n?.name||r?.name||'失联')+(r?' '+Math.round(e.s)+'m':''),b);
    button(b,'重新连接',()=>{tool('attach');pending={key,road:o.id}});
    if(r)field(p,text+'开口侧',e.side,v=>e.side=v,[['either','自动'],['left','左侧'],['right','右侧']])
   }
   const path=graph.paths.get(o.id);
   if(path){ 
    button(row(p),'导出这条赛道 JSON',()=>exportStreet(o));
    const c=el('canvas','',p);c.id='height';c.width=410;c.height=101;const ctx=c.getContext('2d'),a=path.points;
    const y=a.map(q=>q[1]),lo=Math.min(...y),hi=Math.max(...y);ctx.strokeStyle='#a8ee73';ctx.lineWidth=2;
    for(const q of a)ctx.lineTo(5+400*q[3]/path.length,87-69*(q[1]-lo)/Math.max(2,hi-lo));ctx.stroke();
    el('small',lengthText(path.length)+'　海拔 '+round(lo)+' – '+round(hi)+' m',p)
   }
   const points=el('details','',p);el('summary','控制点与高程 · '+o.via.length,points);
   o.via.forEach((v,i)=>{const group=row(points);['X','Y','Z'].forEach((k,j)=>field(group,k+' '+(i+1),round(v[j]),s=>o.via[i][j]=s));button(group,'×',()=>edit(()=>o.via.splice(i,1)))});
   el('p','拖动圆点修改曲线。双击路面增加控制点。',p);
   button(row(p),'在此道路设置出生点',()=>tool('spawn'));
   if(doc.spawn?.road===selected){
    field(p,'出发里程 / %',round(doc.spawn.at*100),v=>doc.spawn.at=api.clamp(v/100,0,1));
    field(p,'车头方向',+doc.spawn.reverse,v=>doc.spawn.reverse=!!Number(v),[['0','沿正向'],['1','沿反向']])
   }
  }
 }
 const a=row(p);button(a,'定位',()=>focusObject(o));button(a,'移除',remove,'danger').disabled=!!o.native
}
function remove(){
 const o=rowBy(selected);if(!o||o.native)return;
 if(doc.regions.includes(o)&&[...doc.nodes,...doc.roads,...doc.objects].some(a=>a.area===o.id))return toast('先移走本区的街道和场景');
 if(doc.nodes.includes(o)&&graph.nodes.get(o.id)?.links.length)return toast('请先移除或改接相邻路段');
 edit(()=>{for(const k of ['regions','roads','nodes','objects'])doc[k]=doc[k].filter(a=>a!==o);if(doc.spawn?.road===selected)doc.spawn=null;selected=null})
}

function draw(){
 if(!doc)return;
 const dpr=Math.min(devicePixelRatio,2);W=canvas.clientWidth;H=canvas.clientHeight;
 if(canvas.width!==Math.round(W*dpr)||canvas.height!==Math.round(H*dpr)){canvas.width=W*dpr;canvas.height=H*dpr}
 const c=ctx;c.setTransform(dpr,0,0,dpr,0,0);
 c.fillStyle='#0e1b21';c.fillRect(0,0,W,H);
 const n=[1,2,5,10,25,50,100,200,500,1000,2000,5000,10000].find(x=>x*scale>=49)||10000;
 c.lineWidth=1;c.strokeStyle='#1c3036';c.beginPath();
 for(let x=xy([0,0,0])[0]%(n*scale);x<W;x+=n*scale){c.moveTo(x,0);c.lineTo(x,H)}
 for(let z=xy([0,0,0])[1]%(n*scale);z<H;z+=n*scale){c.moveTo(0,z);c.lineTo(W,z)}
 c.stroke();$('ruler').style.width=n*scale+'px';$('ruler').textContent=lengthText(n);
 function label(s,x,y,color='#dbede9',size=11){
  c.font='600 '+size+'px "Microsoft YaHei", sans-serif';c.textAlign='center';c.textBaseline='middle';c.lineWidth=4;c.strokeStyle='#0f191ff5';c.strokeText(s,x,y);c.fillStyle=color;c.fillText(s,x,y)
 }
 function dot(p,r,fill,outline='#102027'){
  const [x,z]=xy(p);c.beginPath();c.arc(x,z,r,0,2*Math.PI);c.fillStyle=fill;c.fill();c.lineWidth=1.7;c.strokeStyle=outline;c.stroke()
 }
 function line(ps,width,tint,dash=[]){
  c.strokeStyle=tint;c.lineWidth=width;c.setLineDash(dash);c.beginPath();
  for(const v of ps)c.lineTo(...xy(v));
  c.stroke();c.setLineDash([])
 }
 for(const [id,area] of graph.regions){
  if(!area.native)continue;
  for(const b of base[id].buildings){
   const [x,z]=xy(toGlobal(id,[b[0],0,b[1]]));if(x< -200||x>W+200||z< -200||z>H+200)continue;
   c.save();c.translate(x,z);c.rotate(-area.angle*Math.PI/180);c.fillStyle='#1e323a';c.fillRect(-b[2]*scale,-b[3]*scale,b[2]*scale*2,b[3]*scale*2);c.restore()
  }
 }
 c.lineCap='round';c.lineJoin='round';
 for(const orig of originals){
  const main=orig.edge==='main',w=Math.max(main?3:1.7,orig.width*scale);
  line(orig.points,w+2,main?'#558696':'#3a6574');line(orig.points,w,'#233944');
  if(main)line(orig.points,1.08,'#a4c5cb',[5,4]);
  if(scale>.38&&showLabels&&!main){const [x,z]=xy(orig.points[orig.points.length>>1]);label(orig.name,x,z-12,'#7e9fa8',10)}
 }
 if(showProps)for(const o of doc.objects){
  const [x,y]=xy(objectPos(o));const sz=Math.max(5,o.size*scale);
  c.save();c.translate(x,y);c.rotate(-o.angle*Math.PI/180);c.fillStyle=chosen(o)?'#b5f576':o.kind==='tree'?'#396c4d':o.kind==='house'?'#465865':'#56b9b7';
  c.fillRect(-sz*.5,-sz*.39,sz,sz*.78);c.restore();
  if(scale>.72&&showLabels&&o.kind!=='house'||chosen(o))label(o.name,x,y-14,'#96d1d0',11)
 }
 for(const r of graph.paths.values()){
  const ok=chosen(r),bad=graph.errors.some(e=>e.ref===r.id),w=Math.max(4,scale*r.width);
  line(r.points,w+3,bad?'#fb7769':ok?'#bcf682':'#669c96');line(r.points,w,ok?'#375445':'#264046');line(r.points,1.15,ok?'#cbff8e':'#99dacf',[7,6]);
  const mid=api.station(r.points,r.length*.5),[x,z]=xy(mid);
  if(scale>.19&&showLabels||ok)label(r.name,x,z-18,ok?'#b5f576':'#cee6de',ok?13:11);
  if(r.flow!=='both'){
   const v=api.station(r.points,r.length*.5+1);c.save();c.translate(x,z);c.rotate(Math.atan2(v[2]-mid[2],v[0]-mid[0])+(r.flow==='reverse'?Math.PI:0));c.fillStyle='#ffe583';c.beginPath();c.moveTo(8,0);c.lineTo(-6,-5);c.lineTo(-6,5);c.closePath();c.fill();c.restore()
  }
  for(let i=0;i<2;i++){
   const pt=i?r.points.at(-1):r.points[0],e=i?r.to:r.from;
   if(!e.node){
    const [x,z]=xy(pt);dot(pt,6,'#ffad64');
    if(scale>.19)label(graph.regions.get(e.area).name.slice(0,6),x,z-18,'#ffbd79')
   }
  }
  if(ok){
   line(r.control,1.1,'#e1ffb999',[4,5]);
   for(const c of r.control)dot(c,5,'#0f201c','#cafa92')
  }
 }
 for(const n of graph.nodes.values()){
  const [x,z]=xy(n.pos);dot(n.pos,chosen(n)?8:5.5,n.dead?'#ffbd7a':'#102127',chosen(n)?'#fff':'#95eabd');
  if(showLabels&&scale>.22)label(n.name,x,z+17,'#94b5b3',11)
 }
 for(const r of doc.regions){
  const [x,z]=xy([r.x,0,r.z]);if(r.id===selected||scale<.29||!r.native){
   c.fillStyle=r.native?'#77b1d1':'#a9ed7a';c.fillRect(x-5,z-5,10,10);
   label(r.name,x,z-21,r.native?'#bde3ff':'#ceffa2',13)
  }
 }
 if(doc.spawn&&graph.paths.has(doc.spawn.road)){
  const r=graph.paths.get(doc.spawn.road),s=r.length*doc.spawn.at,[x,z]=xy(api.station(r.points,s));
  c.fillStyle='#ff9b51';c.fillRect(x-1,z-24,2,25);c.fillRect(x,z-24,15,10);
 }
 if(pending?.first){
  const v=[pointOf(pending.first),...pending.via.map(p=>toGlobal(area,p))];
  if(hover)v.push(hover.pos);line(v,2.7,'#ffe395',[5,5]);v.forEach(p=>dot(p,4,'#ffe395'))
 }
 if(hover?.pt&&mode!=='pick')dot(hover.pt,8,'#1d3035','#fff');
 const hints={pick:'拖动圆点调弯　·　右键平移　·　滚轮缩放',road:pending?'点空地加控制点，点现有道路或路口接通 · Esc 退出':'点蓝色原路、绿色联络道或路口开始',node:'点击联络道插入路口，点空地新建路口',object:'点击放置 '+names[objectKind]+' · Esc 结束',attach:'点击接入道路或路口设置新端点',spawn:'点击联络道设置出生点 · Shift 反向'};
 $('hint').textContent=hints[mode]
}
function fitPoints(arr){
 if(!arr.length)return;
 let x=Infinity,z=Infinity,a=-Infinity,b=-Infinity;
 for(const v of arr){x=Math.min(x,v[0]);z=Math.min(z,v[2]);a=Math.max(a,v[0]);b=Math.max(b,v[2])}
 centre=[(x+a)/2,4,(z+b)/2];scale=api.clamp(Math.min((W-92)/Math.max(90,a-x),(H-178)/Math.max(115,b-z)),.025,10);draw()
}
function home(){fitPoints([...graph.paths.values()].flatMap(p=>p.points))}
function centrePath(ps){fitPoints(ps)}
function focusObject(o){
 if(o.native)return fitPoints(originals.find(r=>r.area===o.id&&r.edge==='main').points);
 if(graph.paths.has(o.id))return fitPoints(graph.paths.get(o.id).points);
 centre=o.p?objectPos(o):[o.x,o.y,o.z];scale=o.p?1.36:.54;draw()
}
function zoom(x,z,f){const p=at(x,z);scale=api.clamp(scale*f,.017,15);const v=at(x,z);centre[0]+=p[0]-v[0];centre[2]+=p[2]-v[2];draw()}
function tool(k){
 if(pending?.old&&!pending?.committed){
  doc=JSON.parse(pending.old);graph=api.compile(doc,base)
 }
 mode=k;pending=null;
 for(const b of document.querySelectorAll('[data-tool]'))b.classList.toggle('active',k===b.dataset.tool);
 if(graph)draw()
}
function hit(x,z){
 const pos=at(x,z);let best=15/scale,res={pos};
 function tryPoint(q,data,r=12){
  const d=api.dist(pos,q);
  if(d*scale<=r&&d<best){best=d;res={pos,pt:q,...data}}
 }
 const r=graph.paths.get(selected);
 if(r&&mode==='pick')r.control.forEach((pt,i)=>tryPoint(pt,{id:r.id,index:i,what:'handle'},10));
 for(const n of graph.nodes.values())tryPoint(n.pos,{id:n.id,what:'node'});
 if(mode==='pick'){
  if(showProps)for(const a of doc.objects)tryPoint(objectPos(a),{id:a.id,what:'object'},11);
  for(const a of doc.regions)tryPoint([a.x,a.y,a.z],{id:a.id,what:'region'},11)
 }
 if(res.pt)return res;
 for(const v of [...graph.paths.values(),...originals]){
  const q=api.nearest(v.points,pos[0],pos[2]);
  if(q&&q.d<best&&q.d<=v.width/2+10/scale){
   res={pos,pt:q.p,r:v,id:v.id||v.area,what:v.id?'road':'native',seg:q.index,yaw:q.yaw};best=q.d
  }
 }
 return res
}
function pointOf(ref){
 if(ref.node)return graph.nodes.get(ref.node).pos;
 return toGlobal(ref.area,api.station(base[ref.area].roads[ref.edge].points,ref.s))
}
function newNode(pos){
 const n={id:key(),area,p:toLocal(area,pos),name:'路口 '+(doc.nodes.length+1),dead:false};doc.nodes.push(n);return n
}
function splitRoad(h){
 const road=rowBy(h.id),r=h.r,n=newNode(h.pt);
 const ratio=h.pt[3]/r.length,t=road.via;
 let i=0;while(i<t.length&&api.nearest(r.points,...[r.control[i+1][0],r.control[i+1][2]]).p[3]<h.pt[3])i++;
 const after={...structuredClone(road),id:key(),name:road.name.slice(0,39)+' · 续',from:nodeRef(n),via:t.slice(i)};
 road.via=t.slice(0,i);road.to=nodeRef(n);doc.roads.push(after);
 if(doc.spawn?.road===road.id){
  const sp=doc.spawn;
  if(sp.at>ratio){sp.road=after.id;sp.at=(sp.at-ratio)/(1-ratio)}else sp.at=sp.at/Math.max(.0001,ratio)
 }
 return n
}
function anchor(h){
 if(h.what==='node')return {node:h.id};
 if(h.what==='native')return {area:h.r.area,edge:h.r.edge,s:round(h.pt[3]),side:'either'};
 if(h.what==='road'){
  if(h.pt[3]<4)return h.r.from;if(h.r.length-h.pt[3]<4)return h.r.to;
  return nodeRef(splitRoad(h))
 }
}
function pickSpot(h,e){
 if(mode==='pick'){
  if(!h.id){selected=null;layoutList();inspector();draw();return}
  choose(h.id);
  let o=rowBy(h.id);
  if(h.what==='handle'&&(h.index===0||h.index===graph.paths.get(h.id).control.length-1)){
   const ref=h.index===0?o.from:o.to;
   if(ref.node){o=rowBy(ref.node);choose(o.id);h.what='node'}
   else{tool('attach');pending={key:h.index===0?'from':'to',road:o.id};return}
  }
  if(h.what==='native'&&!e.shiftKey)return;
  if(['native','node','object','handle','region'].includes(h.what))drag={h,obj:o,start:h.pos,x:o.x,z:o.z,old:JSON.stringify(doc)};
  return
 }
 if(mode==='node'){
  edit(()=>{const p=h.what==='road'?splitRoad(h):newNode(h.pt||h.pos);selected=p.id;tool('pick')});return
 }
 if(mode==='object'){
  edit(()=>{const p=h.pos;p[1]=h.pt?.[1]??4;
   const obj={id:key(),kind:objectKind,name:names[objectKind],area,p:toLocal(area,p),size:presets[objectKind],angle:0};
   doc.objects.push(obj);selected=obj.id
  });return
 }
 if(mode==='spawn'){
  if(!h.r?.id)return toast('请点新增的道路中心线');
  edit(()=>{doc.spawn={road:h.id,at:round(h.pt[3]/h.r.length),reverse:e.shiftKey};selected=h.id;tool('pick')});return
 }
 if(mode==='attach'){
  if(!h.pt||pending.road===h.id)return toast('请选另一条道路或路口');
  const {road,key}=pending;edit(()=>{rowBy(road)[key]=anchor(h);tool('pick')});return
 }
 if(mode!=='road')return;
 if(!pending){
  if(!h.pt)return toast('起点需要吸附到现有赛道、道路或路口');
  const old=JSON.stringify(doc),ref=anchor(h);
  if(!ref)return;
  pending={first:ref,via:[],old};graph=api.compile(doc,base);draw();return
 }
 if(!h.pt&&!e.altKey){
  const p=h.pos;p[1]=pointOf(pending.first)[1];
  pending.via.push(toLocal(area,p));draw();return
 }
 const {old,first,via}=pending;
 const last=h.pt?anchor(h):nodeRef(newNode(h.pos));
 if(!last)return;
 if(e.altKey&&last.node)rowBy(last.node).dead=true;
 undo.push(old);redo=[];dirty=true;
 const road={id:key(),area,name:'新街道 '+(doc.roads.length+1),from:first,to:last,via,width:12,kind:'street',flow:'both',rails:'both'};
 doc.roads.push(road);
 if(!doc.spawn)doc.spawn={road:road.id,at:.5,reverse:false};
 selected=road.id;pending=null;tool('pick');refresh()
}
function shift(ev){
 const box=canvas.getBoundingClientRect(),x=ev.clientX-box.left,z=ev.clientY-box.top;return [x,z]
}
canvas.oncontextmenu=e=>e.preventDefault();
canvas.onwheel=e=>{e.preventDefault();zoom(...shift(e),Math.exp(-e.deltaY*.0014))};
canvas.onpointerdown=e=>{
 const [x,z]=shift(e);canvas.focus();canvas.setPointerCapture(e.pointerId);
 if(e.button!==0||e.ctrlKey){drag={pan:true,x,z,centre:[...centre]};canvas.classList.add('hand');return}
 pickSpot(hit(x,z),e)
};
canvas.onpointermove=e=>{
 const [x,z]=shift(e),p=at(x,z);
 $('pos').textContent='X '+p[0].toFixed(1)+'　Z '+p[2].toFixed(1);
 if(!drag){hover=hit(x,z);if(mode!=='pick')draw();return}
 if(drag.pan){centre[0]=drag.centre[0]-(x-drag.x)/scale;centre[2]=drag.centre[2]-(z-drag.z)/scale;draw();return}
 const {obj,h}=drag;
 if(api.dist(drag.start,p)*scale<2)return;
 if(h.what==='handle'){const a=obj.via[h.index-1];p[1]=toGlobal(obj.area,a)[1];obj.via[h.index-1]=toLocal(obj.area,p)}
 else if(obj.p){p[1]=objectPos(obj)[1];obj.p=toLocal(obj.area,p)}
 else{obj.x=round(drag.x+p[0]-drag.start[0]);obj.z=round(drag.z+p[2]-drag.start[2])}
 drag.changed=true;graph=api.compile(doc,base);draw()
};
canvas.onpointerup=canvas.onpointercancel=()=>{
 if(drag?.changed){undo.push(drag.old);redo=[];dirty=true;refresh()}
 drag=null;canvas.classList.remove('hand')
};
canvas.ondblclick=e=>{
 if(mode!=='pick')return;
 const h=hit(...shift(e));
 if(h.what!=='road')return;
 const r=rowBy(h.id),p=h.pt,i=h.r.control.slice(1,-1).filter(q=>api.nearest(h.r.points,q[0],q[2]).p[3]<p[3]).length;
 edit(()=>{r.via.splice(i,0,toLocal(r.area,p));selected=r.id})
};

function newRegion(){
 let input;
 ask('建立新街区','新街区将放在当前视图中心，可通过路口与已有赛道接通。',()=>{
  const obj={id:key(),name:input.value.trim(),x:round(centre[0]),z:round(centre[2]),y:0,angle:0,native:false};
  if(!obj.name)throw Error('请输入街区名称');
  edit(()=>{doc.regions.push(obj);selected=area=obj.id})
 },p=>{input=field(p,'名称','新城区 '+(doc.regions.length-4),null);input.required=true})
}
function install(v){
 const g=api.compile(v,base);
 if(g.errors.length&&(!g.regions.size||g.errors.some(e=>e.ref==='world')))throw Error(g.errors[0].msg);
 saveUndo();doc=v;selected=doc.spawn?.road||v.roads.at(-1)?.id;area=rowBy(selected)?.area;graph=g;
 pending=null;tool('pick');refresh();home()
}
function exportProject(){
 const link=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(doc,null,2)],{type:'application/json'}));
 link.href=url;link.download=doc.name.replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]/g,'_')+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),5000)
}
async function publish(op,opt={}){
 if(publishing)return;
 try{
  publishing=true;
  $('publish').disabled=true;
  const v=await request('/api/'+op,{base:info.current.version,doc,...opt});
  if(op!=='rollback')dirty=false;
  Object.assign(info,v);const built=v.output?' · 已生成 '+v.output.name+'，可上传 GitHub':'';toast({draft:'草稿已保存在本机',publish:'发布成功 · 玩家停车后按 N 即可更新',rollback:'已切换发布版本，草稿仍保留'}[op]+built);if(v.output)showBuildResult(v.output,op)
 }finally{publishing=false;refresh()}
}
function publishDialog(){
 if(graph.errors.length)return toast('请先修复错误');
 if(pending?.first)return toast('请完成正在铺设的道路');
 ask('发布到游戏和局域网','将更新 '+info.game+' 和局域网地图。'+doc.name+' · '+graph.paths.size+' 条道路 / '+graph.nodes.size+' 个路口。请先备份外部修改，发布后可从发布记录中回滚。',()=>publish('publish'),node=>{
  el('b',graph.warnings.length?graph.warnings.length+' 条提醒，请检查后发布':'✓ 已通过路网检查',node,graph.warnings.length?'warn':'passed');
  for(const issue of graph.warnings.slice(0,5))el('p',(rowBy(issue.ref)?.name||issue.ref)+' · '+issue.msg,node)
 })
}
// Perspective sketch for quick curvature/grade checks. The WebGL player is
// the full-physics preview, kept independent of this lightweight renderer.
const keysDown=new Set();let lastSim=0;
function beginTest(){
 if(!doc.spawn||graph.errors.length)return toast('先检查路口和出生点');
 const sp=doc.spawn,r=graph.paths.get(sp.road),s=r.length*sp.at;
 const q=api.station(r.points,s),b=api.station(r.points,s+1),a=api.station(r.points,s-1);
 car={x:q[0],y:q[1],z:q[2],yaw:Math.atan2(b[0]-a[0],b[2]-a[2])+(sp.reverse?Math.PI:0),speed:0,road:r};
 $('simulation').hidden=false;keysDown.clear();lastSim=performance.now();requestAnimationFrame(sim)
}
function endTest(){car=null;keysDown.clear();$('simulation').hidden=true}
function sim(now){
 if(!car)return;
 const dt=api.clamp((now-lastSim)/1000,0,.045);lastSim=now;
 const held=k=>+keysDown.has(k);
 car.speed=api.clamp((car.speed+(held('KeyW')*14-held('KeyS')*18)*dt)*Math.exp(-dt*.45),-12,36);
 car.yaw+=(held('KeyA')-held('KeyD'))*dt*api.clamp(car.speed*.18,-1.24,1.24);
 const si=Math.sin(car.yaw),co=Math.cos(car.yaw),x=car.x+car.speed*dt*si,z=car.z+car.speed*dt*co;
 let hit=null,cost=Infinity;
 for(const r of [...graph.paths.values(),...originals]){
  const q=api.nearest(r.points,x,z);
  if(!q||Math.abs(q.p[1]-car.y)>3.4)continue;
  const d=q.d+Math.abs(car.y-q.p[1]);
  if(d<cost&&q.d<=r.width*.5-.87){cost=d;hit={r,q}}
 }
 if(hit)Object.assign(car,{x,z,y:hit.q.p[1],road:hit.r});else car.speed*=.35;
 const c=$('preview'),m=c.getContext('2d');c.width=W;c.height=H;
 const g=m.createLinearGradient(0,0,0,H*.48);g.addColorStop(0,'#172c44');g.addColorStop(1,'#75a4a8');m.fillStyle=g;m.fillRect(0,0,W,H*.48);m.fillStyle='#1c3934';m.fillRect(0,H*.48,W,H*.52);
 const faces=[];
 function pt(q){
  const dx=q[0]-car.x,dz=q[2]-car.z;
  const d=dx*si+dz*co+2.55;
  if(d<.4||d>430)return null;
  return [W/2+(dx*co-dz*si)*W*.68/d,H*.462+(car.y+1.32-q[1])*W*.68/d,d]
 }
 function quad(v,tint){
  if(!v.every(Boolean))return;
  faces.push([v[0][2],v,tint])
 }
 for(const r of [...originals,...graph.paths.values()]){
  const ps=r.points;let old=null;
  for(let i=0;i<ps.length;i++){
   const p=ps[i],b=ps[i+1]||p,a=ps[i-1]||p;
   if(Math.abs(p[0]-car.x)+Math.abs(p[2]-car.z)>600){old=null;continue}
   const yaw=Math.atan2(b[0]-a[0],b[2]-a[2]),v=[-r.width*.5,-r.width*.5+.4,-.09,.09,r.width*.5-.4,r.width*.5].map(d=>pt([p[0]+Math.cos(yaw)*d,p[1],p[2]-Math.sin(yaw)*d]));
   if(old)for(let k=0;k<5;k++)quad([old[k],v[k],v[k+1],old[k+1]],k===2&&i%4>1?'#dae1d1':k===0||k===4?'#daac62':r.id?'#3c494b':'#455261');
   old=v
  }
 }
 for(const a of graph.places){
  const q=pt(a.pos);if(!q)continue;
  const size=api.clamp(W*.48*a.size/q[2],3,460);
  faces.push([q[2],null,'',()=>{m.fillStyle=a.kind==='tree'?'#31583d':'#283e50';m.fillRect(q[0]-size/2,q[1]-size,size,size);m.fillStyle='#f3d583';m.fillRect(q[0]-size/2,q[1]-size,size,2);m.fillText(a.name,q[0]-size/2,q[1]-size-6)}])
 }
 for(const [,v,t,f] of faces.sort((a,b)=>b[0]-a[0])){
  if(f){f();continue}
  m.fillStyle=m.strokeStyle=t;m.beginPath();for(const p of v)m.lineTo(p[0],p[1]);m.closePath();m.fill();m.stroke()
 }
 $('simInfo').textContent=car.road.name+' · '+Math.round(car.speed*3.6)+' km/h　W A S D';
 if(car)requestAnimationFrame(sim)
}

async function init(){
 $('physics').onclick=testInGame;
 [base,info]=await Promise.all([request('/basemap.json'),request('/api/project')]);doc=info.world;
 selected=doc.spawn?.road||doc.roads[0]?.id;area=rowBy(selected)?.area||doc.regions[0].id;
 $('name').onchange=e=>edit(()=>doc.name=e.target.value);
 $('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('host').value);toast('已复制玩家地址')}catch{toast($('host').value)}};
 for(const ip of [...info.links,location.origin+'/play/'])$('host').add(new Option(ip,ip));
 for(const b of document.querySelectorAll('[data-tool]'))b.onclick=()=>tool(b.dataset.tool);
 for(const key of ['list','asset','history'])$(key+'Mode').onclick=()=>{tab=key;layoutList()};
 $('check').onclick=()=>{refresh();toast(graph.errors.length?'发现 '+graph.errors.length+' 处错误':'检查通过')};
 
 $('save').onclick=()=>publish('draft').catch(e=>toast(e.message));
 $('publish').onclick=publishDialog;$('test').onclick=beginTest;
 $('endTest').onclick=endTest;$('restart').onclick=()=>{car=null;beginTest()};
 $('undo').onclick=()=>swap(undo,redo);$('redo').onclick=()=>swap(redo,undo);
 $('fit').onclick=()=>fitPoints(originals.flatMap(r=>r.points));
 $('home').onclick=home;$('zin').onclick=()=>zoom(W/2,H/2,1.35);$('zout').onclick=()=>zoom(W/2,H/2,.7);
 addEventListener('keydown',e=>{
  if($('workshop').open||$('promptBox').open||/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return;
  if(car){if(e.key==='Escape')endTest();else keysDown.add(e.code);return}
  if(e.ctrlKey&&e.code==='KeyS'){e.preventDefault();$('save').click();return}
  if(e.ctrlKey&&e.code==='KeyZ'){e.preventDefault();swap(undo,redo);return}
  if(e.ctrlKey&&e.code==='KeyY'){swap(redo,undo);return}
  if(e.key==='Escape'){if(pending?.old)doc=JSON.parse(pending.old);pending=null;tool('pick');refresh();return}
  if(e.key==='Delete')remove();
  const k={KeyV:'pick',KeyR:'road',KeyJ:'node'}[e.code];if(k)tool(k)
 });
 addEventListener('keyup',e=>keysDown.delete(e.code));
 addEventListener('blur',()=>keysDown.clear());
 addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=true}});
 new ResizeObserver(draw).observe(canvas);
 refresh();home();tool('pick')
}
init().catch(e=>{toast(e.message);$('state').textContent='读取出错 · '+e.message;console.error(e)});

// Preview drafts only on the editor origin. There is no draft-reading endpoint
// on the LAN player. A draft never changes the release the other cars see.
function testInGame(){
 if(!doc.spawn||graph.errors.length||pending)return toast('先完成铺路，修复错误并设置出生点');
 try{
  const item='preview-'+Array.from(crypto.getRandomValues(new Uint8Array(10)),v=>v.toString(16).padStart(2,'0')).join('');
  for(const k of Object.keys(localStorage).filter(k=>/^preview-[a-f0-9]{20}$/.test(k)).slice(0,-1))localStorage.removeItem(k);
  localStorage.setItem(item,JSON.stringify(doc));
  window.open('/play/?workshop='+item.slice(8)+'&spawn=city','_blank','noopener');
  toast('已在单独标签页打开草稿 · 尚未发布')
 }catch(e){toast('本地试玩遇到错误 · '+e.message)}
}
