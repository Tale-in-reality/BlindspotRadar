import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { coach } from '../src/coach.js';
import { guideStep, guidedView } from '../src/guided.js';
import { template } from '../src/learn.js';
import { configure, initProvider } from '../src/provider.js';
import { startQuestion, submit } from '../src/training.js';
import { reviseDiagnosis } from '../src/pathway.js';
import { questionKey } from '../src/questions.js';

function classroom(t) {
  const dir = mkdtempSync(join(tmpdir(), 'coach-'));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  initProvider(dir, join(dir, 'missing'));
  const {epoch} = configure({provider:'ollama', model:'demo', port:11485});
  const l = {...template('cache'), index:0, stage:'lesson'};
  const c = {active:0, pages:[{id:0, on:true, text:'直接映射将地址分为标记、索引和偏移。', file:'f', loc:'页1'}],
    groups:[{}], lessons:{0:l}, history:[], files:[{id:'f',name:'讲义.txt',results:[]}]};
  const calls = [];
  const reply = {answer:'先确定块大小。', check:'如何编号？', quote:'并不存在的教材原句'};
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    calls.push(JSON.parse(opts.body).messages[1].content);
    return Response.json({message:{content:JSON.stringify(reply)}});
  });
  const ask = b => coach(c, {epoch, op:'preview', query:'这一步怎么理解？', ...b});
  return {c,l,ask,calls,reply};
}

function submitted(t, correct = false) {
  const env = classroom(t), {c,l,ask,reply} = env;
  reply.quote = '';
  function finish(confidence) {
    startQuestion(c,l,l.stage === 'result');
    const q = l.questions[l.index];
    submit(c,l,{answers:correct ? [...q.answers] : q.fields.map(()=>'合成错答不可外发'),confidence});
    c.history.at(-1).edits = [{value:'私有编辑痕迹'}];
  }
  finish(correct ? 2 : 4);
  const teach = params => ask({intent:'teach',attempt:l.result.attemptId,query:undefined,...params});
  return {...env,finish,teach};
}

test('连续错栏用反例，采纳更正和错因小测，不发送作答或历史全文', async t => {
  const {c,l,teach,finish,calls} = submitted(t);
  const first = await teach();
  assert.match(JSON.parse(first.preview).问题,/有把握却出错/);
  reviseDiagnosis(c,undefined,1);
  reviseDiagnosis(c,'用错方法');
  finish(1);
  const repeated = JSON.parse((await teach()).preview);
  assert.equal(repeated.学习表现.上次同栏自评,'用错方法');
  assert.match(repeated.问题,/上次规则选对仍再错/);
  reviseDiagnosis(c,undefined,0);
  reviseDiagnosis(c,'漏看条件');
  const {preview} = await teach({previous:'不自动附带手写问题'});
  const data = JSON.parse(preview);
  assert.equal(data.首错栏,l.questions[l.index].fields[2]);
  assert.equal(data.学习表现.同栏出错次数,2);
  assert.equal(data.学习表现.学生自评错因,'漏看条件');
  assert.equal(data.学习表现.错因小测,'未通过');
  assert.match(data.问题,/反复出错/);
  assert.doesNotMatch(preview,/合成错答|编辑痕迹|手写问题|正确答案|attemptId/);
  await assert.rejects(teach({op:'send',confirmed:first.preview}),/重新确认/);
  c.reserved = [c.history[0].key];
  assert.equal(JSON.parse((await teach()).preview).学习表现.同栏出错次数,1);
  await assert.rejects(teach({op:'send',confirmed:preview}),/重新确认/);
  assert.equal(calls.length,0);
});

