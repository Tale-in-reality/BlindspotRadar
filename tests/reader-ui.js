import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
fs.mkdirSync('work',{recursive:true});
const cwd=fs.mkdtempSync(path.resolve('work/reader-'));
fs.mkdirSync(path.join(cwd,'public'));
for(const name of fs.readdirSync('public'))fs.copyFileSync('public/'+name,path.join(cwd,'public',name));
const socket=createServer().listen(0,'127.0.0.1'); await once(socket,'listening');
const port=String(socket.address().port), base='http://127.0.0.1:'+port;
await new Promise(resolve=>socket.close(resolve));
let server,browser;
async function start(){
 server=spawn(process.execPath,[path.resolve('src/server.js')],{cwd,windowsHide:true,env:{SystemRoot:process.env.SystemRoot,PATH:process.env.PATH,PORT:port,STUDY_TEST:"1",STUDY_DATA:cwd},stdio:['ignore','pipe','inherit']});
 await once(server.stdout,'data');
}
async function stop(){if(server?.exitCode===null){const done=once(server,'exit');server.kill();await done;}}
try {
 await start();browser=await chromium.launch({channel:'msedge'});
 const context=await browser.newContext();
 const p=await context.newPage();p.setDefaultTimeout(5000);
 await p.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
 const errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
 const file=(name,text)=>({name,mimeType:'text/plain',buffer:Buffer.from(text)});
 const click=a=>p.locator(`[data-act="${a}"]`).first().click();
 const see=s=>p.getByText(s,{exact:false}).first().waitFor();
 await p.goto(base);await p.waitForSelector('#upload');
 async function create(name) {
   await p.fill('#upload [name=name]',name);
   await p.setInputFiles('#files',Array.from({length:12},(_,i)=>file('第'+(i+1)+'章讲义.txt','第'+(i+1)+'章 电路原理：欧姆定律 U=IR，根据电阻与端电压求电流。')));
   await p.click('#upload button');await p.click('#confirm button:not([type=button])');
   await click('reader');await p.waitForSelector('#readerIndex');
   assert.equal(await p.locator('#readerIndex option').count(),12);
   return new URL(p.url()).searchParams.get('course');
 }
 const index=()=>p.inputValue('#readerIndex');
 const a=await create('阅读甲');
 await p.selectOption('#readerIndex','6');assert.equal(await index(),'6');
 await p.reload();await p.waitForSelector('#nav nav');
 if (!await p.locator('#readerIndex').count()) await click('reader');
 assert.equal(await index(),'6','刷新后应保留第 7 节');
 await context.setOffline(true);await stop();
 await p.selectOption('#readerIndex','10');assert.equal(await index(),'10');
 await context.setOffline(false);await start();await p.reload();assert.equal(await index(),'10');
 await click('new');const b=await create('阅读乙');assert.equal(await index(),'0');
 await p.selectOption('#readerIndex','2');await p.selectOption('#switch',a);
 await see('继续阅读第 11 节');await p.getByText('继续阅读第 11 节').click();assert.equal(await index(),'10');
 await p.goto(base+'/?course='+b);await click('reader');assert.equal(await index(),'2');
 await p.goto(base+'/?course='+a);await click('reader');assert.equal(await index(),'10');
 await click('scope');await p.locator('[name=ids]:checked').nth(10).uncheck();await p.click('#confirm button:not([type=button])');
 await click('reader');assert.equal(await index(),'0');await see('上次阅读的小节已变化');
 await p.selectOption('#readerIndex','4');await p.reload();assert.equal(await index(),'4');
 const answer = p.locator('#answer [name=answers]').first();
 const practice = p.locator('#readerExercises [data-act=readerPractice]').first();
 await practice.click();await answer.fill('3');
 const prompt = await p.locator('#main article h3').first().innerText();
 await click('review');await see('回到原题');await click('reader');
 await see('继续原题');assert.equal(await index(),'4');assert.equal(await practice.count(),0);
 await stop();await start();await p.reload();await see('继续原题');
 await p.getByRole('button',{name:'继续原题',exact:true}).click();
 assert.equal(await answer.inputValue(),'3');
 assert.equal(await p.locator('#main article h3').first().innerText(),prompt);
 await p.selectOption('#answer [name=confidence]','4');await p.click('#answer button:not([type=button])');
 await see('参考答案：');await click('reader');assert.equal(await index(),'4');
 await practice.click();await answer.waitFor();
 assert.notEqual(await p.locator('#main article h3').first().innerText(),prompt);
 assert.equal(await answer.inputValue(),'');
 await answer.fill('1');await p.click('#answer button:not([type=button])');await see('参考答案：');
 await click('new');await p.fill('#upload [name=name]','原文课');
 await p.setInputFiles('#files',file('第1章鸟类.txt','第1章 鸟类分类。候鸟是随季节迁徙的鸟类。留鸟是终年生活在同一地区的鸟类。旅鸟是在迁徙途中短暂停留的鸟类。'));
 await p.click('#upload button');await p.click('#confirm button:not([type=button])');await click('reader');
 await see('本节仅提供原文回忆');assert.equal(await practice.count(),0);
 await p.locator('#readerExercises [data-act=startTask]').first().click();await click('practice');
 await see('原文回忆 · 不计独立解题验证');await answer.fill('候鸟');
 await p.click('#answer button:not([type=button])');await see('本次只核对原文记忆');
 console.log('教材开题、讲义回看、重启续答、换题、原文回忆通过');
 const tasks=[
   ['词法分析识别单词，区分标识符和整数。','输入：x==y',['3','2','2']],
   ['词法分析、语法分析与语义分析各检查什么错误？','输入：a+1',['是','是','通过']],
   ['字母表上的符号串连接与空串。','u=b，v=ab，求 u 的 0 次幂接 v 的 2 次幂',['ε','abab','4']],
   ['算符优先分析，按优先关系判断移进和归约。','栈：#N*N，向前看：+',['*','>','归约']],
 ];
 await click('new');await p.fill('#upload [name=name]','编译基础合成课');
 await p.setInputFiles('#files',tasks.map(([text],i)=>file(`第${i+1}章讲义.txt`,`第${i+1}章 ${text}`)));
 await p.click('#upload button');await p.click('#confirm button:not([type=button])');
 for(const [i,[,instance,answers]] of tasks.entries()){
   await click('reader');await p.selectOption('#readerIndex',String(i));
   await practice.click();await answer.waitFor();
   assert((await p.locator('#main article h3').first().innerText()).includes(instance));
   const fields=p.locator('#answer [name=answers]');
   assert.equal(await fields.count(),3);
   for(const [j,value] of answers.entries()) await fields.nth(j).fill(value);
   await p.selectOption('#answer [name=confidence]','4');
   await p.click('#answer button:not([type=button])');await see('本题答对');
 }
 console.log('合成课：四类新题教材开题、三栏作答与判分通过');
 assert.deepEqual(errors,[]);console.log('12 节同内容双课：刷新、离线选节、重启、跨课、撤范围与重新定位通过');
}finally{await browser?.close();await stop();}
