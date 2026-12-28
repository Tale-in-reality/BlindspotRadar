import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
fs.mkdirSync('work',{recursive:true});
const cwd=fs.mkdtempSync(path.resolve('work/goal-'));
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
 assert.equal(await p.locator('#upload [name=hold]').count(),1);
 await p.fill('#upload [name=name]','编译原理');
 await p.setInputFiles('#files',file('讲义.txt','第1章 求 FIRST 和 FOLLOW 集，先分析空串。\n第2章 LL(1) 预测分析表，根据 FIRST 和 FOLLOW 选择产生式。'));
 await p.click('#upload button');await p.waitForSelector('#confirm');await p.click('#lib');
 await p.check('#holdBatch');await p.selectOption('#role',{label:'试卷'});
 await p.setInputFiles('#files',file('预留试卷.txt','一、计算题（40分）\n1. 求代号 ZK7789 的首符号集。\n二、简答题（60分）\n2. 用例子说明预测分析表冲突。'));
 await p.click('#upload');await p.locator('#catalog button').nth(1).waitFor();await p.click('#home');
 await p.waitForSelector('#confirm');assert.doesNotMatch(await p.content(),/ZK7789/);
 await p.click('#confirm button:not([type=button])');
 await click('plan');await p.fill('#schedule [name=goal]','60');await p.fill('#schedule [name=budget]','900');
 await p.fill('#schedule [name=start]','00:00');await p.fill('#schedule [name=end]','23:59');
 await p.click('#schedule button:not([type=button])');await see('已安排');await p.waitForSelector('.timeline');
 await click('lab');
 await p.selectOption('#labPaper',{index:1});await click('lab:exam');await see('ZK7789');
 await p.fill('#ans-0-0','第一次作答');await see('服务器已保存草稿');await stop();await start();await p.reload();
 assert.equal(await p.inputValue('#ans-0-0'),'第一次作答');await click('lab:submit');await see('本次报告');
 await see('待复核 100');
 await p.fill('#grade-0','25');await p.fill('#basis-0','合成量表：缺少一步，扣15分');await p.selectOption('#cause-0','条件遗漏');
 const field=await p.locator('#target-0 option').filter({hasText:'FIRST(A)'}).first().getAttribute('value');
 assert(field); await p.selectOption('#target-0',field);await click('lab:grade');
 await see('待复核 60');await see('已失 15');await see('25–85');
 await click('lab:leave');await p.waitForSelector('#labPaper');await p.reload();await click('plan');await see('模考失分');
 assert.equal(await p.locator('.timeline [data-act="lab:repair"]').count(),1);
 assert.doesNotMatch(await p.content(),/ZK7789|第一次作答|合成量表/);
 await click('lab');
 assert.match(await p.locator('#labPaper option').nth(1).innerText(),/复练/);
 await click('lab:report');await see('待复核 60');assert.equal(await p.inputValue('#grade-0'),'25');
 assert.equal(await p.inputValue('#target-0'),field);
 await click('lab:undoGrade');await see('待复核 100');await click('lab:leave');await p.waitForSelector('#labPaper');
 await click('plan');await p.waitForSelector('.timeline');
 assert.equal(await p.locator('[data-act="lab:repair"]').count(),0);
 assert.doesNotMatch(await p.locator('.timeline').innerText(),/模考失分/);
 await click('history');await p.fill('#examResult [name=score]','67');await p.fill('#examResult [name=missed]','遗漏条件');await p.click('#examResult button');await see('67 / 100 分');
 await click('sprint');await p.waitForSelector('#sprint');await p.click('[data-sprint-minutes="30"]');assert.doesNotMatch(await p.content(),/ZK7789|第一次作答/);
 console.log('预留卷、重启、改判、重开、撤销、回填、冲刺通过');assert.deepEqual(errors,[]);
 const prompts=new Set();
 async function grammar(partial=false){
   await p.waitForSelector('#labDraft');
   const prompt=await p.locator('#labDraft pre').first().innerText();
   assert(!prompts.has(prompt));prompts.add(prompt);
   const [,rhs,symbol]=prompt.match(/S → (.+?)，A → (\w) \| ε/);
   const [a,b]=rhs.split(' ');
   const answers=[symbol+',ε',a==='A'?symbol+','+b:a,a==='A'?b:'#'];
   assert.equal(await p.locator('#labDraft textarea').count(),partial?1:3);
   for(const [i,value] of answers.slice(0,partial?1:3).entries())await p.fill('#ans-0-'+i,value);
 }
 async function exam(){await click('lab');await p.fill('#labCount','1');await click('lab:exam');await p.waitForSelector('#labDraft');}
 await exam();prompts.add(await p.locator('#labDraft pre').innerText());await click('lab:submit');await see('已失 3');await click('lab:leave');await p.waitForSelector('#labPaper');
 await stop();await start();await p.reload();await click('guide');await see('模考失分');await click('lab:repair');await grammar(true);
 await click('lab:submit');await see('错步专项通过');await click('lab:leave');await p.waitForSelector('#labPaper');await click('plan');await see('错步已通过');
 await click('lab:repair');await grammar();await click('lab:submit');await see('完整新题已通过');await click('lab:leave');await p.waitForSelector('#labPaper');
 await exam();await grammar();await click('lab:submit');await see('已得 3');await click('lab:leave');await p.waitForSelector('#labPaper');await see('已失 3');await see('已得 3');
 assert.equal(prompts.size,4);assert.deepEqual(errors,[]);console.log('三天计划、首场失分、重启、首页补习、计划完整新题、第二场未见规则题通过');
 // Scenario E: another course takes priority while a timed draft is open.
 const other=await p.context().newPage(); other.setDefaultTimeout(6000);
 other.on('pageerror',e=>errors.push(e.message));
 await other.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
 await other.goto(base);await other.click('[data-act=new]');
 await other.fill('#upload [name=name]','电路');
 await other.setInputFiles('#files',file('电路.txt',`第1章 欧姆定律 U=IR，电流与电阻。
第2章 串联电阻计算电流。`));
 await other.click('#upload button');await other.click('#confirm button:not([type=button])');
 await other.click('[data-act=plan]');
 const dateAfter=days=>{const d=new Date();d.setDate(d.getDate()+days);d.setHours(18,0,0,0);return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,16)};
 async function reschedule(days){
   for(const [k,v] of Object.entries({exam:dateAfter(days),start:'00:00',end:'23:59',sharedDaily:'90',mockMinutes:'0'}))await other.fill(`#schedule [name=${k}]`,v);
   const response=other.waitForResponse(r=>r.url()===base+'/api/action'&&r.request().postDataJSON().action==='plan');
   await other.click('#schedule button:not([type=button])');const r=await response;assert.equal(r.status(),200);await other.waitForSelector('.timeline');return r.json();
 }
 await reschedule(6); await p.reload();await exam();
 const id=new URL(p.url()).searchParams.get('course');
 const state=async()=> (await fetch(base+'/api/course?id='+id)).json();
 const before=await state();const earlier=await reschedule(1);
 assert.equal(earlier.sharedDaily,90);assert(earlier.plan.tasks.length>0);
 assert.doesNotMatch(JSON.stringify(earlier),/ZK7789|第一次作答/);
 const saved=p.waitForResponse(r=>r.url()===base+'/api/action'&&r.request().postDataJSON().op==='save');
 await p.fill('#ans-0-0','改期后继续作答');const save=await saved;
 assert.equal(save.status(),200,'跨课改期不能打断草稿');await see('服务器已保存草稿');
 const replay=await fetch(base+'/api/action',{method:'POST',body:JSON.stringify({course:id,version:before.version,action:'lab',op:'submit',answers:before.lab.draft})});
 assert.equal(replay.status,400);await stop();await start();await p.reload();
 assert.equal(await p.inputValue('#ans-0-0'),'改期后继续作答');assert.equal((await state()).lab.until,before.lab.until);
 await click('lab:submit');await see('本次报告');await click('lab:leave');await p.waitForSelector('#labPaper');
 const current=await state(),second=await (await fetch(base+'/api/course?id='+earlier.id)).json();
 assert(current.plan.tasks.length&&second.plan.tasks.length);
 const slots=[...current.plan.tasks,...second.plan.tasks].sort((x,y)=>x.start-y.start);
 for(let i=1;i<slots.length;i++)assert(slots[i].start>=slots[i-1].end);
 assert(second.plan.tasks[0].start<current.plan.tasks[0].start);
 assert.deepEqual(errors,[]);console.log('双标签跨课提前、重启恢复、拒绝过期交卷、优先级和时段互斥通过');
 // Independent historical source. Opening a simulation consumes questions, preview does not.
 await p.goto(base);await click('new');await p.fill('#upload [name=name]','电路仿真');
 const history=`满分100分
一、计算题（100分）
1.（35分）难度：基础。根据欧姆定律，电阻为17Ω，端电压为34V，求电流。
2.（65分）难度：中等。两只电阻串联，求总电阻、总电流和第二只电阻分压。`;
 await p.setInputFiles('#files',[
   file('电路讲义.txt',`第1章 欧姆定律 U=IR，根据电压与电阻求电流。
第2章 串联电阻的总电阻与电流、分压计算。`),
   file('密排试卷.txt',`一、解释下列术语（每条 2.5 分，共 5 分）
1、独特甲词  2、独特乙词
二、简答题（每小题 8 分，共 8 分）
1、请结合下图说明原因。`),
   file('链接试卷.txt','试卷下载链接 https://example.invalid/private'),
   file('历史试卷.txt',history),file('缺标注试卷.txt',history.replace('难度：基础。',''))]);
 await p.click('#upload button');await p.click('#confirm button:not([type=button])');await click('lab');
 await p.waitForSelector('#labPaper');
 const sim=p.locator('#labPaper option[value^="sim:"]').filter({hasText:'历史试卷'});
 const missing=p.locator('#labPaper option[value^="sim:"]').filter({hasText:'缺标注'});
 assert(await missing.isDisabled());await see('难度依据缺失');
 const courseId=new URL(p.url()).searchParams.get('course');
 const circuit=async()=> (await fetch(base+'/api/course?id='+courseId)).json();
 async function checkBlocked(option,reason){
   assert(await option.evaluate(o=>o.disabled && o.matches(':disabled')));
   const simulation=(await option.getAttribute('value')).slice(4);
   const before=await circuit();
   const r=await fetch(base+'/api/action',{method:'POST',body:JSON.stringify({course:courseId,version:before.version,action:'lab',op:'exam',minutes:10,count:1,simulation})});
   assert.equal(r.status,400);assert.match(await r.text(),reason);
   const after=await circuit();assert.equal(after.version,before.version);assert(!after.lab);
 }
 await checkBlocked(missing,/难度依据缺失/);
 const denseOption=p.locator('#labPaper option').filter({hasText:'密排试卷'});
 await checkBlocked(denseOption,/缺少明确总分/);
 await checkBlocked(p.locator('#labPaper option').filter({hasText:'链接试卷'}),/外部链接/);
 const summary=p.locator('details').filter({has:p.locator('summary').filter({hasText:'密排试卷.txt'})}).last();
 const preview=await summary.innerText();
 for (const value of ['已识别 3 题 · 小计 13 分','未标明总分','名词解释 · 2 题 × 2.5 分 = 5 分','图表','难度依据缺失']) assert(preview.includes(value),preview);
 assert.doesNotMatch(await p.locator('body').innerText(),/独特甲词|独特乙词|example.invalid/);
 await click('guide');await click('map');await p.click('.paper-list > summary');
 const paper=p.locator('.paper-list article').filter({hasText:'密排试卷.txt'});
 assert.match(await paper.innerText(),/已识别 13 分 · 0 题分值未知/);
 assert.equal(await paper.locator('.paper-question').count(),3);
 assert.equal(await paper.locator('.paper-question summary').filter({hasText:'名词解释 · 2.5 分'}).count(),2);
 assert.equal(await p.locator('.paper-list article').filter({hasText:'链接试卷.txt'}).count(),0);
 await p.click('#pastSources > summary');
 await p.locator('#pastSources .part').filter({hasText:'历史试卷.txt'}).getByRole('button',{name:'确认为往年卷'}).click();
 await see('1 套往年整卷');
 const seriesTopic=(await circuit()).topics.find(t=>t.method==='series');
 assert(seriesTopic);
 await p.click('#teacherPanel > summary');
 await p.fill('#teacherNotes','今年不考串联');await click('basis:split');
 await p.selectOption('.teacher-topic',seriesTopic.id);await p.selectOption('.teacher-status','明确不考');
 await p.selectOption('.teacher-source',{index:1});
 await p.setViewportSize({width:390,height:844});
 assert(await p.locator('.teacher-row').evaluate(el=>el.getBoundingClientRect().right<=innerWidth && el.scrollWidth<=el.clientWidth+1));
 await p.click('#teacherList button:not([type=button])');await see('不纳入应考');
 await p.setViewportSize({width:1280,height:800});
 await click('plan');await p.fill('#schedule [name=paperMax]','120');await p.fill('#schedule [name=budget]','90');
 await p.fill('#schedule [name=goal]','75');await p.click('#schedule button:not([type=button])');await see('目标折合 90 / 120');
 assert(!(await circuit()).plan.tasks.some(t=>t.topic===seriesTopic.id));
 await stop();await start();await p.reload();await click('lab');await p.waitForSelector('#labPaper');
 await checkBlocked(sim,/不考/);assert.equal(await p.inputValue('#labPaper'),'');
 await click('map');await see('不纳入应考');await p.click('#teacherPanel > summary');await click('basis:undo');
 await see('已确认 0 项');
 await click('lab');await p.waitForSelector('#labPaper');
 assert.equal(await p.inputValue('#labPaper'),await sim.getAttribute('value'));
 console.log('往年卷确认、教师排除、手机清单、重排、重启、撤销与默认选卷通过');
 console.log('密排试卷两页计分一致；缺总分、难度、图表和外链拦截通过');
 const promptsSeen=new Set();
 async function simulate(){
   assert(await sim.isEnabled(),await p.locator('details[open]').allTextContents());
   await p.selectOption('#labPaper',await sim.getAttribute('value'));await p.fill('#labCount','1');await click('lab:exam');
   await p.waitForSelector('#labDraft');const {lab}=await circuit();
   assert.equal(lab.mode,'simulation');assert.deepEqual(lab.items.map(x=>x.max),[35,65]);
   assert.doesNotMatch(JSON.stringify(lab),/answers|steps|skill|17Ω/);
   for(const q of lab.items){assert(!promptsSeen.has(q.prompt));promptsSeen.add(q.prompt);}
   return lab;
 }
 const firstSim=await simulate();const [,ohms,volts]=firstSim.items[0].prompt.match(/电阻 (\d+) Ω，端电压 (\d+) V/);
 await p.fill('#ans-0-0',String(volts/ohms));await p.fill('#ans-1-0','999');await see('服务器已保存草稿');
 await stop();await start();await p.reload();assert.equal(await p.inputValue('#ans-1-0'),'999');assert.equal((await circuit()).lab.until,firstSim.until);
 await click('lab:submit');await see('待复核 65');await see('已得 35');
 await p.locator('article').nth(1).locator('summary').click();await p.fill('#grade-1','15');await p.fill('#basis-1','合成分步复核依据');await p.selectOption('#cause-1','计算失误');
 await p.locator('[data-act="lab:grade"]').nth(1).click();await see('已失 50');
 await click('lab:leave');await see('仿真卷 1 场');await click('lab:report');await see('已失 50');
 await p.locator('article').nth(1).locator('summary').click();await click('lab:undoGrade');await see('待复核 65');
 await click('lab:leave');await p.waitForSelector('#labPaper');
 for(let n=1;n<6;n++) {await simulate();await click('lab:submit');await see('已失 100');await click('lab:leave');await p.waitForSelector('#labPaper');}
 assert(await sim.isDisabled());await see('缺少同难度');await see('仿真卷 6 场');
 await checkBlocked(sim,/缺少同难度/);
 await click('scope');const historyFile=(await circuit()).files.find(f=>f.name==='历史试卷.txt');
 const rows=(await circuit()).pages.filter(x=>x.file===historyFile.id);assert(rows.length);
 for(const row of rows)await p.uncheck(`[name=ids][value="${row.id}"]`);
 await p.click('#confirm button:not([type=button])');await click('lab');await see('历史卷未全部纳入确认范围');
 await checkBlocked(sim,/历史卷未全部纳入确认范围/);
 await see('6 场旧记录');assert.equal(await p.locator('[data-act="lab:report"]').count(),0);
 assert.deepEqual(errors,[]);console.log('仿真卷：拒绝缺标注卷、分值与复核、重启、12 道不同题面、耗尽、撤源通过');
 // A correct but uncertain first attempt must survive a restart as a weak target.
 await p.goto(base);await click('new');await p.fill('#upload [name=name]','电路练习');
 await p.setInputFiles('#files',file('电路基础.txt','第1章 欧姆定律 U=IR，根据电压与电阻求电流。'));
 await p.click('#upload button');await p.click('#confirm button:not([type=button])');await click('startTask');await click('practice');
 await p.waitForSelector('#answer');const original=await p.locator('article h3').first().innerText();
 const currentAnswer=prompt=>{const [,r,v]=prompt.match(/电阻 (\d+) Ω，端电压 (\d+) V/);return String(v/r)};
 await p.fill('#answer [name=answers]',currentAnswer(original));await p.selectOption('#answer [name=confidence]','2');
 await p.click('#answer button:not([type=button])');await see('答对但不太确定');
 await stop();await start();await p.reload();await click('lab');await p.selectOption('#labPaper','weak');
 await p.fill('#labCount','1');await click('lab:exam');await p.waitForSelector('#labDraft');
 const probe=await p.locator('#labDraft pre').innerText();assert.notEqual(probe,original);
 assert.doesNotMatch(await p.locator('body').innerText(),/入卷原因|低把握答对/);
 await p.fill('#ans-0-0',currentAnswer(probe));await click('lab:submit');await see('入卷原因：低把握答对');
 await see('不代表整卷水平');await see('已得 1');await click('lab:leave');await p.waitForSelector('#labPaper');
 await click('lab:report');await see('入卷原因：低把握答对');assert.deepEqual(errors,[]);
 console.log('低把握答对、重启、同目标换题、交卷后显示入卷原因、重开报告通过');
} finally {await browser?.close();await stop();}
