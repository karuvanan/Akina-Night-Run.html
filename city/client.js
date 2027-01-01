// The release number is pinned before the game asks for any track.
const cityPreview=location.pathname==='/play/'||location.pathname==='/play';
const cityBase=/*CITY_BASE*/{};
const citySeed=/*CITY_SEED*/null;
const cityAPI=globalThis.CityRoads;
const packId=/^r[0-9a-f]{16}$/;
let cityRev='',cityProject=null,cityGraph=null,cityFailure='',cityLast=null,cityBusy=false;
function cityPrepare(doc){
 const compiled=cityAPI.compile(doc,cityBase);
 if(compiled.errors.length)throw Error(compiled.errors[0].ref+' · '+compiled.errors[0].msg);
 return compiled
}
function cityChecksum(bytes){
 let n=2166136261;for(const b of bytes)n=Math.imul(n^b,16777619);return (n>>>0).toString(16)
}
async function cityRead(url){
 const r=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(13500)});
 if(!r.ok)throw Error('读取失败 '+url);
 return r
}
async function cityFetch(id){
 if(!packId.test(id))throw Error('地图编号有误');
 const url='/v/'+id+'/',manifest=await (await cityRead(url+'manifest.json')).json();
 const keys=['catalog.json','network.json',...bundledTracks.catalog.tracks.map(row=>row.file),'world.json'];
 if(manifest.engine!=='free-city-1'||manifest.version!==id||manifest.files.length!==keys.length)throw Error('地图需要其他游戏版本');
 const result=Object.create(null);
 await Promise.all(keys.map(async(key,i)=>{
  const meta=manifest.files[i];if(meta.name!==key)throw Error('地图清单不完整');
  const raw=new Uint8Array(await (await cityRead(url+key)).arrayBuffer());
  if(raw.length!==meta.size||cityChecksum(raw)!==meta.check)throw Error('地图文件损坏 '+key);
  const parsed=JSON.parse(new TextDecoder().decode(raw));
  if(key!=='world.json'&&JSON.stringify(parsed)!==JSON.stringify(key==='catalog.json'?bundledTracks.catalog:key==='network.json'?bundledTracks.network:bundledTracks.tracks[key.slice(0,-5)]))throw Error('赛道底图有变更，请用配套完整版：'+key);
  result[key]=parsed
 }));
 const doc=result['world.json'],model=cityPrepare(doc);
 return {doc,model,result}
}
async function cityStartup(){
 let doc=citySeed;
 try{
  let last=null;
  try{last=JSON.parse(localStorage.getItem('night-city-ok'))}catch{}
  const localDraft=params.get('workshop');
  if(localDraft&&/^[0-9a-f]{20}$/.test(localDraft)&&['127.0.0.1','localhost'].includes(location.hostname)){
   const d=JSON.parse(localStorage.getItem('preview-'+localDraft)||'null');
   cityGraph=cityPrepare(d);cityProject=d;cityRev='草稿预览';return null
  }
  if(cityPreview){
   const req=params.get('mapv');
   const id=req|| (await (await cityRead('/api/current')).json()).version;
   const v=await cityFetch(id);
   cityRev=id;cityProject=v.doc;cityGraph=v.model;return v.result
  }
  if(params.has('cityfile')){
   doc=JSON.parse(localStorage.getItem('city-import')||'null');cityPrepare(doc)
  }
 }catch(e){
  cityFailure='加载失败 · '+e.message+'，已恢复内置地图';
  try{
   const backup=JSON.parse(localStorage.getItem('night-city-ok'));
   if(backup&&cityPreview){cityGraph=cityPrepare(backup.doc);cityFailure='发布版不可用，已恢复上次通过校验的本机缓存';cityProject=backup.doc;cityRev=backup.id;return null}
  }catch{}
  doc=citySeed
 }
 cityGraph=cityPrepare(doc);cityProject=doc;return null
}
const cityFiles=await cityStartup();
function cityPanel(){
 const area=document.createElement('section');
 area.id='city-console';
 area.innerHTML='<div class="cityRow"><strong id="revision"></strong><button type="button" id="testSpawn">从地图出生点出发</button><button type="button" id="inspectCity">查看全图</button></div><div id="cityStatus"></div><div id="cityActions" class="cityRow"></div><canvas id="cityOverview" hidden width="820" height="355" style="width:100%"></canvas>';
 $('worldCards').before(area);
 const ops=$('cityActions'),status=$('cityStatus');
 const choose=document.createElement('select');
 choose.id='cityJump';choose.setAttribute('aria-label','选择联络街试车点');
 choose.style.cssText='max-width:205px;padding:6px 10px;border-radius:5px;border:1px solid #395269;background:#152835;color:white;font:13px system-ui';
 choose.add(new Option('默认出生点',''));
 for(const road of cityGraph.paths.values())choose.add(new Option(road.name+'　'+Math.round(road.length)+' m',road.id));
 $('testSpawn').before(choose);
 choose.onchange=()=>{$('testSpawn').disabled=!choose.value&&!cityProject.spawn};
 const button=(title,cb)=>{const b=document.createElement('button');b.textContent=title;b.type='button';b.onclick=cb;ops.appendChild(b);return b};
 const sheet=document.createElement('style');
 sheet.textContent='#city-console{background:#0a1827;border:1px solid #355165;color:#e5effa;font:13px system-ui;padding:12px;margin:10px 0;border-radius:7px}.cityRow{display:flex;align-items:center;gap:8px;flex-wrap:wrap}#city-console button{padding:7px 10px;border:1px solid #48657c;border-radius:4px;background:#172f41;color:white;cursor:pointer;font-size:12px}#city-console button:hover{background:#205670}#cityStatus{margin:6px 0;color:#ffcc77}#revision{margin-right:auto}#city-console [hidden]{display:none}#testSpawn,#cityApply{background:#10745d!important}';
 document.head.appendChild(sheet);
 $('revision').textContent=cityProject.name+'  /  '+(cityRev||'本机')+'  ·  '+cityGraph.paths.size+' 条城市路';
 $('testSpawn').disabled=!cityProject.spawn;
 $('testSpawn').onclick=()=>{
  if(busy()){status.textContent='结束竞赛或追走、停车后即可试车';return}
  const r=cityGraph.paths.get(choose.value);
  launchCityDrive(r?{road:r.id,at:.5,reverse:r.flow==='reverse'}:cityProject.spawn)
 };
 $('inspectCity').onclick=()=>{const canvas=$('cityOverview');canvas.hidden=!canvas.hidden;drawCityMap(canvas.getContext('2d'),canvas.width,canvas.height,true)};
 const busy=()=>street.race||stationParked||beforeNet==='run'||beforeNet==='countdown'||duel||doubleRun||['run','countdown','photo','finish'].includes(gameState)||gameState==='paused'&&beforePause==='run'||freeDriving()&&Math.abs(velocity)>.8;
 function apply(id,imported){
  if(busy()){status.textContent='请先结束竞赛或追走，在自由驾驶中停车后再应用。';return}
  const url=new URL(location.href);
  url.searchParams.delete('track');url.searchParams.delete('drive');url.searchParams.delete('spawn');
  if(imported)url.searchParams.set('cityfile','1');
  url.searchParams.delete('workshop');
  if(id)url.searchParams.set('mapv',id);
  location.assign(url.href)
 }
 if(params.has('workshop')){
  if(!cityFailure)status.textContent='编辑器本机草稿 · 未对外发布';return
 }
 if(cityPreview){
  try{
   if(!cityFailure&&cityRev)localStorage.setItem('night-city-ok',JSON.stringify({id:cityRev,doc:cityProject}))
  }catch{}
  async function check(manual){
   if(cityBusy)return;
   try{
    const m=await (await cityRead('/api/current')).json();
    if(m.engine!=='free-city-1')throw Error('游戏版本不匹配');
    if(m.version!==cityRev){
     if(m.version!==cityLast)announce('自由城 · 新地图','停车后按 N 更新地图',3,'#81e8ce');
     status.textContent='已发布 '+m.name+' · '+m.version+'　停车后可加载';
     cityLast=m.version;refresh.hidden=false
    }else{cityLast=null;refresh.hidden=true;if(manual||!cityFailure)status.textContent='已连接 · 使用当前发布版'}
   }catch(e){status.textContent='编辑电脑离线或版本不可用 · 当前地图可继续驾驶'}
  }
  button('检查更新',()=>check(true));
  const refresh=button('应用更新并重新加载',async()=>{
   if(busy())return apply();
   cityBusy=true;refresh.disabled=true;
   const id=cityLast;
   try{await cityFetch(id);apply(id)}catch(err){status.textContent='校验失败，继续使用原地图 · '+err.message}
   finally{cityBusy=false;refresh.disabled=false}
  });refresh.id='cityApply';refresh.hidden=true;
  setInterval(()=>check(false),6000);travelModal.addEventListener('toggle',()=>{if(travelModal.open)check(false)});
  setTimeout(()=>check(false),1200)
 }else{
  const pick=document.createElement('input');pick.type='file';pick.accept='.json';pick.hidden=true;ops.append(pick);
  button('导入地图包 JSON',()=>pick.click());
  pick.onchange=async()=>{
   try{
    if(busy())return apply();
    const f=pick.files[0];if(!f)return;
    if(f.size>3*1024*1024)throw Error('超过 3 MB');
    const doc=JSON.parse(await f.text());cityPrepare(doc);
    localStorage.setItem('city-import',JSON.stringify(doc));apply(null,true)
   }catch(e){status.textContent='无法加载 · '+e.message}
  };
  if(params.has('cityfile'))button('恢复内置地图',()=>{if(busy())return apply();const u=new URL(location.href);u.searchParams.delete('cityfile');location.assign(u.href)})
 }
 status.textContent=cityFailure||(cityPreview?'正在检查版本…':'自由驾驶 · 现有赛道与新增道路可以直接互通');
}
