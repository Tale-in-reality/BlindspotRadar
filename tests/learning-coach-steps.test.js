import test from 'node:test';
import assert from 'node:assert/strict';
import {template, grade} from '../src/learn.js';
import {diagnose, pathway, reviseDiagnosis} from '../src/pathway.js';
import {guideStep, guidedView} from '../src/guided.js';
import {startQuestion, requestHelp, practiceView, revisitError, unseenKeys} from '../src/training.js';
import {questionKey} from '../src/questions.js';
import {coaching} from '../src/coaching.js';

test('所有带做单元都有最小前置和独立反例；隔离反例不撤销可用自检',()=>{
  for (const method of Object.keys(coaching)) {
    const {c,l} = fixture(method);
    const p = pathway(l,c.pages[0]);
    assert.ok(p.prerequisite && p.counterexample,method);
    const safe = pathway(l,c.pages[0],text=>text.includes(p.counterexample));
    assert.equal(safe.counterexample,undefined);
    assert.ok(safe.checks.length);
  }
  for (const method of ['cache','series']) {
    const {l,c} = fixture(method);
    for (const i of [0,1,2]) {
      const {d} = wrong(method,i,'错');
      assert.equal(d.focus,i);
      assert.ok(d.probe);
      l.remedy = d;
      assert.equal(pathway(l,c.pages[0]).checks[0].index,i);
    }
  }
});

const allow = () => false;
function fixture(method) {
  const l = {...template(method), index:0, stage:'lesson'};
  const c = {active:0, pages:[{id:0, on:true, text:'合成教学测试', file:'f', loc:'页1'}],
    groups:[{}], lessons:{0:l}, history:[], files:[]};
  return {l,c};
}
function wrong(method,i,value,confidence=4,blocked=allow) {
  const {c,l} = fixture(method), q = l.questions[0];
  const answers = q.answers.with(i,value);
  l.stage = 'result';
  l.result = {attemptId:'a',answers,errors:grade(q,answers),confidence};
  l.result.diagnosis = diagnose(l,null,blocked);
  c.history.push(structuredClone(l.result));
  return {c,l,d:l.result.diagnosis};
}

test('Cache 带做按依赖逆栏走；多错给独立反例，复盘只列求助与错步，不耗最后一道未见题',()=>{
  const {c,l} = fixture('cache');
  const step = (op,value)=>guideStep(c,{op,value},allow);
  const view = (blocked=allow)=>guidedView(c,l,blocked);
  step('start');
  const q = l.questions.at(-1);
  assert.equal(view().field,'块内偏移位');
  assert.ok(view().task);
  step('try','错');
  assert.match(view().feedback,/块内/);
  step('try','错');
  assert.match(view().feedback,/反例/);
  assert.doesNotMatch(view(s=>s.includes('抽屉')).feedback,/抽屉/);
  step('show');
  assert.equal(view().done[0].answer,'4');
  assert.ok(!JSON.stringify(view()).includes(q.steps[0]));
  step('try','9');
  assert.equal(view().field,'标记位');
  step('try','14');
  assert.deepEqual(view().review,['块内偏移位']);
  step('retry');
  assert.equal(view().round,2);
  assert.equal(c.history.length,0);
  assert.equal(unseenKeys(c,l).size,5);
  c.reserved=[questionKey(q)];
  assert.equal(view(),undefined);
  assert.throws(()=>step('show'));
});

test('五级提示保留原入口和他题题面，不把同答案向量或本题步骤送到练习页',()=>{
  for (const method of ['cache','grammarType','decisionCoverage','frontCheck']) {
    const {c,l} = fixture(method);
    l.index=Math.max(0,l.questions.findIndex(q=>q.answers.join()===l.example.answers.join()));
    const q=l.questions[l.index];
    startQuestion(c,l);
    for(let i=0;i<5;i++) requestHelp(l,{action:'hint'});
    const v=practiceView(c,l).lesson;
    if(method==='cache')assert.match(v.hints[0].text,/先统一成字节/);
    assert.equal(v.hints.length,5);
    assert.ok(v.hints[4].text.includes(l.example.prompt));
    assert.ok(!v.hints[4].text.includes(q.prompt));
    assert.ok(!v.hints[4].text.includes(q.fields.map((f,i)=>f+' = '+q.answers[i]).join('，')));
    assert.ok(!q.steps.some(step=>v.hints[4].text.includes(step)));
    assert.equal(v.solution,undefined);
  }
});

