import test from 'node:test';
import assert from 'node:assert/strict';
import {labView, runLab} from '../src/lab.js';
import {mockHistory, pendingRepairs} from '../src/exam-report.js';
import {template} from '../src/learn.js';
import {questionKey} from '../src/questions.js';
import {simulationOptions} from '../src/simulation.js';

const text=`满分100分
一、计算题（100分）
1.（35分）难度：基础。根据欧姆定律，电阻为17Ω，端电压为34V，求电流。
2.（65分）难度：中等。两只电阻串联，求总电阻、总电流和第二只电阻分压。`;
function course(source=text){
  const files=[['a','欧姆定律 U=IR，根据电压与电阻求电流。'],['b','串联电阻的总电阻与电流、分压计算。'],['p',source]].map(([id,text])=>({id,name:id==='p'?'历史试卷.txt':'讲义'+id,results:[{text,loc:1}]}));
  return {files,pages:files.map((f,id)=>({id,file:f.id,on:true,...f.results[0]})),groups:[{}],lessons:{},history:[],exam:{goal:60,budget:90}};
}
const start={op:'exam',simulation:'p',count:1,minutes:10};
test('仿真保留题序、难度、分值，预览不曝光；部分作答不猜过程分，复核后按失分补习',async()=>{
  let c=course();const [opt]=simulationOptions(c);assert.deepEqual(opt.gaps,[]);assert.equal(opt.total,100);
  assert.doesNotMatch(JSON.stringify(opt),/prompt|answers|steps|17Ω/);assert(!c.seen);
  await runLab(c,start,0);const view=labView(c).lab;
  assert.deepEqual(view.items.map(x=>x.max),[35,65]);assert.match(view.items[0].fields[0],/电流/);
  assert.doesNotMatch(JSON.stringify(view),/answers|steps|skill|17Ω/);
  const answers=c.lab.items.map(q=>[...q.answers]);answers[1][1]='';
  await runLab(c,{op:'save',answers},100);c=structuredClone(c);
  await runLab(c,{op:'submit',answers},61000);
  assert.deepEqual(c.lab.points,{earned:35,max:100,pending:65,lost:0});assert.equal(pendingRepairs(c).length,0);
  await runLab(c,{op:'grade',index:1,value:15,basis:'外部复核：仅第一步给分',cause:'计算失误'});
  assert.equal(c.lab.points.lost,50);assert.equal(pendingRepairs(c)[0].lost,50);assert.equal(c.exam.budget,88);
  await runLab(c,{op:'undoGrade',index:1});assert.equal(c.lab.points.pending,65);assert.deepEqual(pendingRepairs(c),[]);
  await runLab(c,{op:'leave'});assert.equal(mockHistory(c)[0].mode,'simulation');
  const seen=new Set(c.seen);await runLab(c,start,90000);assert(c.lab.items.every(q=>!seen.has(q.key)));
  await runLab(c,{op:'submit',answers:c.lab.draft},91000);assert.equal(c.lab.points.lost,100);
  await runLab(c,{op:'leave'});c.pages[2].on=false;assert.deepEqual(mockHistory(c),[]);assert.deepEqual(pendingRepairs(c),[]);
});
test('结构、范围、题型、总分、逐题难度缺口均阻止开卷，拒绝混卷和不完整历史卷',async()=>{
  for(const [src,pattern] of [[text.replace('35分',''),/分值/],[text.replace('满分100','满分110'),/总分/],[text.replace('难度：基础',''),/难度/],[text.replace('中等','基础'),/难度/],[text.replace('2.','1.'),/题号/],[text.replace('计算题','证明题'),/题型/],[text.replace('中等','中等，难度：困难'),/难度/]]){
    const c=course(src);assert.match(simulationOptions(c)[0].gaps.join(' '),pattern);await assert.rejects(runLab(c,start));assert(!c.seen&&!c.lab);
  }
  for(const key of ['hold','holdoutSource','failed','overlap','duplicate']){
    const c=course();c.files[2][key]=true;assert.deepEqual(simulationOptions(c),[]);await assert.rejects(runLab(c,start));
  }
  for(const args of [{weak:true},{paper:'p'},{simulation:''}])await assert.rejects(runLab(course(),{...start,...args}));
  for(const change of [c=>c.files[2].results[0].ocr=true,c=>c.pages[2].on=false,c=>c.pages[0].on=false,c=>c.groups=[]]){
    const c=course();change(c);await assert.rejects(runLab(c,start));assert(!c.lab&&!c.seen);
  }
});
test('题库耗尽时不能借用原卷、已见、预留或错类型题，也不消耗剩余题',async()=>{
  const c=course(),keys=template('ohm').questions.map(questionKey);c.history=[{key:keys[0]}];c.exposures={[keys[1]]:true};c.reserved=keys.slice(2);
  assert.match(simulationOptions(c)[0].gaps.join(' '),/未见题/);await assert.rejects(runLab(c,start));assert(!c.lab&&!c.seen);
});

