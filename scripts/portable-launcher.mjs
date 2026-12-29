import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root=path.dirname(fileURLToPath(import.meta.url));
process.chdir(path.join(root,'app'));
const edition=JSON.parse(fs.readFileSync(path.join(root,'version.json'),'utf8')).edition;
const data=path.join(root,'用户数据');
fs.mkdirSync(data,{recursive:true});
const state=path.join(data,'运行状态.json');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
function open(url) {
  if(process.argv.includes('--no-open'))return;
  const p=spawn('rundll32.exe',['url.dll,FileProtocolHandler',url],{stdio:'ignore',windowsHide:true});
  p.on('error',()=>console.log('请复制地址到浏览器：'+url));p.unref();
}
async function ping(s) {
  try {
    const r=await fetch(`http://127.0.0.1:${s.port}/api/portable`,{signal:AbortSignal.timeout(1500)});
    const v=await r.json();
    return r.ok&&v.instance===s.instance;
  }catch{return false;}
}
let old;
try{old=JSON.parse(fs.readFileSync(state,'utf8'));}catch{}
if(old&&await ping(old)){
  console.log('盲点雷达已在运行。');open(`http://127.0.0.1:${old.port}`);process.exit(0);
}
const lock=path.join(data,'启动锁');
let handle;
try {
  if(fs.existsSync(lock)) {
    const pid=Number(fs.readFileSync(lock,'utf8'));
    let alive=false;
    if(Number.isInteger(pid)&&pid>0)try{process.kill(pid,0);alive=true;}catch{}
    if(!alive)fs.unlinkSync(lock);
  }
} catch {}
try{handle=fs.openSync(lock,'wx');fs.writeFileSync(handle,String(process.pid));}
catch{
  let pid;try{pid=Number(fs.readFileSync(lock,'utf8'));process.kill(pid,0);}catch{
    try{fs.unlinkSync(lock);}catch{}
    console.log('上次程序未正常退出，请再次双击启动。');process.exit(1);
  }
  for(let i=0;i<20;i++){
    await delay(400);
    try{const s=JSON.parse(fs.readFileSync(state,'utf8'));if(await ping(s)){open(`http://127.0.0.1:${s.port}`);process.exit(0);}}catch{}
  }
  console.error('另一实例正在启动，请稍候；若持续失败，请关闭启动窗口后重试。');process.exit(1);
}
process.on('exit',()=>{try{fs.closeSync(handle);fs.unlinkSync(lock);}catch{}});
const reserve=net.createServer();
await new Promise((r,j)=>{reserve.once('error',j);reserve.listen(0,'127.0.0.1',r);});
const port=reserve.address().port;
await new Promise(r=>reserve.close(r));
const instance=(await import('node:crypto')).randomUUID();
// Do not inherit developer credentials, global node flags, or a system Python.
const env={};
for(const k of ['SystemRoot','WINDIR','TEMP','TMP','USERPROFILE','LOCALAPPDATA','APPDATA'])if(process.env[k])env[k]=process.env[k];
const system32=path.join(process.env.SystemRoot||'C:\\Windows','System32');
env.PATH=[system32,path.join(system32,'WindowsPowerShell','v1.0')].join(path.delimiter);
Object.assign(env,{RADAR_PORTABLE:edition,RADAR_INSTANCE:instance,STUDY_DATA:data,PORT:String(port),PYTHONNOUSERSITE:'1',PYTHONDONTWRITEBYTECODE:'1',PYTHONUTF8:'1'});
const child=spawn(process.execPath,['--disable-warning=ExperimentalWarning','src/server.js'],{cwd:process.cwd(),env,stdio:['ignore','pipe','pipe'],windowsHide:true});
const log=fs.createWriteStream(path.join(data,'启动日志.txt'),{flags:'a'});
log.write('\n'+new Date().toISOString()+' 启动 '+edition+'\n');
child.stdout.on('data',b=>{process.stdout.write(b);log.write(b);});
child.stderr.on('data',b=>{process.stderr.write(b);log.write(b);});
let exiting=false;
function stop(){if(exiting)return;exiting=true;child.kill();}
process.on('SIGINT',stop);process.on('SIGTERM',stop);
process.on('exit',()=>{if(child.exitCode===null)child.kill();});
child.on('error',e=>{console.error('启动失败：'+e.message);log.end();process.exitCode=1;});
child.on('exit',code=>{
  try{fs.unlinkSync(state);}catch{}
  log.end();process.exitCode=exiting?0:(code||0);
});
for(let i=0;i<100;i++){
  if(child.exitCode!==null)throw Error('启动失败，请查看用户数据中的启动日志。');
  if(await ping({port,instance})){
    fs.writeFileSync(state,JSON.stringify({port,instance}));
    const url=`http://127.0.0.1:${port}`;
    console.log(`\n${edition==='full'?'完整版 · 离线 OCR':'轻量版 · 文字资料'}\n${url}\n关闭本窗口可停止服务。学习记录保存在同目录“用户数据”。`);
    open(url);break;
  }
  if(i===99){stop();throw Error('服务启动超时，请查看启动日志。');}
  await delay(200);
}