test('错步小测未过补反例，通过后回查条件；证据和反例分别遵守隔离',()=>{
  const {c,l,d}=wrong('first',2,'ε');
  assert.match(d.reason,/空串/);
  reviseDiagnosis(c,undefined,1);
  assert.match(l.result.diagnosis.advice,/反例/);
  const second=wrong('first',2,'ε',4,s=>s.includes('实际输入符号'));
  assert.equal(second.d.reason,undefined);
  reviseDiagnosis(second.c,undefined,0);
  assert.equal(second.l.result.diagnosis.cause,'漏看条件');
  assert.doesNotMatch(second.l.result.diagnosis.advice,/反例/);
});

test('各题型未完成栏位不返回答案或解析，首次错和再次错反馈分层，重复训练不写成绩',()=>{
  for(const method of Object.keys(coaching)) {
    const {c,l}=fixture(method);
    const step=(op,value)=>guideStep(c,{op,value},allow);
    const view=()=>guidedView(c,l,allow);
    step('start');
    const q=l.questions.find(x=>x.prompt===view().prompt);
    assert.ok(q,method);
    for(let i=0;i<q.fields.length;i++) {
      const g=view();
      assert.ok(g.task,method);
      if(method==='staticNat' && !i)assert.doesNotMatch(g.task,/出站换源|入站换目的/);
      step('try','错误');
      const once=view();
      step('try','错误');
      const twice=view();
      assert.notEqual(once.feedback,twice.feedback);
      for(const v of [g,once,twice]) {
        assert.equal(v.done.length,i);
        assert.doesNotMatch(JSON.stringify(v),/"answers"|"steps"|"correct"|"solution"/);
        assert.ok(!JSON.stringify(v).includes(q.steps[q.fields.indexOf(v.field)]),method);
      }
      step('show');
    }
    assert.equal(view().review.length,q.fields.length);
    assert.deepEqual(c.history,[]);
  }
});

test('同样高把握的不同错误按可观察信号分流，不把数值或输入抄进错因',()=>{
  for(const [method,i,value,cause,match] of [
    ['pageAddress',2,'1024','漏看条件',/偏移/],
    ['blockLeaders',1,'1','漏看条件',/跳转/],
    ['quadruples',1,'(-,d,c,t2)','用错方法',/左右/],
    ['series',1,'3A','书写或计算失误',/单位/],
    ['cache',2,'32','概念不清',/位置数/],
    ['spool',0,'15','用错方法',/服务/],
    ['ll',2,'×','概念不清',/空产生式/],
  ]) {
    const {d}=wrong(method,i,value);
    assert.equal(d.cause,cause,method);
    assert.match(d.reason,match);
    assert.ok(!d.reason.includes(value));
  }
});

test('同题同把握：闭包漏初态、越过字符边与集合格式给出不同证据；小测、手改和重做不覆盖原答',()=>{
  const {c,l,d} = wrong('nfa',0,'4');
  assert.match(d.reason,/初态/);
  assert.equal(d.cause,'漏看条件');
  assert.equal(wrong('nfa',0,'3,4,5').d.cause,'用错方法');
  assert.equal(wrong('nfa',0,'3 4').d.cause,'书写或计算失误');
  assert.deepEqual(Object.keys(d.probe).sort(),['choices','question']);
  reviseDiagnosis(c,undefined,0);
  assert.equal(l.result.diagnosis.cause,'概念不清');
  assert.notEqual(l.result.diagnosis.advice,d.advice);
  reviseDiagnosis(c,'书写或计算失误');
  revisitError(l);
  assert.match(l.remedy.advice,/核对/);
  assert.deepEqual(l.session.draft,['4','5']);
  assert.equal(c.history.length,1);
});