const deduction={op:'grade',index:1,value:45,basis:'过程复核，未写完整步骤',cause:'表达不完整'};
test('原题在历史卷、讲义或作业内，即使未登记曝光也不能当作仿真新题',async()=>{
  const [q,...rest]=template('ohm').questions;
  for (const name of ['历史试卷','讲义','作业']) {
    const c=course(name==='历史试卷'?text.replace('电阻为17Ω，端电压为34V，求电流。',q.prompt):text);
    if(name!=='历史试卷')c.files.push({id:'copy',name,results:[{text:q.prompt.slice(0,6)},{text:q.prompt.slice(6)}]});
    c.reserved=rest.map(questionKey);
    await assert.rejects(runLab(c,start),/未见题/);assert(!c.seen&&!c.lab);
    c.reserved=[];await runLab(c,start);assert.notEqual(c.lab.items[0].key,questionKey(q));
  }
});
test('缺大题、附带问题、任务数量或求解对象不一致时不继承历史分值',async()=>{
  for(const source of [text.replace('一、','三、'),text.replace('求电流。','求电流，再求电能。'),text.replace('求电流。','求电流及电能。'),text.replace('分压。','分压和电功率。'),text.replace('总电流','支路电流'),text.replace('2.','三、计算题\n2.').replace('计算题（100分）','计算题（35分）'),text.replace('基础','基础或困难')]){
    const c=course(source);await assert.rejects(runLab(c,start),/题号|步骤|难度/);assert(!c.seen&&!c.lab);
  }
});
test('无效或混用卷种标志不能静默出规则题',async()=>{
  for(const args of [{weak:'true'},{weak:1},{weak:null},{weak:{}},{paper:''},{paper:null},{paper:0},{simulation:'p',weak:false},{simulation:'p',paper:''},{weak:true,paper:''}]){
    const c=course();await assert.rejects(runLab(c,{op:'exam',minutes:1,count:1,...args}),/卷源|卷种/);assert(!c.seen&&!c.lab);
  }
});
test('仿真规则版本与题目、评分依据变化时保留原报告但不计当前证据',async()=>{
  const c=course();await runLab(c,start);await runLab(c,{op:'submit',answers:c.lab.draft});await runLab(c,{op:'leave'});
  for(const mutate of [l=>delete l.simulationVersion,l=>l.items[0].answers[0]='0',l=>l.items[0].max=90,l=>l.items[1].steps.reverse()]){
    const copy=structuredClone(c);mutate(copy.mockLog[0].report);assert.deepEqual(mockHistory(copy),[]);assert.deepEqual(pendingRepairs(copy),[]);await assert.rejects(runLab(copy,{op:'report',index:0}));assert(copy.mockLog[0].report);
  }
});
test('自动满分后人工扣分，未定位的错步改用完整题；指定原题步骤后可撤销',async()=>{
  const c=course();await runLab(c,start);await runLab(c,{op:'submit',answers:c.lab.items.map(q=>q.answers)});
  await runLab(c,deduction);assert.equal(pendingRepairs(c)[0].lost,20);assert(pendingRepairs(c)[0].whole);
  await assert.rejects(runLab(c,{...deduction,field:'外部步骤'}));
  const field=c.lab.items[1].fields[1];await runLab(c,{...deduction,field});assert.equal(pendingRepairs(c)[0].field,field);
  await runLab(c,{op:'undoGrade',index:1});assert(pendingRepairs(c)[0].whole);
  await runLab(c,{op:'solve',index:1});assert.equal(c.lab.items[0].fields.length,3);assert.doesNotMatch(c.lab.target,/已通过/);
});
test('自动失分补习后首次改判再撤销，验证进度与耗时不丢失',async()=>{
  let c=course();await runLab(c,start);await runLab(c,{op:'submit',answers:c.lab.draft});
  for (const index of [1,0]) {await runLab(c,{op:'solve',index});await runLab(c,{op:'submit',answers:[c.lab.items[0].answers]});}
  await runLab(c,{op:'leave'});await runLab(c,{op:'report',index:0});const repair=c.lab.results[1].repair;assert(repair.complete);assert.equal(repair.attempts,2);
  await runLab(c,{...deduction,value:65,cause:'无失分'});await runLab(c,{op:'undoGrade',index:1});await runLab(c,{op:'leave'});
  c=JSON.parse(JSON.stringify(c));await runLab(c,{op:'report',index:0});assert.deepEqual(c.lab.results[1].repair,repair);assert(!c.lab.results[1].grade);assert.equal(pendingRepairs(c).length,1);assert.equal(c.exam.budget,87);
});

