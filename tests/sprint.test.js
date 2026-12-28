import test from 'node:test';
import assert from 'node:assert/strict';
import { sprint } from '../src/sprint.js';
import { isolation } from '../src/papers.js';
import { sourceRef, topicInfo } from '../src/topics.js';
import { availableLesson, hash, questionKey } from '../src/questions.js';

function attempt(c, i, at, patch = {}) {
  const p = c.pages[i];
  const lesson = availableLesson(c, p);
  const q = lesson.questions[0];
  return { method: lesson.method, key: questionKey(q), source: sourceRef(p), at,
    topic: topicInfo(c, p).id, simulated: false, started: at, unseenAtStart: true, helpLevel: 0, attemptId: String(at),
    questionVersion: hash(q.prompt, q.fields, q.kind, q.answers, q.steps), graderVersion: 1,
    verified: true, confidence: 3, errors: [{ name: q.fields[0], given: '私有作答' }],
    prompt: q.prompt, answers: ['我的答案'], correct: ['私有答案'], ...patch };
}

test('合并同考点的有效个人失误，标记未复测；来源、题版、重审、保留题和未确认记录不计入', () => {
  const c = sample('重点：FIRST 集的定义', '欧姆定律', '欧姆定律 U = IR');
  const a = attempt(c, 1, 100);
  c.history = [a, attempt(c, 2, 200, { confidence: 2 }),
    ...[{ verified: false }, { needsReview: true }, { invalidated: true }, { key: 'reserved' },
      { source: { ...a.source, revision: 'old' } }, { questionVersion: 'old' },
      { graderVersion: 0 }, { answers: ['拦截此记录'] }].map(x => ({ ...a, ...x, at: 300 }))];
  c.reserved = ['reserved'];
  const project = () => sprint(c, text => text.includes('拦截此记录'));
  const data = project();
  assert.equal(data.personal, true);
  assert.equal(data.cards.length, 2);
  const card = data.cards[0];
  assert.equal(card.title, '欧姆定律');
  assert.equal(card.wrong, 2);
  assert.equal(card.high, 1);
  assert.equal(card.lastError, 200);
  assert.match(card.state, /未复测/);
  assert.match(card.mistakes[0], /电流/);
  assert.doesNotMatch(JSON.stringify(data), /私有|我的答案|拦截|不可导出/);
  c.pages[1].text += ' 来源修订';
  c.pages[2].on = false;
  assert.equal(project().personal, false);
});

test('复测必须是两次不同题、无助独立通过且间隔满一天；延迟答错标明易忘', () => {
  const c = sample('欧姆定律');
  const q = availableLesson(c, c.pages[0]).questions[1];
  const a = attempt(c, 0, 100, { independent: true, errors: [], answers: availableLesson(c, c.pages[0]).questions[0].answers });
  const b = { ...a, key: questionKey(q), prompt: q.prompt, delayed: true, at: 86400100,
    started: 86400100, attemptId: '2', answers: q.answers,
    questionVersion: hash(q.prompt, q.fields, q.kind, q.answers, q.steps) };
  c.history = [a, b];
  const card = () => sprint(c).cards[0];
  assert.equal(card().state, '已复测');
  b.manual = true;
  assert.match(card().state, /未复测/);
  b.manual = false;
  b.started--;
  assert.match(card().state, /未复测/);
  b.started++;
  b.answers = ['错误'];
  b.errors = [{ name: q.fields[0] }];
  assert.match(card().state, /易忘/);
  a.verified = false;
  assert.doesNotMatch(card().state, /易忘/);
});

test('按课程强调排序，定义、对比及公式来自完整原句或本地模板，未知项不捏造', () => {
  const c = sample('普通术语是指某种有意义的记号。', '重点：求 FIRST 集和 FOLLOW 集',
    '线速度是指单位时间通过的路程。\n公式：v = s / t，条件为匀速且 t > 0。\n区别：速率是标量，速度是矢量。', '第三章');
  const { cards } = sprint(c);
  assert.match(cards[0].title, /FIRST/);
  assert.match(cards[0].steps.join(' '), /FOLLOW/);
  assert.match(cards[0].contrast, /ε/);
  const v = cards.find(x => x.title === '线速度');
  assert.match(v.definition, /单位时间/);
  assert.match(v.formula, /v = s \/ t.*t > 0/);
  assert.match(v.contrast, /标量/);
  assert.equal(cards.find(x => x.source.startsWith('课件 #4')).formula, undefined);
});

import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
function browser() {
  const js = readFileSync(new URL('../public/sprint.js', import.meta.url), 'utf8');
  return runInNewContext(js + '\nSprint');
}

