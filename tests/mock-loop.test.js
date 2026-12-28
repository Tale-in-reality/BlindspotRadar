import test from 'node:test';
import assert from 'node:assert/strict';
import { runLab, labView } from '../src/lab.js';
import { analyze } from '../src/topics.js';
import { replan } from '../src/planner.js';
import { mockHistory } from '../src/exam-report.js';
const now = new Date(2026,5,1,9).getTime();
const exam = {op:'exam',minutes:10,count:1};
function fixture(){
  const text='计算 FIRST 与 FOLLOW 集。若符号可空，继续检查后面的符号。';
  return {files:[{id:'f',name:'讲义',results:[{text,loc:1}]}], groups:[{}],pages:[{id:0,file:'f',text,loc:1,on:true}],lessons:{},history:[],exam:{exam:now+3*86400000,budget:900,goal:60,daily:300,start:480,end:1320,mockMinutes:10}};
}
async function fail(c){
  await runLab(c,exam,now);
  const q=c.lab.items[0];
  await runLab(c,{op:'submit',answers:[q.answers.map((a,i)=>i?a:'不会')]},now+60000);
  assert.equal(c.lab.points.lost,1);
  return q;
}
test('模考失分重排，错步通过后仍须完整未见题，再考不复用旧题',async()=>{
  let c=fixture();const q=await fail(c);
  const plan=()=>{replan(c,analyze(c,now+600000),[],now+600000);return c.plan.tasks.filter(t=>!t.rest)};
  assert.match(plan()[0].reason,/模考失分/);
  assert(plan()[0].reason.includes(q.fields[0]));
  await runLab(c,{op:'leave'});c=JSON.parse(JSON.stringify(c));
  await runLab(c,{op:'repair',page:0},now+120000);
  assert(c.lab.items[0].partial);assert.notEqual(c.lab.items[0].key,q.key);
  assert(!labView(c).lab.items[0].answers);
  await runLab(c,{op:'submit',answers:[c.lab.items[0].answers]},now+180000);
  assert.match(plan()[0].reason,/完整新题/);
  await runLab(c,{op:'solve',index:0},now+240000);
  assert(!c.lab.items[0].partial);
  await runLab(c,{op:'submit',answers:[c.lab.items[0].answers]},now+300000);
  assert(!plan().some(t=>t.repair));assert.equal(c.history.length,0);
  assert.equal(c.exam.budget,897);
  await runLab(c,{op:'leave'});
  const old=[...c.seen];await runLab(c,exam,now+360000);
  assert(!old.includes(c.lab.items[0].key));
  await runLab(c,{op:'submit',answers:[c.lab.items[0].answers]},now+420000);
  assert.deepEqual(mockHistory(c).map(x=>x.points.lost),[0,1]);
});
test('漏洞卷仅从未解决的错项取未见题，不抵全卷场次，来源变化后拒绝复用',async()=>{
  const c=fixture(),weak={...exam,weak:true};
  await assert.rejects(runLab(c,weak,now),/漏洞/);
  const q=await fail(c);await runLab(c,{op:'leave'});
  await runLab(c,weak,now+120000);assert.equal(c.lab.mode,'weak');assert.notEqual(q.key,c.lab.items[0].key);
  await runLab(c,{op:'submit',answers:c.lab.draft},now+180000);
  assert.equal(c.lab.gap,null);assert.equal(mockHistory(c)[0].mode,'weak');
  await runLab(c,{op:'leave'});replan(c,analyze(c),[],now+240000);
  assert.equal(c.plan.strategy.mock.completed,1);
  c.pages[0].text+='修订';assert.deepEqual(mockHistory(c),[]);
  await assert.rejects(runLab(c,weak,now+300000),/漏洞/);
});

