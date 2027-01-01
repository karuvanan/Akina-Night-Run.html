'use strict';
// This file is loaded last, after the ordinary editor. The first five
// circuits are immutable timing maps. New geometry extends the driving graph.
const transfer=globalThis.CityTransfer;
const panel=$('workshop'),stage=$('workArea'),go=$('workGo'),note=$('workNote');
let inbox=[],seen='',workMode='',chosenFile=null,proposed=null,polling=false;
const empty=v=>v.replaceChildren();
function msg(v,warning=false){note.textContent=v;note.classList.toggle('bad',warning)}
function resetWorkshop(key,title){
 if(!doc||!info)return;
 if(pending?.first)return toast('请先完成铺路，或按 Esc 取消');
 if(panel.open)panel.close();
 workMode=key;$('workTitle').textContent=title;chosenFile=proposed=null;
 empty(stage);msg('');go.disabled=false;go.hidden=false;go.onclick=null;
 panel.dataset.workMode=key;panel.showModal()
}
function fieldSet(parent,title,initial,items){
 const a=el('label','',parent,'wkInput');el('span',title,a);
 const x=el(items?'select':'input','',a);
 if(items)for(const [id,name] of items)x.add(new Option(name,id));
 else {x.type='text';x.maxLength=160}
 x.value=initial;return x
}
function jsonText(value){
 const clean=value.trim().replace(/^\uFEFF/,'').replace(/^```(?:json|geojson)?\s*/i,'').replace(/\s*```$/,'');
 if(new Blob([clean]).size>3*1024*1024)throw Error('文件超过 3 MB，请先精简点列');
 try{return JSON.parse(clean)}catch(err){throw Error('JSON 解析失败，请只保留一个完整对象 · '+err.message)}
}
async function openWorkshopFile(source,name){
 const entry=transfer.parse(jsonText(source),name);
 if(entry.format==='project'){
  const verified=api.compile(entry.world,base);
  if(verified.errors.length)throw Error(verified.errors[0].msg);
  panel.close();
  return ask('打开整张工程图','「'+entry.name+'」是完整工程。确认后会替换当前画布，可撤销。只想新增一条街道，请改选带 points 的 JSON。',()=>install(entry.world))
 }
 chosenFile=entry;proposed=null;go.hidden=false;panel.dataset.workMode='review';panel.scrollTop=0;
 empty(stage);$('workTitle').textContent='确认赛道接入口';
 const wrap=el('div','',stage,'wkGrid');
 const side=el('section','',wrap),view=el('section','',wrap,'wkView');
 el('div',name,side,'wkSmall');el('h3',entry.name,side);if(doc.regions.some(r=>r.name===entry.name))el('p','已存在同名地区，继续会作为独立副本接入。',side,'warn');
 const stats=el('p',entry.src.length+' 个点  /  '+lengthText(entry.length)+'  /  '+entry.props.length+' 个物件',side);
 const ports=doc.nodes.slice().sort((a,b)=>Number(b.dead)-Number(a.dead));
 const targets=ports.map(v=>[v.id,(v.dead?'尽头 · ':'路口 · ')+v.name]);
 for(const v of doc.regions)if(v.native)targets.push([v.id,'原赛道 · '+v.name]);
 const selectedRoad=graph.paths.get(selected);
 const preferred=graph.nodes.has(selected)||graph.regions.get(selected)?.native?selected:graph.nodes.get(selectedRoad?.to.node)?.dead?selectedRoad.to.node:targets[0][0];
 const anchor=fieldSet(side,'接到现有路网',preferred,targets);
 const meter=fieldSet(side,'主线接入里程（m）',0);
 meter.type='number';meter.min=0;meter.step='.1';
 const shape=fieldSet(side,'路线形状',entry.closed?'yes':'no',[['yes','环线 · 接回入口'],['no','开放 · 尽头可原路返回']]);
 const ratio=fieldSet(side,'每单位米数（只缩放平面）',String(entry.factor));
 ratio.type='number';ratio.min='.0001';ratio.max='1000';ratio.step='any';
 const theme=fieldSet(side,'沿街风格',entry.style,[['city','城市街景'],['rainforest','山林'],['coast','海滨'],['neon','霓虹夜街']]);
 if(entry.credits.length){el('span','参考资料',side,'wkSmall');for(const item of entry.credits.slice(0,4))el('p',item,side,'wkSource')}
 const test=button(side,'重新检查接入位置',review,'wkWide');
 const cv=el('canvas','',view,'wkMap');cv.width=1080;cv.height=646;
 const legend=el('div','当前路网   /   新赛道   /   接入路',view,'wkLegend');
 const details=el('div','',view,'wkDetail');
 const snapshot=doc;
 function invalidate(){proposed=null;go.disabled=true;msg('参数已改变，请重新检查后合并。')}
 function resetAnchor(){
  const road=base[anchor.value]?.roads.main;
  meter.parentNode.hidden=!road;
  if(road){meter.max=road.points.at(-1)[3];meter.value=(Number(meter.max)*.25).toFixed(1)}
  invalidate()
 }
 function review(){
  invalidate();test.disabled=true;msg('正在检查弯道、交叉口、海拔和路旁空间…');
  const options={anchor:anchor.value,scale:Number(ratio.value),closed:shape.value==='yes',at:Number(meter.value)};
  const token=Symbol();test.task=token;
  setTimeout(()=>{
   if(!panel.open||test.task!==token||entry!==chosenFile)return;
   try{
    if(doc!==snapshot)throw Error('画布已更改，请重新导入');
    proposed=transfer.integrate(doc,base,{...entry,style:theme.value},api,options);
    paintPreview(cv,proposed);
    const zone=proposed.world.regions.at(-1);
    stats.textContent=entry.src.length+' 个点　/　'+entry.props.length+' 件场景物件';
    legend.replaceChildren();
    for(const [tag,c]of [['原路','#8babbc'],['新赛道','#b0f473'],['接入路','#ffc376'],['出生点','#f6ffff']]){
     const k=el('span','━  '+tag,legend);k.style.color=c
    }
    details.textContent=lengthText(proposed.length)+'  ·  接入路 '+lengthText(proposed.connector)+'  ·  转角 '+Math.round(zone.angle)+'°'+(proposed.rise?'  ·  抬升 22 米':'');
    const warnings=proposed.preview.warnings;
    msg('路网通过 · 将新增一个街区，保留现有地区，并把试车出生点设在新路。'+(warnings.length?'有 '+warnings.length+' 条提醒，合并后请在右下角复查。':''));
    go.disabled=false
   }catch(e){details.textContent='';msg(e.message,true);cv.getContext('2d').clearRect(0,0,cv.width,cv.height)}
   finally{test.disabled=false}
  },30)
 }
 go.textContent='确认合并到草稿';go.disabled=true;
 go.onclick=()=>{
  if(!proposed||doc!==snapshot)return msg('请重新检查位置',true);
  const {world,main}=proposed;
  install(world);panel.close();focusObject(graph.paths.get(main));
  toast('已接入 '+entry.name+' · 可撤销，建议先 3D 试车再发布')
 };
 for(const v of [ratio,meter,shape,theme])v.oninput=()=>{test.task=null;test.disabled=false;invalidate()};
 anchor.onchange=()=>{resetAnchor();review()};
 resetAnchor();review()
}
function paintPreview(cv,data){
 const g=cv.getContext('2d'),w=cv.width,h=cv.height,model=data.preview;
 const roads=[...model.paths.values()],paths=roads.filter(p=>p.area===data.area);
 let x=Infinity,z=Infinity,x2=-Infinity,z2=-Infinity;
 for(const r of paths)for(const p of r.points){x=Math.min(x,p[0]);z=Math.min(z,p[2]);x2=Math.max(x2,p[0]);z2=Math.max(z2,p[2])}
 const zoom=Math.min((w-116)/Math.max(60,x2-x),(h-100)/Math.max(60,z2-z));
 const project=v=>[w*.5+zoom*(v[0]-(x+x2)*.5),h*.5+zoom*(v[2]-(z+z2)*.5)];
 g.fillStyle='#0a151b';g.fillRect(0,0,w,h);g.strokeStyle='#172a32';g.lineWidth=1;g.beginPath();
 for(let i=0;i<w;i+=47){g.moveTo(i,0);g.lineTo(i,h)}
 for(let i=0;i<h;i+=47){g.moveTo(0,i);g.lineTo(w,i)}
 g.stroke();
 function trace(v,color,size){
  g.strokeStyle=color;g.lineWidth=size;g.lineJoin='round';g.beginPath();
  for(const p of v)g.lineTo(...project(p));g.stroke()
 }
 for(const e of originals)trace(e.points,'#425869',3);
 for(const r of roads)if(r.area!==data.area)trace(r.points,'#86a5b3',3);
 for(const r of paths)trace(r.points,r.id===data.link?'#ffc376':'#b0f473',5);
 for(const prop of model.places)if(prop.area===data.area){
  const [u,v]=project(prop.pos);g.fillStyle='#68dfcb';g.fillRect(u-4,v-4,8,8)
 }
 const path=model.paths.get(data.main),[u,v]=project(api.station(path.points,path.length*data.world.spawn.at));
 g.fillStyle='white';g.beginPath();g.arc(u,v,10,0,Math.PI*2);g.fill();g.strokeStyle='#326968';g.lineWidth=3;g.stroke()
}
async function inboxRefresh(){
 if(!doc||polling)return;
 try{
  polling=true;
  const data=await request('/api/inbox'),signature=JSON.stringify(data.files);
  if(signature===seen)return;
  seen=signature;inbox=data.files;
  $('newCount').textContent=inbox.length?' · '+inbox.length:'';
  if(panel.open&&workMode==='intake'&&!chosenFile)fillItems()
 }catch(e){if(panel.open&&workMode==='intake')msg(e.message,true)}
 finally{polling=false}
}
function fillItems(){
 const list=$('inboxList');if(!list)return;empty(list);
 for(const item of inbox){
  const b=button(list,'',async()=>{
   try{
    const res=await request('/api/inbox?read='+encodeURIComponent(item.path));
    await openWorkshopFile(res.text,item.name)
   }catch(e){msg(e.message,true)}
  },'wkItem');
  el('strong',item.name,b);el('small',item.path+'   ·   '+Math.ceil(item.size/1024)+' KB',b)
 }
 if(!inbox.length)el('p','还没有新文件。把 JSON 复制到 tracks/，停留在这里也会自动刷新。',list,'wkMuted')
}
async function intake(raw){
 if(!doc||$('promptBox').open||car||panel.open)return;
 resetWorkshop('intake','接入一条新赛道');
 if(!panel.open)return;
 go.hidden=true;
 const wrap=el('div','',stage,'wkGrid');
 const left=el('div','',wrap),right=el('div','',wrap);
 const drop=button(left,'',()=>$('pickFile').click(),'wkDrop');
 el('span','⇩',drop);el('strong','选择 JSON 或拖到这里',drop);el('small','points · segments · GeoJSON · 工程包',drop);
 el('div','粘贴 AI 生成的赛道 JSON',left,'wkSmall');
 const box=el('textarea','',left,'wkPaste');box.id='jsonPaste';box.placeholder='{"name":"海岸线","points":[[0,0],[0,120]]}';
 button(left,'检查粘贴内容',()=>openWorkshopFile(box.value,'赛道.json').catch(e=>msg(e.message,true)),'wkWide');
 const title=el('div','',right,'wkBar');el('strong','tracks/ 收件箱',title);button(title,'刷新',inboxRefresh);
 el('div','仅列出新增 JSON 和 inbox/ 来稿。原版赛道受保护。',right,'wkMuted');
 el('div','',right,'').id='inboxList';
 const pick=async src=>{
  try{
   if(!src||src.size>3145728)throw Error('请选择 3 MB 内的文件');
   await openWorkshopFile(await src.text(),src.name)
  }catch(e){msg(e.message,true)}
 };
 $('pickFile').onchange=async e=>{const f=e.target.files[0];e.target.value='';await pick(f)};
 $('pickFile').value='';
 drop.ondragover=e=>{e.preventDefault();drop.classList.add('on')};
 drop.ondragleave=()=>drop.classList.remove('on');
 drop.ondrop=e=>{e.preventDefault();drop.classList.remove('on');pick(e.dataTransfer.files[0])};
 fillItems();inboxRefresh();
 if(raw)await pick(raw)
}
$('workClose').onclick=()=>panel.close();
$('receive').onclick=()=>intake();
window.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault()});
window.addEventListener('drop',e=>{
 if(!e.dataTransfer.files.length)return;
 e.preventDefault();
 if(!panel.open)intake(e.dataTransfer.files[0])
});
setInterval(()=>{if(!document.hidden)inboxRefresh()},6000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)inboxRefresh()});