test('八档和自定义按有效分钟重排，最后半小时无大课，含机动不超支', () => {
  const ui = browser();
  const data = sprint(sample('欧姆定律', '重点：求 FIRST 集与 FOLLOW 集', 'LL(1) 预测分析表', '出栈和入栈'));
  const plans = [10080,4320,1440,720,360,180,60,30].map(n => ui.plan(data, n, n));
  assert.equal(new Set(plans.map(x => x.tasks.map(t => t.label).join())).size, 8);
  for (const p of plans) {
    assert.ok(p.tasks.every(t => t.minutes > 0));
    assert.ok(p.tasks.reduce((n,t) => n + t.minutes, 0) <= p.minutes);
  }
  assert.ok(plans[1].tasks.some(t => /模考/.test(t.label)));
  assert.ok(plans[1].tasks.some(t => /基础/.test(t.label)));
  assert.ok(plans.at(-1).cards.length < plans[1].cards.length);
  const short = ui.plan(data, 4320, 90, 60);
  assert.equal(short.minutes, 30);
  assert.doesNotMatch(JSON.stringify(short.tasks), /补基础|模考|综合训练/);
  assert.equal(ui.plan(data, 37, 80).minutes, 37);
  assert.equal(ui.plan(data, 20, 10, 40).tasks.length, 0);
  assert.equal(ui.plan(data, 180, 1).tasks[0].minutes, 1);
  assert.equal(ui.plan(sprint(sample()), 300, 200).tasks.length, 0);
});

test('考试、剩余预算和每日窗口共同限时，已用时不重复扣总预算，过期不排', () => {
  const now = new Date(2026, 9, 8, 15, 0).getTime();
  const c = sample('欧姆定律');
  c.exam = { exam: now + 120*60000, start: 480, end: 970, daily: 100, budget: 80 };
  c.completed = [{ at: now-60000, minutes: 35, title: '不应回传' }];
  const ui = browser();
  const p = () => ui.plan(sprint(c), 1440, 500, 0, now);
  assert.equal(p().minutes, 65);
  c.exam.budget = 42;
  assert.equal(p().minutes, 42);
  c.exam.exam = now;
  assert.equal(p().minutes, 0);
  assert.doesNotMatch(JSON.stringify(sprint(c)), /不应回传/);
});

import { archiveExam, reviewItem } from '../src/exam-report.js';

test('最近模考只计已确认失分，撤销、试卷修订后失效；不输出题目、复核依据和历史旧日志', () => {
  const c = sample('欧姆定律');
  c.files.push({id:'p', hold:true, role:'试卷', results:[{text:'合成预留机密题目'}]});
  c.mockLog = [{ at: 100, losses: ['旧日志'] }];
  c.lab = {mode:'paper', paper:'p', started:5, ended:500,
    items:[{ prompt:'合成预留机密题目', manual:true, max:40 }, { manual:true, max:60 }],
    results:[{ok:null}, {ok:null}]};
  archiveExam(c);
  const project = () => sprint({...c, lab:null});
  reviewItem(c, {index:0, value:25, cause:'条件遗漏', basis:'合成私有量表'});
  const data = project();
  assert.deepEqual(data.latest.points, {earned:25,max:100,lost:15,pending:60});
  assert.deepEqual(data.latest.losses, ['条件遗漏']);
  assert.doesNotMatch(JSON.stringify(data), /机密|量表|旧日志/);
  reviewItem(c, {index:0, op:'undoGrade'});
  assert.equal(project().latest.points.lost, 0);
  assert.deepEqual(project().latest.losses, []);
  c.files.at(-1).results[0].text += '已修订';
  assert.equal(project().latest, undefined);
  assert.equal(project().personal, false);
});

