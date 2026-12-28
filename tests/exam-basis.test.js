import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../src/topics.js';
import { examView, changeBasis } from '../src/exam-basis.js';
import { configuration, replan } from '../src/planner.js';
import { historicalEvidence } from '../src/strategy.js';
import { simulationOptions, assembleSimulation } from '../src/simulation.js';

const now = new Date(2026, 4, 1, 8).getTime();
const calc = (total, points) => `满分${total}分
一、计算题
1.（${points}分）难度：基础。根据欧姆定律，电阻为17Ω，端电压为34V，求电流。
2.（${total-points}分）难度：中等。两只电阻串联，求总电阻、总电流和第二只电阻分压。`;
function fixture() {
  const files = [
    ['讲义甲','欧姆定律 U=IR，根据电压与电阻求电流。'],
    ['讲义乙','串联电阻的总电阻与电流、分压计算。'],
    ['讲义丙','电荷守恒不是重点。'],
    ['2024试卷',calc(100,10)],['2025试卷',calc(120,18)],
    ['2023试卷','一、计算题\n1.（99分）欧姆定律，求电流。'],
  ].map(([name,text],i)=>({name,id:`f${i}`,results:[{loc:1,text}]}));
  return {files,pages:files.map((f,id)=>({id,file:f.id,name:f.name,ch:1,on:true,partIndex:0,...f.results[0]})),
    history:[],lessons:{},groups:[{}],exam:configuration({exam:now+86400000*4,goal:75,start:480,end:1380,daily:300,budget:900},now)};
}

test('不同分制等权，残卷只列小计；今年满分不改变历史证据，撤出或预留后立即失效',()=>{
  const c=fixture(), topics=analyze(c), ohm=topics.find(t=>t.method==='ohm');
  const view=()=>examView(c,analyze(c),simulationOptions(c)).basis;
  const b=view();
  assert.equal(b.count,2);assert.equal(b.scale,100);assert.equal(b.target,75);
  assert.equal(b.rows[ohm.id].points,12.5);assert.equal(b.rows[ohm.id].hits,2);
  assert.deepEqual(b.rows[ohm.id].refs.map(r=>r.points),[10,18]);
  assert(!JSON.stringify(b).includes('17Ω'));
  c.exam.paperMax=120;assert.equal(view().target,90);assert.equal(view().rows[ohm.id].points,15);
  delete c.exam.paperMax;c.pages[3].on=false;
  assert.equal(view().scale,120);assert.equal(view().count,1);assert.equal(view().rows[ohm.id].points,18);
  c.files[4].hold=true;assert.equal(view().count,0);assert.equal(view().scale,null);
  assert(!JSON.stringify(view()).includes('2025试卷'));
});

test('老师说明优先，不考项留在对照但不占计划和遗漏，严格开卷也须重查',()=>{
  const c=fixture(), ts=analyze(c), series=ts.find(t=>t.method==='series'), extra=ts.find(t=>t.page===2);
  assert(!extra.reason.includes('原文强调'));
  assert.equal(examView(c,ts).basis.rows[extra.id].teacher,undefined);
  assert(simulationOptions(c).some(o=>!o.gaps.length));
  const entries=[{topic:series.id,note:'今年不考串联',status:'明确不考',source:1},
    {topic:extra.id,note:'今年新增',status:'明确重点',source:2},{note:'未匹配说明'}];
  changeBasis(c,ts,{action:'teacher',entries});
  assert.throws(()=>changeBasis(c,ts,{action:'teacher',entries:[entries[0],entries[0]]}),/重复/);
  assert.throws(()=>changeBasis(c,ts,{action:'teacher',entries:[{...entries[0],source:0}]}),/出处/);
  for (const budget of [90,900]) for (const focus of [false,true]) {
    Object.assign(c.exam,{budget,focus});replan(c,ts,[],now);
    const b=examView(c,ts).basis;
    assert.equal(b.rows[series.id].points,87.5);assert.equal(b.rows[series.id].status,'不纳入应考');
    assert.equal(b.pending.length,1);assert.equal(c.plan.tasks.find(t=>!t.rest).topic,extra.id);
    assert(![...c.plan.tasks,...c.plan.deferred].some(x=>x.topic===series.id));
    assert.equal(c.plan.strategy.coverage.papers[0].known,10);
    assert.equal(c.plan.strategy.coverage.papers[0].omitted,0);
  }
  assert.throws(()=>assembleSimulation(c,'f3'),/不考/);
  c.exam.budget=0;replan(c,ts,[],now);assert.match(examView(c,ts).basis.rows[extra.id].status,/未排入.*预算/);
  const restored=JSON.parse(JSON.stringify(c));
  assert.equal(examView(restored,analyze(restored)).basis.rows[extra.id].teacher.source,2);
  restored.pages[2].text+='修订';assert(examView(restored,analyze(restored)).basis.pending.some(x=>x.stale));
  changeBasis(c,ts,{action:'undoTeacher'});assert.equal(examView(c,ts).basis.rows[series.id].teacher,undefined);
  assert.equal(assembleSimulation(c,'f3').length,2);
});

test('同方法多个考点不盲配，手动归类优先；未知年份确认可撤销',()=>{
  const c=fixture();c.files[3].name='无年份试卷';const ts=analyze(c);
  const toggle=()=>changeBasis(c,ts,{action:'confirmPast',paper:'f3'});
  assert.equal(examView(c,ts).basis.count,1);toggle();assert.equal(examView(c,ts).basis.count,2);
  toggle();assert.equal(examView(c,ts).basis.count,1);
  assert.throws(()=>changeBasis(c,ts,{action:'confirmPast',paper:'f5'}),/整卷/);
  const topics=['甲','乙'].map(id=>({id,method:'ohm',refs:[]}));
  const papers=examView(c,ts).papers.filter(p=>p.eligible);
  const evidence=historicalEvidence(topics,papers);assert.equal(evidence.value.size,0);assert.equal(evidence.unresolved.size,1);
  topics[0].refs.push({id:4,manual:true});
  assert.equal(historicalEvidence(topics,papers).value.get('甲'),15);
});