function showBuildResult(output,op){
 setTimeout(()=>{
  if(document.querySelector('dialog[open]'))return;
  resetWorkshop('done',op==='rollback'?'发布版本已恢复':'完整版 HTML 已更新');
  const section=el('section','',stage,'wkDone');
  el('div','✓　已校验发布文件',section,'wkSmall');
  el('h3',output.name,section);
  el('div','根目录　/　'+(output.bytes/1048576).toFixed(2)+' MiB　/　'+info.current.version,section,'wkMuted');
  el('p','GitHub 静态发布只需上传这个 HTML。保留原来的文件名，局域网玩家停车后按 N 即可应用新版本。',section);
  go.textContent='完成';go.onclick=()=>panel.close()
 },65)
}

const exampleTrack={
 schema:"city-track-v1",name:"雾岭 · 清晨环线",type:"circuit",closed:true,width:12,flow:"both",style:"rainforest",
 points:[[0,0,0],[80,-32,2],[167,-8,5],[203,82,8],[156,168,7],[69,177,5],[5,119,2],[-17,56,1]],
 objects:[
  {kind:"sign",name:"高原展望台",at:.09,side:"left",size:6},
  {kind:"lamp",name:"路灯 1",at:.22,side:"right",size:7},
  {kind:"station",name:"山腰加油站",at:.35,side:"left",size:15},
  {kind:"tree",name:"雨林树冠",at:.52,side:"right",size:9},
  {kind:"garage",name:"望云车库",at:.72,side:"right",size:16},
  {kind:"house",name:"山顶旅店",at:.86,side:"left",size:19}
 ],
 description:"演示数据，原创路线。",sources:[]
};
function downloadStory(filename,contents,type){
 const a=document.createElement('a'),url=URL.createObjectURL(new Blob([contents],{type}));a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)
}
function generateBrief(){
 if(!doc||!info||car||panel.open||$('promptBox').open)return;
 resetWorkshop('prompt','赛道提示词生成器');
 if(!panel.open)return;
 const split=el('div','',stage,'wkGrid');
 const left=el('div','',split),right=el('div','',split,'wkView');
 const title=fieldSet(left,'赛道名称','云顶高原 · 清水岩夜行');
 const where=fieldSet(left,'地点或路段','马来西亚 · 梧桐再也至云顶高原');
 const pair=row(left);
 const form=fieldSet(pair,'路线','line',[['line','开放山路'],['loop','闭合环线']]);
 const theme=fieldSet(pair,'街景','rainforest',[['rainforest','热带山林'],['city','城市'],['neon','霓虹商业街'],['coast','海岸公路']]);
 const pair2=row(left);
 const km=fieldSet(pair2,'目标公里数','8');
 km.type='number';km.min='.15';km.max='32';km.step='.1';
 const width=fieldSet(pair2,'路宽（米）','12');width.type='number';width.min=6;width.max=28;
 const highlights=fieldSet(left,'沿途重点，按行驶顺序','雨林切坡、清水岩九层塔、缆车、山顶酒店与连廊');
 const extra=fieldSet(left,'现场或素材链接（可选）','');extra.placeholder='地图链接、坐标或自己拍摄的视频';
 const refs=row(left);
 const osm=el('a','打开 OpenStreetMap ↗',refs);const google=el('a','查看 Google 街景 ↗',refs);
 for(const a of [osm,google]){a.target='_blank';a.rel='noopener noreferrer'}
 el('div','生成要求',left,'wkSmall');
 const choices=el('div','',left,'wkChips');
 const opts=[
  ['实景核对','核对真实 OpenStreetMap 和 Google 街景（Street View），写明可验证路段、调查时间、来源 URL 和估算段。街景仅作视觉观察；不要复制街景照片、描摹谷歌路网或打包受限素材。使用 OSM 数据注明 © OpenStreetMap contributors、ODbL 和提取范围。'],
  ['完整街景','制作完整的连续街道场景。按路段描述地形、建筑层次、沿街店面、植被、路灯、道路标识、服务区和远处天际线。地标安排到可见侧，出入口留视线，不让物件挡路。'],
  ['PBR 路面','PBR texture: roughen the road. 为沥青安排粗糙度、颗粒法线、接缝、车辙和雨后积水，保留车道线对比。'],
  ['清漆车漆','Clear coat: make the paint shine. 区分清漆层、底漆和金属反光，避免白车过曝。'],
  ['发光招牌','Emissive bloom: light up the signs. 给标志和店招设计有层次的自发光与光晕，文字在车速下清晰。'],
  ['路面倒影','Planar reflection: mirror the traffic. 建议分区平面反射、湿地粗糙度遮罩、反射更新预算和低负载方案。'],
  ['雨雾光束','Volumetric light: cut through the rain. 设计穿透雨幕的车灯、山雾层次和隧道外的能见度。'],
  ['电影调色','Color grading: balance amber and blue. 平衡暖琥珀色街灯与冷蓝环境，避免抬黑和过饱和。']
 ];
 const checks=opts.map(([label])=>{
  const tag=el('label','',choices);const cb=el('input','',tag);cb.type='checkbox';cb.checked=true;
  el('span',label,tag);return cb
 });
 const bar=el('div','',right,'wkBar');el('b','交给另一台电脑上的 AI',bar);
 const count=el('small','',bar);
 const output=el('textarea','',right,'wkBrief');output.id='promptText';output.readOnly=true;output.spellcheck=false;
 const save=button(right,'保存为 TXT',()=>downloadStory('track-prompt.txt',output.value,'text/plain;charset=utf-8'));
 const demo=button(right,'下载示例 JSON',()=>downloadStory('mist-loop.json',JSON.stringify(exampleTrack,null,2),'application/json'));
 function update(){
  const query=encodeURIComponent(where.value||title.value);
  osm.href='https://www.openstreetmap.org/search?query='+query;
  google.href='https://www.google.com/maps/search/?api=1&query='+query;
  const closed=form.value==='loop',length=Number(km.value),w=Number(width.value),nm=title.value.trim();
  const ok=nm&&nm.length<=48&&where.value.trim()&&length>=.15&&length<=32&&w>=6&&w<=28&&Number.isInteger(w);
  go.disabled=save.disabled=!ok;
  const lines=[
   '为 Three.js 自由城创建可实际驾驶的赛道「'+nm+'」。地点：'+where.value+'。所有地名是参考资料，按公开道路走向或实测数据规划。',
   '路线目标：约 '+length+' 公里，'+(closed?'闭合环线':'开放路线，允许原路折返')+'，路宽 '+w+' m。沿途重点：'+(highlights.value||'自选有辨识度的地标')+'。',
   '我提供的参考线索：'+(extra.value||'无')+'。起点附近需留一段可停车的直道。',
   '先按每 250 至 500 米梳理道路坡度、弯道半径、左右两侧所见，以及进出街区的方向。核实桥梁、隧道、支路、高架与低处公路是否真的相接，在 description 概括复核结果。保留本地道路用途、行驶侧和合理的里程。禁止直接提交原始经纬度给 points。',
   ...opts.filter((v,i)=>checks[i].checked).map(v=>'• '+v[1]),
   '只交付一个可下载的 UTF-8 JSON 文件，或回复一段完整 JSON。不要输出 HTML、脚本、Markdown、注释和省略符。不要输出整张世界包。没有浏览或街景权限时说明哪些地方是推测，sources 留空，禁止编造看过的画面或网址。',
   '格式固定为 city-track-v1，新赛道将接入现有路口。不要提供跨区传送或赛道菜单。不要编辑原有计时地图。格式模板（以下仅演示字段，示例点列和物件须全部换成目标赛道的真实设计）',
   JSON.stringify({...exampleTrack,name:nm,type:closed?'circuit':'street',closed,width:w,style:theme.value,description:'具体路况、材质与灯光方案，以及无法核实之处，不超过 640 字',sources:[]},null,2),
   '坐标 points 每项是 [X, Z, 相对高度] 的米制数字。起点 [0,0,0]，X 向东，Z 向南，第三项向上。先把经纬度投影为局部米制坐标。保留实测曲率、海拔和上下坡；直线适度简化，弯道加密，建议 30 至 950 点，避免连续点距小于 2 m、折返尖刺或坡度超过 15%。',
   closed?'路线首尾平滑闭合，不重复最后一点；入口会沿环线外缘自动选择。':'起终点分开，留出回车空间，避免折返车道相互重叠。',
   '每个 objects 物件写 kind、name、at、side、size。kind 只选 sign、lamp、tree、house、station、garage、rail。name 不超过 48 字，不用尖括号。at 是从起点沿道路实际里程占比 0 至 1，side 是 left 或 right，size 为 1 至 65 米。服务点避免扎堆，建议 12 至 90 个重点物件。复杂地标用现有类别、地名牌和 description 描述。',
   '开放街区只用 flow="both"。style 只用 '+theme.value+'。同高路面避免自交，立交按 5.2 m 以上净空处理。总长要与目标相符。先校验 JSON 语法、坐标顺序、方向与长度再返回。',
   '程序化场景通过 objects 实现。材质与镜头计划放进 description 作为美术参考，不能把着色器、外部贴图、Google 照片或 base64 塞进地图。'
  ];
  output.value=lines.join('\n\n');count.textContent=output.value.length+' 字符';
  msg(ok?'提示词可离线生成。地图和街景链接由你打开核实。AI 返回后，用「接入赛道」预览。':'请输入名称、地点、0.15 至 32 公里长度和 6 至 28 米的整数路宽。',!ok)
 }
 title.maxLength=48;left.oninput=update;left.onchange=update;
 go.textContent='复制完整提示词';
 go.onclick=async()=>{
  try{await navigator.clipboard.writeText(output.value);msg('提示词已复制 · 可直接粘贴给其它 AI。')}
  catch{output.focus();output.select();msg('已选中全文，按 Ctrl+C 复制，或另存为 TXT。')}
 };
 update()
}
$('brief').onclick=generateBrief;