test('短档去掉长模板，三种阅读输出保留公式、依据与闭卷问题，不激活外链或原文 HTML', () => {
  const ui = browser();
  const data = sprint(sample('重点：欧姆定律', '求 FIRST 集和 FOLLOW 集', '示例是指<img src=x> ![字](https://invalid.test/a) | *x*。'));
  data.cards[2].definition = '示例是指<img src=x> ![字](https://invalid.test/a) | *x*。'; // Also exercise the renderer independent of server filtering.
  const long = ui.plan(data, 4320, 900);
  const short = ui.plan(data, 30, 30);
  const md = ui.markdown(data, long);
  assert.match(md, /无.*个人.*课程重点/);
  assert.match(md, /U = IR/);
  assert.match(md, /模板/);
  assert.match(md, /课件 #1/);
  assert.match(md, /闭卷自测/);
  assert.match(md, /未复测/);
  assert.doesNotMatch(md, /<img|!\[字\]|\]\(https:/);
  assert.doesNotMatch(ui.markdown(data, short), /从左到右并入/);
  const phone = ui.phone(data, long);
  assert.match(phone, /viewport/);
  assert.match(phone, /U = IR/);
  assert.doesNotMatch(phone, /<img|<script|<link|src="/);
  assert.match(ui.html(data, long), /<table/);
  assert.match(ui.html(data, long), /<details/);
  assert.doesNotMatch(ui.html(data, long), /<img/);
  assert.match(ui.html(data, ui.plan(data, 30, 0)), /没有可用时间/);
});

test('模拟时钟、伪造通过、原题版本冲突和重复流水不累计个人证据', () => {
  const c = sample('欧姆定律');
  const a = attempt(c, 0, 200);
  c.history = [{ ...a, simulated:true }, { ...a, prompt:'版本变化' }, { ...a, errors:[] }];
  assert.equal(sprint(c).personal, false);
  c.history = [a, { ...a }];
  assert.equal(sprint(c).cards[0].wrong, 1);
});

test('分值未核定不推算得分；只有模考摘要时只安排可执行的失分复盘', () => {
  const c = sample('欧姆定律');
  c.files.push({id:'p', hold:true, role:'试卷', results:[{text:'模拟题目'}]});
  c.lab = {mode:'paper', paper:'p', started:10, ended:200,
    items:[{manual:true}], results:[{ok:null}]};
  archiveExam(c);
  delete c.lab;
  c.pages[0].on = false;
  const ui = browser(), data = sprint(c);
  assert.equal(data.latest.points, null);
  const p = ui.plan(data, 4320, 900);
  assert.match(ui.markdown(data,p), /分值未核定/);
  assert.doesNotMatch(JSON.stringify(p.tasks), /综合训练|补基础|默写定义/);
});

test('两次真实模块提交的不同题能定位高自信失误，原文表单、历史答案及含外链的公式不直接导出', async () => {
  const { materialFor, startQuestion, submit, current } = await import('../src/training.js');
  const c = sample('求 FIRST 和 FOLLOW 集', '链接是指<img src=x>。');
  c.active = 0;
  const l = { ...materialFor(c.pages[0], c), index:0, stage:'lesson' };
  c.lessons = [l];
  for (let i=0; i<2; i++) {
    startQuestion(c, l);
    submit(c, l, { confidence:4, answers:current(l).answers.map(() => '私有作答') });
    l.index++;
  }
  const data = sprint(c);
  assert.equal(data.cards[0].high, 2);
  assert.equal(data.cards[1].formula, undefined);
  assert.doesNotMatch(JSON.stringify(data), /私有作答|<img/);
});

function sample(...texts) {
  return {
    groups: [{ ids: texts.map((_, i) => i) }], history: [],
    files: texts.map((text, i) => ({ id: `f${i}`, role: '课件', name: '不可导出文件名', results: [{ text }] })),
    pages: texts.map((text, id) => ({ id, text, on: true, file: `f${id}`, partIndex: 0, loc: id, page: id + 1 })),
  };
}

test('只投影确认范围内的有效资料，预留副本、重叠、答案和未核准来源不进手册', () => {
  const c = sample('重点：欧姆定律 U = IR', '1. 预留试卷独特长句不得出现于手册',
    '教材重复了预留试卷独特长句不得出现于手册', '重叠材料', '答案材料', '未校对', '范围外', '重复材料', 'OCR待核');
  c.files[1].hold = true;
  c.files[3].overlap = true;
  c.files[4].role = '答案';
  c.pages[5].unverified = true;
  c.pages[6].on = false;
  c.files[7].duplicate = true;
  c.files[8].results[0].ocr = true;
  const blocked = isolation(c.files);
  const data = sprint(c, blocked);
  assert.equal(data.cards.length, 1);
  assert.match(data.cards[0].source, /课件 #1.*第 1 页/);
  assert.match(data.cards[0].first, /U = IR/);
  assert.equal(data.personal, false);
  assert.doesNotMatch(JSON.stringify(data), /预留试卷|不可导出|答案材料|未校对/);
  assert.equal(sprint(c, () => true).cards.length, 0);
  assert.equal(sprint({ ...c, groups: [] }, blocked).cards.length, 0);
  assert.equal(sprint({ ...c, lab: { phase: 'exam' } }, blocked), undefined);
  assert.equal(sprint({ ...c, active: 0, lessons: [{ stage: 'practice' }] }, blocked), undefined);
});