const dense = `一、翻译并解释下列术语（每条 2.5 分，共 7.5 分）
1、示例甲  2、示例乙 3、示例丙
二、计算题（每小题 8 分，共 8 分）
1. 请结合下图推导。
三、简答题（每题 3 分，共 3 分）
1、解释原因。`;
test('密排术语与混合题头只展示已对账的小计，不替代总分、难度或验算依据', async()=>{
  const c=course(dense),[opt]=simulationOptions(c);
  assert.deepEqual(opt.structure.map(x=>x.max),[2.5,2.5,2.5,8,3]);
  assert.equal(opt.subtotal,18.5);assert.equal(opt.total,undefined);
  assert.deepEqual(opt.sections.map(x=>[x.type,x.count,x.each,x.mark]),[['名词解释',3,2.5,7.5],['计算题',1,8,8],['简答题',1,3,3]]);
  for(const re of [/总分/,/难度/,/图表/,/题型/])assert.match(opt.gaps.join(' '),re);
  assert.doesNotMatch(JSON.stringify(opt),/示例甲|示例乙|示例丙|解释原因/);
  await assert.rejects(runLab(c,start));assert(!c.seen&&!c.lab);
  c.pages[2].on=false;const [off]=simulationOptions(c);assert(!off.sections);assert(!off.subtotal);
});
test('均分题头核对单题、编号、小计和卷面分；冲突或空题不借均分补齐',async()=>{
  const src=text.replace('计算题（100分）','计算题（每题 50 分，共 100 分）').replace('（35分）','').replace('（65分）','');
  const c=course(src);await runLab(c,start);assert.deepEqual(c.lab.items.map(q=>q.max),[50,50]);
  for(const bad of [src.replace('2.','2.（40分）'),src.replace('2.','3.'),src.replace('每题 50','每题 25'),src.replace('共 100','共 99'),dense.replace('2、示例乙',''),dense.replace('示例甲',''),dense.replace('2、','1、')]){
    const copy=course(bad),[opt]=simulationOptions(copy);assert.equal(opt.subtotal,undefined);await assert.rejects(runLab(copy,start),/分值|题号|空题/);assert(!copy.seen);
  }
});
test('链接清单提示导入原卷，不泄露地址或误报为试题',async()=>{
  const c=course('试卷下载链接 https://example.invalid/private');const [opt]=simulationOptions(c);
  assert.match(opt.gaps.join(' '),/链接.*原卷/);assert.doesNotMatch(JSON.stringify(opt),/example|private/);
  await assert.rejects(runLab(c,start),/链接/);assert(!c.lab);
});
