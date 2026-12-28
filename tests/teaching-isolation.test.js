import test from 'node:test';
import assert from 'node:assert/strict';
import {rebuild} from '../src/intake.js';
import {isolation} from '../src/papers.js';
import {coaching} from '../src/coaching.js';
import {pathway,reviseDiagnosis} from '../src/pathway.js';
import {guideStep,guidedView} from '../src/guided.js';
import {materialFor,startQuestion,current,submit,requestHelp,practiceView,revisitError} from '../src/training.js';

function setup(...texts) {
  const files=[{id:'a',name:'讲义.txt',results:[{loc:'页1',text:'第3章 NFA 确定化为 DFA'}]},
    {id:'b',name:'期末试卷.txt',hold:true,results:texts.map((text,i)=>({loc:'页'+i,text:(i+1)+'. '+text}))}];
  const c={files,groups:[{}],scope:'',lessons:{},history:[]};
  rebuild(c); c.active=0;
  const blocked=isolation(files);
  assert(texts.every(t=>blocked(t)));
  const l=c.lessons[0]={...materialFor(c.pages[0],c),index:0,stage:'lesson'};
  assert.equal(l.method,'nfa');assert(l.questions.length>1);
  return {c,l,blocked};
}
function wrong(c,l){
  submit(c,l,{answers:current(l).answers.with(0,'错误'),confidence:4});
}
test('隔离自检解析但保留其他自检原有索引',()=>{
  const {c,l,blocked}=setup('闭包包含集合本身，即使没有 ε 边。');
  const path=pathway(l,c.pages[0],blocked);
  assert.deepEqual(path.checks.map(x=>x.index),[1]);
  assert(!blocked(JSON.stringify(path)));
});
test('带做与求助不返回预留规则，补习保留原答案和题目',()=>{
  const {c,l,blocked}=setup(coaching.nfa.steps[0]);
  guideStep(c,{op:'start'},blocked);guideStep(c,{op:'try',value:'错误'},blocked);
  const g=guidedView(c,l,blocked);assert(g.feedback && !blocked(g.feedback));
  startQuestion(c,l);const key=l.session.key;
  for(let i=0;i<5;i++)requestHelp(l,{action:'hint',draft:['草稿','']});
  const view=practiceView(c,l).lesson;
  assert(!blocked(JSON.stringify(view.hints)));assert(view.hints.length);
  wrong(c,l);assert(!blocked(JSON.stringify(c.history[0].hintsUsed)));
  revisitError(l,blocked);assert(!blocked(JSON.stringify(l.remedy)));
  assert.equal(l.session.key,key);assert.equal(l.session.draft[0],'错误');
});
test('预留命中诊断解析时不下发题面或接受旧小测，仍可修正错因',()=>{
  const {c,l}=setup('走零步也算可达，闭包不是只收集新状态。');
  startQuestion(c,l);wrong(c,l);
  assert.equal(l.result.diagnosis.probe,undefined);
  l.result.diagnosis.probe={question:'只存在 P 到 Q 的 ε 边。从 P 出发不读输入，哪些状态可达？'};
  assert.throws(()=>reviseDiagnosis(c,undefined,1));
  reviseDiagnosis(c,'漏看条件');assert.equal(c.history[0].diagnosis.corrected,'漏看条件');
  assert(!c.history[0].diagnosis.probe);
});

import { template } from '../src/learn.js';
import { availableLesson, questionKey } from '../src/questions.js';
import { readerPracticeKind, startReaderPractice, saveDraft } from '../src/training.js';
import { pool } from '../src/lab-pool.js';

test('应用题整组隔离后只开放可核对的原文回忆，重建保留草稿，不进入模考或独立验证',()=>{
  const text='第3章 NFA 确定化为 DFA。状态集合记录所有可能到达的位置。自动机根据当前输入字符改变状态。';
  const unit=template('nfa');
  const files=[{id:'a',name:'教材.txt',results:[{loc:'页1',text}]},
    {id:'b',name:'期末试卷.txt',hold:true,results:[unit.example,...unit.questions].map((q,i)=>({loc:'页'+i,text:q.prompt}))}];
  const c={files,groups:[{}],scope:'',lessons:{},history:[]};
  rebuild(c);
  const blocked=isolation(files), p=c.pages[0];
  assert(p?.on && !availableLesson(c,p));
  assert.equal(readerPracticeKind(c,p,blocked),'recall');
  assert.throws(()=>startReaderPractice(c,p,blocked),/暂无/);
  assert.equal(pool(c,p,blocked).length,0);
  c.active=p.id;
  const l=c.lessons[p.id]={...materialFor(p,c),index:0,stage:'lesson'};
  assert.equal(l.method,'recall');assert(!blocked(JSON.stringify(l)));
  assert(l.questions.every(q=>!c.reserved.includes(questionKey(q))));
  startQuestion(c,l);saveDraft(l,{draft:['草稿']});
  rebuild(c);
  const restored=c.lessons[c.active];
  assert.equal(readerPracticeKind(c,c.pages[c.active],isolation(c.files)),'resume');
  assert.deepEqual(restored.session.draft,['草稿']);
  submit(c,restored,{answers:current(restored).answers,confidence:4});
  assert.equal(c.history.at(-1).independent,false);
  assert.equal(c.history.at(-1).method,'recall');
  assert.equal(readerPracticeKind(c,c.pages[c.active],()=>true),undefined);
});
