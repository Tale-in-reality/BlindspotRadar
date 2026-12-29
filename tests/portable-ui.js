import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {chromium} from 'playwright-core';
import {PDFDocument,StandardFonts} from 'pdf-lib';
import {createCanvas} from '@napi-rs/canvas';
import {randomUUID} from 'node:crypto';

const root=process.cwd(),version='0.2.0-beta.1';
const unpack=path.resolve('work','便携验收 空格-'+randomUUID().slice(0,8));
fs.mkdirSync(unpack,{recursive:true});
const source=path.resolve('work/portable-release');
const py=path.resolve('.venv/Scripts/python.exe');
const files=path.join(unpack,'合成资料');fs.mkdirSync(files);
const phrase='Blindspot Radar portable OCR test 2026';
const canvas=createCanvas(1500,300),ctx=canvas.getContext('2d');
ctx.fillStyle='white';ctx.fillRect(0,0,1500,300);ctx.fillStyle='black';ctx.font='52px Arial';ctx.fillText(phrase,35,110);
const png=canvas.toBuffer('image/png');fs.writeFileSync(path.join(files,'识别.png'),png);
const scanned=await PDFDocument.create(),image=await scanned.embedPng(png);
scanned.addPage([750,150]).drawImage(image,{x:0,y:0,width:750,height:150});
fs.writeFileSync(path.join(files,'扫描.pdf'),await scanned.save());
const textPDF=await PDFDocument.create(),font=await textPDF.embedFont(StandardFonts.Helvetica);
textPDF.addPage().drawText('Portable text PDF sample. Ohm law U = I R.',{x:40,y:700,size:20,font});
fs.writeFileSync(path.join(files,'文字.pdf'),await textPDF.save());
const result={version,unpack,editions:[]};
let browser;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
try{
 browser=await chromium.launch({channel:'msedge'});
 for(const edition of ['lite','full']){
  const archive=path.join(source,`BlindspotRadar-${version}-windows-x64-${edition}.zip`);
  const ex=spawnSync(py,['-c',`import zipfile,sys,hashlib,json,pathlib\nz=zipfile.ZipFile(sys.argv[1]);z.extractall(sys.argv[2])\nbase=pathlib.Path(sys.argv[2])/z.namelist()[0].split('/')[0]\nfor r in json.loads((base/'文件校验清单.json').read_text('utf8')):\n p=base/r['path'];assert p.stat().st_size==r['size'] and hashlib.sha256(p.read_bytes()).hexdigest()==r['sha256'],r['path']\nassert not (base/'用户数据').exists()\nprint(base)`,archive,unpack],{encoding:'utf8',env:{...process.env,PYTHONUTF8:'1'},maxBuffer:3e6});
  assert.equal(ex.status,0,ex.stderr);const dir=ex.stdout.trim();
  const env={SystemRoot:process.env.SystemRoot,WINDIR:process.env.WINDIR,TEMP:process.env.TEMP,TMP:process.env.TMP,
   USERPROFILE:process.env.USERPROFILE,PATH:path.join(process.env.SystemRoot,'System32'),
   // These must not reach the app; neither must developer .env or key files.
   AI_KEY:'portable-canary-not-a-real-key',DEEPSEEK_API_KEY:'portable-canary-not-a-real-key'};
  let child,base,context,p;
  const state=path.join(dir,'用户数据','运行状态.json');
  async function launch(){
   child=spawn(path.join(dir,'启动盲点雷达.exe'),['--no-open'],{cwd:path.dirname(dir),env,stdio:['ignore','pipe','pipe'],windowsHide:true});
   let output='';child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>output+=b);
   child.on('error',e=>output+=e.message);
   for(let i=0;i<150;i++){
    if(child.exitCode!==null)throw Error(`启动失败 ${edition}: ${output}`);
    try{
     const s=JSON.parse(fs.readFileSync(state,'utf8'));base=`http://127.0.0.1:${s.port}`;
     const r=await fetch(base+'/api/portable',{signal:AbortSignal.timeout(1000)});
     if((await r.json()).instance===s.instance)return;
    }catch{}
    await delay(200);
   }throw Error('启动超时 '+output);
  }
  async function stop(){
   if(child?.exitCode===null){const done=once(child,'exit');child.kill();await done;}
   if(base)for(let i=0;i<30;i++){
    try{await fetch(base+'/api/list',{signal:AbortSignal.timeout(500)});}catch{return;}
    await delay(200);
   }
   throw Error('启动器关闭后本地服务仍在运行');
  }
  try{
   if(edition==='full'){
    const rp=spawnSync(path.join(dir,'app/.venv/Scripts/python.exe'),['-c',"import sys;from rapidocr_onnxruntime import RapidOCR;import cv2,numpy,PIL;assert sys.flags.isolated;print(sys.executable);print('OCR imports OK')"],{cwd:files,env,encoding:'utf8',timeout:60000});
    assert.equal(rp.status,0,rp.stderr);assert.match(rp.stdout,/OCR imports OK/);
    const region=spawnSync(path.join(dir,'app/.venv/Scripts/python.exe'),['-X','utf8',path.join(dir,'app/src/region.py')],{cwd:files,env,input:png.toString('base64'),encoding:'utf8',timeout:120000});
    assert.equal(region.status,0,region.stderr);assert.match(JSON.parse(region.stdout).text,/Radar portable OCR test/);
   }
   await launch();
   const list=await (await fetch(base+'/api/list')).json();assert.equal(list.ai,false);assert.deepEqual(list.courses,[]);
   const second=spawn(path.join(dir,'启动盲点雷达.exe'),['--no-open'],{cwd:dir,env,stdio:'pipe',windowsHide:true});
   const [exit]=await once(second,'exit');assert.equal(exit,0,'重复启动不应再次开服务');
   context=await browser.newContext();p=await context.newPage();p.setDefaultTimeout(15000);
   const errors=[];p.on('pageerror',e=>errors.push(e.message));
   await context.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
   const click=a=>p.locator(`[data-act="${a}"]`).first().click();
   const see=s=>p.getByText(s,{exact:false}).first().waitFor();
   await p.goto(base);await p.waitForSelector('#upload');
   await p.fill('#upload [name=name]',`便携测试-${edition}`);
   const movement='第1章 小车从静止开始，以2 m/s²的加速度匀加速运动8 s，随后匀速行驶6 s。';
   await p.setInputFiles('#files',[
    {name:'第1章讲义.txt',mimeType:'text/plain',buffer:Buffer.from(movement)},
    {name:'文字.pdf',mimeType:'application/pdf',buffer:fs.readFileSync(path.join(files,'文字.pdf'))},
    {name:'课件.pptx',mimeType:'application/vnd.openxmlformats-officedocument.presentationml.presentation',buffer:fs.readFileSync(path.join(root,'examples/课程课件.pptx'))},
    {name:'复习.docx',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',buffer:fs.readFileSync(path.join(root,'examples/复习资料.docx'))},
    ...(edition==='full'?[
     {name:'扫描.pdf',mimeType:'application/pdf',buffer:fs.readFileSync(path.join(files,'扫描.pdf'))},
     {name:'识别.png',mimeType:'image/png',buffer:png}]:[])
   ]);
   await p.click('#upload button');await p.waitForSelector('#confirm',{timeout:180000});
   assert.doesNotMatch(await p.locator('#main').innerText(),/读取失败|解析失败/);
   const id=new URL(p.url()).searchParams.get('course');
   assert.ok(id);
   const library=await (await fetch(`${base}/api/course?id=${id}&view=library`)).json();
   fs.writeFileSync(path.join(unpack,`${edition}-library.json`),JSON.stringify(library));
   const string=JSON.stringify(library);assert.match(string,/Portable text PDF sample/);
   if(edition==='full'){
    assert.match(string,/Radar portable OCR test/);
    const ocrFiles=library.files.filter(x=>/扫描|识别/.test(x.name));
    assert.equal(ocrFiles.length,2);
    for(const f of ocrFiles){
     assert.ok(!f.failed,JSON.stringify(f));
     const pages=library.pages.filter(p=>p.file===f.id);
     assert.equal(pages.length,1);assert.match(pages[0].text,/Radar portable OCR test/);
     assert.equal(pages[0].unverified,true,'OCR 必须保留待人工校对标记');
    }
   }
   await p.click('#confirm button:not([type=button])');await click('reader');
   await p.locator('#readerExercises [data-act=startTask]').first().click();
   await click('guided:start');await p.waitForSelector('#guidedForm');
   const guidedPrompt=await p.locator('#guidedPanel h3').first().innerText();
   assert.match(guidedPrompt,/以 5 m\/s² 的加速度匀加速 8 s/);
   for(const [i,value] of ['40','160','240','400'].entries()){
    await p.fill('#guidedForm input',value);await p.click('#guidedForm button:not([type=button])');
    await see(i===3?'已走完 4 步':`第 ${i+2}/4 步`);
   }
   await see('已走完 4 步');await p.locator('#guidedPanel [data-act=practice]').click();
   await p.waitForSelector('#answer');const prompt=await p.locator('#main article h3').first().innerText();
   await p.locator('#answer [name=answers]').first().fill('32');
   // Draft is normally persisted on edits. Let that request settle before abrupt close.
   await p.locator('#answer [name=answers]').nth(1).focus();await delay(800);
   await stop();await launch();
   await context.unroute('**/*');await context.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
   await p.goto(`${base}/?course=${id}`);
   if(!await p.locator('#answer').count()){
    const resume=p.getByRole('button',{name:/继续原题|返回原题/}).first();
    if(await resume.count())await resume.click();
   }
   await p.waitForSelector('#answer');assert.equal(await p.locator('#main article h3').first().innerText(),prompt);
   assert.equal(await p.locator('#answer [name=answers]').first().inputValue(),'32');
   for(const [i,v] of ['32','256','192','448'].entries())await p.locator('#answer [name=answers]').nth(i).fill(v);
   await p.selectOption('#answer [name=confidence]','4');await p.click('#answer button:not([type=button])');await see('本题答对');
   await click('next');await p.waitForSelector('#answer');assert.notEqual(await p.locator('#main article h3').first().innerText(),prompt);
   assert.deepEqual(errors,[]);
   await p.screenshot({path:path.join(unpack,edition+'-learning.png'),fullPage:true});
   result.editions.push({edition,passed:true,tests:['manifest hash verification','restricted PATH','exe launch','duplicate launch','no inherited API keys','text PDF/PPTX/DOCX import',...(edition==='full'?['isolated Python imports','image OCR','scanned PDF OCR']:[]),'guided example','draft restart persistence','independent grading','next unseen question','job process cleanup']});
   console.log(edition+' PASS');
  }catch(error){
   if(p&&!p.isClosed()){
    fs.writeFileSync(path.join(unpack,edition+'-failure.txt'),await p.locator('body').innerText());
    await p.screenshot({path:path.join(unpack,edition+'-failure.png'),fullPage:true});
   }
   throw error;
  }finally{await context?.close();await stop();}
 }
}finally{
 await browser?.close();fs.writeFileSync(path.join(unpack,'results.json'),JSON.stringify(result,null,2));console.log('Evidence: '+unpack);
}