function exportStreet(edge){
 const route=graph.paths.get(edge.id);
 if(!route)return toast('请修复这段道路后再导出');
 const region=cityRegionById(edge.area);
 const closed=!!edge.from.node&&edge.to.node===edge.from.node;
 const sample=route.control.slice(0,closed?-1:undefined);
 if(closed&&sample.length<4||sample.length<2)return toast('请先补齐道路控制点');
 const start=sample[0],objects=[];
 for(const item of graph.places){
  if(item.area!==edge.area)continue;
  const n=api.nearest(route.points,item.pos[0],item.pos[2]);
  if(n.d>64||Math.abs(n.p[1]-item.pos[1])>8)continue;
  if([...graph.paths.values()].some(b=>b!==route&&api.nearest(b.points,item.pos[0],item.pos[2]).d+1<n.d))continue;
  const right=(item.pos[0]-n.p[0])*Math.cos(n.yaw)-(item.pos[2]-n.p[2])*Math.sin(n.yaw)>0;
  objects.push({name:item.name,kind:item.kind,at:+(n.p[3]/route.length).toFixed(5),side:right?'right':'left',size:item.size})
 }
 const obj={schema:exampleTrack.schema,name:edge.name,closed,type:closed?'circuit':'street',
  width:edge.width,flow:edge.flow,style:region?.style||'city',sources:region?.credits||[],description:region?.description||'',
  points:sample.map(p=>[p[0]-start[0],p[2]-start[2],p[1]-start[1]].map(x=>+x.toFixed(3))),objects};
 try{
  const json=JSON.stringify(obj,null,2);
  transfer.parse(obj);downloadStory(edge.id+'.json',json,'application/json');
  toast('已导出单条道路与附近物件 · 完整街区请使用工程地图包')
 }catch(err){toast(err.message)}
}
function cityRegionById(id){return graph.regions.get(id)}