test('低把握答对、理解检查与两种追问均由本地生成，模型不能修改成绩',async t => {
  const {c,l,teach,calls,reply} = submitted(t,true);
  const before = structuredClone({history:c.history,result:l.result});
  const {preview} = await teach();
  assert.match(JSON.parse(preview).问题,/答对但把握不足/);
  const {result} = await teach({op:'send',confirmed:preview});
  assert.deepEqual(Object.keys(result.quiz),['id','question','choices']);
  for (const choice of [0,1]) {
    const response = {id:result.quiz.id,choice};
    const {assessment} = await teach({op:'check',response});
    assert.equal(assessment.pass,choice === 0);
    const follow = await teach({intent:'follow',response,previous:result.answer});
    assert.match(JSON.parse(follow.preview).问题,choice === 0 ? /何时失效/ : /前置概念/);
    assert.doesNotMatch(follow.preview,/choice|私有编辑|本机答案/);
  }
  assert.match((await teach({intent:'simpler'})).preview,/生活类比/);
  assert.match((await teach({intent:'transfer'})).preview,/口头迁移/);
  await assert.rejects(teach({op:'check',response:{id:'old',choice:0}}),/理解检查/);
  await assert.rejects(teach({attempt:'old'}),/交卷记录/);
  assert.deepEqual(calls,[preview]);
  reply.score = 100;
  await assert.rejects(teach({op:'send',confirmed:preview}),/讲解以外/);
  assert.deepEqual({history:c.history,result:l.result},before);
});

test('预留题干不可由追问发出，模型返回预留题也不显示',async t => {
  const {c,l,teach,reply,calls} = submitted(t);
  const reserved = l.questions[1];
  c.reserved = [questionKey(reserved)];
  await assert.rejects(teach({intent:'simpler',previous:reserved.prompt}),/隔离/);
  assert.equal(calls.length,0);
  const {preview} = await teach();
  reply.answer = reserved.prompt;
  await assert.rejects(teach({op:'send',confirmed:preview}),/隔离/);
  assert.equal(c.exposures,undefined);
});

test('带做追问只附当前题面、栏名和步号，完成后不生成越界步号', async t => {
  const {c,l,ask,calls} = classroom(t);
  const allow = () => false;
  guideStep(c,{op:'start'},allow);
  for (let i=0; i<=3; i++) {
    const view = guidedView(c,l,allow);
    const {preview} = await ask();
    assert.deepEqual(JSON.parse(preview), {问题:'这一步怎么理解？',题目:view.prompt,
      ...(i<3 ? {所求:view.field, 当前步骤:i+1} : {}), 材料:[]});
    if (i<3) guideStep(c,{op:'show'},allow);
  }
  assert.equal(calls.length,0);
});

test('发送前重验预览、模型和敏感字段，无法定位的引文不显示、不记曝光', async t => {
  const {c,ask,calls} = classroom(t);
  const {preview} = await ask();
  assert.deepEqual(JSON.parse(preview).材料,[c.pages[0].text]);
  await assert.rejects(ask({epoch:'old'}),/模型设置/);
  await assert.rejects(ask({previous:'学号: 1234'}),/敏感信息/);
  await assert.rejects(ask({op:'send',confirmed:preview,query:'换一个问题'}),/重新确认/);
  assert.equal(calls.length,0);
  await assert.rejects(ask({op:'send',confirmed:preview}),/引文无法/);
  assert.deepEqual(calls,[preview]);
  assert.equal(c.exposures,undefined);
});

test('独立练习拒绝过期题键，失败不计受助，本地示范不附整套解答', async t => {
  const {c,l,ask} = classroom(t);
  startQuestion(c,l);
  const {key} = l.session;
  await assert.rejects(ask({key:'old'}),/题目已变化/);
  const draft = ['不外发的草稿'];
  const {preview} = await ask({key,draft});
  assert.deepEqual(JSON.parse(preview),{问题:'这一步怎么理解？',题目:l.questions[0].prompt,所求:l.questions[0].fields,材料:[]});
  await assert.rejects(ask({key,draft,op:'send',confirmed:preview}),/引文无法/);
  assert.equal(l.session.helpLevel,0);
  const {result} = await ask({key,draft,op:'local',mode:'example'});
  assert.ok(result.answer.includes(l.example.prompt));
  assert.ok(l.example.steps.every(step=>!result.answer.includes(step)));
  assert.ok(l.session.coached && l.session.helpLevel>0);
  assert.deepEqual(l.session.draft,draft);
});
