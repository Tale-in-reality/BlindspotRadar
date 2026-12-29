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
   ['词法分析的正规表达式与单词匹配。','输入 baa',['是','是','3']],
   ['中间代码优化。','t=x*y; y=y+2; u=x*y',['9','15','否']],
   ['编译器前端与后端。','3 种源语言到 2 种目标平台',['6','5','3']],
   ['句型的短语与句柄。','句子 bbcca',['bbc','Aca','AB']],
   ['字母表与符号串的集合。','字母表为 {a,b,c}',['9','3','6']],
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
 console.log('合成课：九类编译题教材开题、三栏作答与判分通过');
 const motion=t=>`小车从静止开始，以2 m/s²的加速度匀加速运动${t} s，随后匀速行驶6 s。`;
 const circuit='R1=6Ω，R2=3Ω，R3=4Ω，R1与R2并联后再与R3串联，电源电压为12V。';
 const braking='汽车初速度为36 km/h，先以加速度2 m/s^2匀加速直线运动5秒，然后匀速运动10秒，最后以4m/s²的加速度匀减速至停止。求总路程。';
 const seriesFirst='电源电压 U=12000 mV，R₁=4Ω，R₂=2Ω，R₃=0.006kΩ。R₂与R₁串联后，再与R₃并联。求总电流。';
 await click('new');await p.fill('#upload [name=name]','分段运动与电路');
 await p.setInputFiles('#files',[motion(8),motion(4),circuit,braking,seriesFirst].map((text,i)=>file(`第${i+1}章讲义.txt`,`第${i+1}章 ${text}`)));
 await p.click('#upload button');await p.click('#confirm button:not([type=button])');
 const worked=p.locator('#readerExercises [data-act=startTask]').first();
 await click('reader');await worked.click();
 const shown=await p.locator('#worked h3').innerText();
 assert.match(shown,/匀加速 8 s/);
 await stop();await start();await p.reload();await p.waitForSelector('#nav nav');
 async function submitCalculation(values) {
   const fields=p.locator('#answer [name=answers]');
   assert.equal(await fields.count(),values.length);
   for(const [i,v] of values.entries()) await fields.nth(i).fill(v);
   await p.selectOption('#answer [name=confidence]','4');
   await p.click('#answer button:not([type=button])');await see('本题答对');
 }
 await click('reader');await p.selectOption('#readerIndex','1');await worked.click();await click('practice');await answer.waitFor();
 const fresh=await p.locator('#main article h3').first().innerText();
 assert.notEqual(fresh,shown);assert.match(fresh,/以 4 m\/s² 的加速度匀加速 4 s/);
 await submitCalculation(['57.6 km/h','3200 cm','96米','0.128 km']);
 await click('reader');await p.selectOption('#readerIndex','2');await practice.click();await answer.waitFor();
 assert.match(await p.locator('#main article h3').first().innerText(),/R1=12 Ω/);
 await submitCalculation(['12/5 Ω','6400 mΩ','1875 mA','3/8 A']);
 console.log('带章节编号的混联与分段运动：跨节示范重启去重、四栏等值单位和分数通过');
 await click('reader');await p.selectOption('#readerIndex','0');await worked.click();
 async function walk(values,expected) {
   await click('guided:start');await p.waitForSelector('#guidedForm');
   const question=await p.locator('#guidedPanel h3').first().innerText();
   assert.match(question,expected);
   await p.click('#coach summary');await click('coach:diagram');
   await p.locator('#coachReplies section').first().waitFor();
   const diagram=await p.locator('#coachReplies').innerText();
   if(question.includes('串联后再与')) assert.match(diagram,/再乘目标电阻/);
   else if(question.includes('电压')) assert.match(diagram,/目标电阻两端的电压/);
   else if(values.length===6) assert.match(diagram,/刹车时间[\s\S]*刹车段路程[\s\S]*总路程/);
   else {assert.match(diagram,/总路程/);assert.doesNotMatch(diagram,/刹车/);}
   for(const [i,v] of values.entries()) {
     await p.fill('#guidedForm input',v);
     await p.click('#guidedForm button:not([type=button])');
     await see(i+1===values.length?`已走完 ${values.length} 步`:`第 ${i+2}/${values.length} 步`);
   }
   await p.locator('#guidedPanel [data-act=practice]').click();await answer.waitFor();
   assert.notEqual(await p.locator('#main article h3').first().innerText(),question);
 }
 await walk(['144 km/h','160米','240 m','0.4 km'],/以 5 m\/s²/);
 await submitCalculation(['32','256','192','448']);
 await click('reader');await p.selectOption('#readerIndex','2');await worked.click();
 await walk(['2Ω','14Ω','6/7 A','12/7 V'],/R3=12 Ω/);
 await submitCalculation(['3','7','12/7','6/7']);
 await click('next');await answer.waitFor();
 assert.match(await p.locator('#main article h3').first().innerText(),/R3=8 Ω/);
 const fields=p.locator('#answer [name=answers]');
 for(const [i,v] of ['2Ω','10Ω','1.2 A','2.4 A'].entries()) await fields.nth(i).fill(v);
 await p.selectOption('#answer [name=confidence]','4');await p.click('#answer button:not([type=button])');
 await see('怎样求电压');await click('probe');await see('规则判断正确');
 await click('remedy');await see('补习错步 · R1 两端电压');await click('practice');
 assert.equal(await fields.nth(3).inputValue(),'2.4 A');
 await fields.nth(3).fill('2400 mV');await p.selectOption('#answer [name=confidence]','4');
 await p.click('#answer button:not([type=button])');await see('本题答对');
 await click('next');await answer.waitFor();await submitCalculation(['2','6','4','8 V']);
 console.log('运动和混联带做、本地步骤图、错量纲诊断、保留草稿订正与换题通过');
 await click('reader');await p.selectOption('#readerIndex','3');await worked.click();
 await walk(['72 km/h','75 m','600 m','5000 ms','50 m','725 m'],/匀速运动 30 s/);
 await submitCalculation(['30','200','300','7.5','112.5','612.5']);
 await click('reader');await p.selectOption('#readerIndex','4');await worked.click();
 await walk(['6Ω','4.5Ω','8/3 A','4000 mV'],/R3=18 Ω/);
 await submitCalculation(['8Ω','24/7 Ω','3.5 A','1500 mA']);
 console.log('六栏刹停和先串后并：分步指导、量纲换算及独立换题判分通过');

 assert.deepEqual(errors,[]);console.log('12 节同内容双课：刷新、离线选节、重启、跨课、撤范围与重新定位通过');
}finally{await browser?.close();await stop();}
