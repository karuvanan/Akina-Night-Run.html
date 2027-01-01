// Refresh the standalone game after changes to the common world, loader or driving logic.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const read = name => fs.readFileSync(path.resolve(__dirname, name), 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
const game = path.resolve(__dirname, '../Akina-Night-Run.html');
function embedded(original){
 const m=original.match(/const citySeed=\/\*CITY_SEED\*\/(.+);/);
 if(!m)throw Error('完整版缺少内置工程，未修改文件');
 return JSON.parse(m[1])
}
function render(original,seed){
const atlas = read('basemap.json');
const {errors} = require('./core.js').compile(seed, JSON.parse(atlas));
if (errors.length) throw Error(errors[0].msg);

const client = read('client.js')
  .replace('/*CITY_BASE*/{}', () => '/*CITY_BASE*/' + atlas.replaceAll('<', '\\u003c'))
  .replace('/*CITY_SEED*/null', () => '/*CITY_SEED*/' + JSON.stringify(seed).replaceAll('<', '\\u003c'));
let html = original.replace(/\r\n/g, '\n');
for (const [key, body] of [['core', read('core.js')+'\n'+read('routes.js')], ['loader', client], ['drive', read('drive.js')+'\n'+read('streets.js')]]) {
  const begin = '/*city-' + key + '-v1*/';
  const end = '/*end-city-' + key + '*/';
  const i = html.indexOf(begin), j = html.indexOf(end);
  if (i < 0 || j < i || i !== html.lastIndexOf(begin) || j !== html.lastIndexOf(end) || /<\/script/i.test(body)) {
    throw Error('请检查内嵌标记或脚本内容 ' + key);
  }
  html = html.slice(0, i + begin.length) + '\n' + body + '\n' + html.slice(j);
}
if (original.includes('\r\n')) html = html.replaceAll('\n', '\r\n');
return html
}
// All temporary files sit next to their destination, including on Windows.
// Publication uses a pre-validated build and never overwrites the source maps.
function stage(target,doc){
 const previous=fs.readFileSync(target,'utf8');
 const html=render(previous,doc);
 const tmp=target+'.'+require('node:crypto').randomBytes(6).toString('hex')+'.city-tmp';

 if(JSON.stringify(embedded(html))!==JSON.stringify(doc))throw Error('内置工程校验不一致');
 const same=html===previous;
 if(!same){
  const fd=fs.openSync(tmp,'wx');
  try{fs.writeFileSync(fd,html);fs.fsyncSync(fd)}catch(err){fs.closeSync(fd);fs.unlinkSync(tmp);throw err}
  fs.closeSync(fd);
 }
 let committed=false;
 return {
  commit(){
   if(same)return;
   if(fs.readFileSync(target,'utf8')!==previous)throw Error('其他程序已保存游戏，请重新确认后发布');
   fs.renameSync(tmp,target);committed=true
  },
  cancel(){
   if(same)return;
   if(committed){
    fs.writeFileSync(tmp,previous,{flag:'wx'});fs.renameSync(tmp,target)
   }else if(fs.existsSync(tmp))fs.unlinkSync(tmp)
  },
  size:Buffer.byteLength(html)
 }
}
module.exports={embedded,render,stage,game};
if(require.main===module){
 const original=fs.readFileSync(game,'utf8');
 const seed=process.argv.includes('--factory')?JSON.parse(read('harbour.json')):embedded(original);
 const next=render(original,seed);
 if(next===original)console.log('完整版与模块、内置工程一致');
 else if(process.argv.includes('--check')){console.error('请运行 node city/bake.cjs');process.exitCode=1}
 else{const job=stage(game,seed);try{job.commit()}catch(e){job.cancel();throw e}console.log('已同步完整版 HTML')}
}