async function reviewed() {
  const c=fixture();
  c.files.push({id:'paper',name:'试卷',role:'试卷',hold:true,results:[{loc:1,text:`一、计算题（40分）
1. 分析代号 ZX9071 的输入过程。`}]});
  await runLab(c,{...exam,paper:'paper'},now);
  await runLab(c,{op:'submit',answers:[['个人作答ABC']]},now+60000);
  return c;
}
const manual={op:'grade',index:0,value:25.2,cause:'条件遗漏',basis:'第一步扣分XYZ'};
function route(c){replan(c,analyze(c,now+600000),[],now+600000);return c.plan.tasks.filter(t=>t.repair)}
test('复核人确认补习步骤，改判撤销、重启、完整新题和原分对账',async()=>{
  let c=await reviewed();
  const choice=labView(c).lab.targets.find(x=>x.field==='FIRST(A)');assert(choice);
  await assert.rejects(runLab(c,{...manual,target:'任意原卷字段'}),/补习/);
  await runLab(c,manual);assert.equal(route(c).length,0);
  await runLab(c,{...manual,target:choice.id});const [task]=route(c);
  assert.equal(task.repair.lost,14.8);assert.doesNotMatch(JSON.stringify(c.plan),/ZX9071|个人作答ABC|第一步扣分XYZ/);
  await runLab(c,{...manual,value:40});assert.equal(route(c).length,0);
  await runLab(c,{op:'undoGrade',index:0});assert.equal(route(c).length,1);
  await runLab(c,{op:'leave'});c=JSON.parse(JSON.stringify(c));
  await runLab(c,{op:'repair',page:0},now+120000);assert.deepEqual(c.lab.items[0].fields,['FIRST(A)']);
  await runLab(c,{op:'submit',answers:[c.lab.items[0].answers]},now+180000);
  assert(route(c)[0].repair.full);await runLab(c,{op:'solve',index:0},now+240000);
  assert.equal(c.lab.items[0].fields.length,3);
  await runLab(c,{op:'submit',answers:[c.lab.items[0].answers]},now+300000);
  assert.equal(route(c).length,0);assert.equal(mockHistory(c)[0].points.lost,14.8);assert.equal(c.history.length,0);
});
test('人工补习来源修订后不可沿用旧映射，撤销评分消除待办',async()=>{
  const c=await reviewed(),target=labView(c).lab.targets[0].id;
  await runLab(c,{...manual,target});assert.equal(route(c).length,1);
  await runLab(c,{op:'undoGrade',index:0});assert.equal(route(c).length,0);
  await runLab(c,{...manual,target});c.pages[0].text+='修订';assert.equal(route(c).length,0);
  await assert.rejects(runLab(c,{...manual,target}),/补习/);
  await runLab(c,{op:'leave'});await assert.rejects(runLab(c,{op:'repair',page:0}),/变化/);
});
test('所有可验算题已曝光时不再排不可执行的补习，原失分不消除',async()=>{
  const c=fixture();await fail(c);await runLab(c,{op:'leave'});
  const {availableLesson,questionKey}=await import('../src/questions.js');
  c.seen=availableLesson(c,c.pages[0]).questions.map(questionKey);
  assert.equal(route(c).length,0);assert(c.plan.deferred.some(t=>t.repair&&/未见题/.test(t.why)));
  assert.equal(mockHistory(c)[0].points.lost,1);assert.equal(c.history.length,0);
});

test('撤源后重新预留模考，旧场实耗仍计入单课和共享预算，恢复来源后去重',async()=>{
  const c=fixture();await fail(c);await runLab(c,{op:'leave'});
  const at=now+120000;
  function refresh(){replan(c,analyze(c,at),[],at);return c.plan.strategy.mock;}
  assert.equal(refresh().completed,1);
  const old=c.pages[0].text;c.pages[0].text+='修订';
  assert.equal(refresh().completed,0);assert.equal(refresh().scheduled,1);
  assert.equal(c.exam.budget,899);assert.equal(c.completed.length,1);
  c.exam.exam=now+6*3600000;c.exam.daily=100;
  refresh();assert.equal(c.plan.strategy.capacity,99);
  replan(c,analyze(c,at),[],at,{daily:80,done:c.completed});assert.equal(c.plan.strategy.capacity,79);
  c.pages[0].text=old;assert.equal(refresh().completed,1);assert.equal(refresh().scheduled,0);
});
test('预留卷复练只扣时间，不抵另一场模考',async()=>{
  const c=await reviewed();await runLab(c,{op:'leave'});
  await runLab(c,{...exam,paper:'paper'},now+120000);assert(c.lab.review);
  await runLab(c,{op:'submit',answers:c.lab.draft},now+180000);await runLab(c,{op:'leave'});
  c.exam.goal=85;route(c);assert.equal(c.plan.strategy.mock.completed,1);
  assert.equal(c.plan.strategy.mock.scheduled,1);assert.equal(c.exam.budget,898);
});

test('第十一场后仍可复核首场、排补习并保留有效场次及实耗',async()=>{
  let c=await reviewed();
  const first=c.lab.id;
  await runLab(c,{...manual,target:labView(c).lab.targets[0].id});
  await runLab(c,{op:'leave'});
  for(let i=1;i<=10;i++){
    await runLab(c,{...exam,paper:'paper'},now+i*60000);
    await runLab(c,{op:'submit',answers:c.lab.draft},now+(i+1)*60000);
    await runLab(c,{op:'leave'});
  }
  c=JSON.parse(JSON.stringify(c));assert.equal(mockHistory(c).length,11);
  assert.equal(route(c)[0].repair.id,first);assert.equal(c.plan.strategy.mock.completed,1);
  await runLab(c,{op:'report',index:10});assert.equal(c.lab.id,first);assert.equal(c.exam.budget,889);
});
