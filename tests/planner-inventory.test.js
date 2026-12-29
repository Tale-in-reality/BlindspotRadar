import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, anchor } from '../src/topics.js';
import { availableLesson, questionKey } from '../src/questions.js';
import { finishTask, replan, schedule } from '../src/planner.js';
import { runLab } from '../src/lab.js';

const now = new Date(2026, 5, 1, 8).getTime();
const exam = { exam: now + 3 * 86400000, start: 480, end: 1200, goal: 90, daily: 300, budget: 900, mockMinutes: 20 };
const recall = '候鸟是随季节迁徙的鸟类。留鸟是终年生活在同一地区的鸟类。旅鸟是在迁徙途中短暂停留的鸟类。';
const applied = '计算 FIRST 与 FOLLOW 集。若符号可空，继续检查后面的符号。';
function course(...texts) {
  const results = texts.map((text, loc) => ({ text, loc }));
  return { exam: { ...exam }, files: [{ id: 'f', name: '合成讲义', results }], groups: [{}], history: [], lessons: {},
    pages: results.map((p, id) => ({ ...p, id, file: 'f', ch: id, on: true })) };
}
function plan(c) {
  replan(c, analyze(c, now), [], now);
  return c.plan;
}

test('纯回忆只排阅读复述，不算独立题、不预留模考，完成后重排解锁下游', () => {
  const c = course(recall);
  assert.equal(availableLesson(c, c.pages[0]).method, 'recall');
  const [base] = analyze(c, now);
  assert.equal(base.canPractice, false); // 服务端 finish 的前提
  const { tasks, strategy } = plan(c);
  assert.equal(tasks.length, 1);
  assert.match(tasks[0].finish, /复述/);
  assert.equal(tasks[0].canPractice, false);
  assert.equal(strategy.practiceCount, 0);
  assert.equal(strategy.mock.scheduled, 0);
  assert.doesNotMatch([tasks[0].depth, strategy.rationale].join(''), /整题|迁移|换题/);
  const mixed = course(recall, applied);
  const next = analyze(mixed, now).find(t => t.page === 1);
  mixed.dependencies = { [next.id]: [base.id] };
  const locked = plan(mixed).tasks.filter(t => t.topic === next.id);
  assert(locked.length && locked.every(t => t.locked));
  assert.equal(finishTask(mixed, next.id, now), false);
  assert(finishTask(mixed, base.id, now, 3));
  const after = plan(mixed).tasks.filter(t => !t.rest);
  assert.equal(after[0].topic, next.id);
  assert(!after[0].locked);
  assert(!after.some(t => t.topic === base.id));
});

test('题池耗尽只重练，不计独立题、迁移、换题复测或模考，不绕过前置锁', () => {
  const c = course(applied, '构造 LL(1) 预测分析表');
  const keys = availableLesson(c, c.pages[0]).questions.map(questionKey);
  c.seen = keys.slice(1);
  c.exposures = { [keys[0]]: 2 };
  const [base] = analyze(c).filter(t => t.page === 0);
  const p = plan(c);
  const tasks = p.tasks.filter(t => t.page === 0);
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].practiceCount, 0);
  assert.equal(tasks[0].canPractice, true); // 仍须作答，不可点击已复述
  assert.match(tasks[0].finish, /重练/);
  assert.doesNotMatch(tasks[0].finish, /独立短测|换题/);
  assert(!p.tasks.some(t => t.page === 1 && !t.locked));
  const only = schedule([{ ...base, freshCount: 0, due: now, reminder: '换题复测' }], exam, now);
  assert.equal(only.strategy.practiceCount, 0);
  assert.equal(only.strategy.mock.scheduled, 0);
  assert.doesNotMatch(only.tasks[0].reason, /换题复测/);
  assert.match(only.tasks[0].depth, /重练/);
  const old = schedule([{ ...base, method: 'recall', canPractice: true }], exam, now);
  assert.equal(old.strategy.practiceCount, 0);
  assert.equal(old.tasks.length, 1);
  assert.match(old.tasks[0].finish, /复述/);
});

test('跨主题共用两道未见题，优先各练一道，未排入的主题不扣题，不泄露题库', () => {
  const c = course(applied, applied);
  c.exam.mockMinutes = 0;
  c.labels = Object.fromEntries(c.pages.map(p => [anchor(p), `专题${p.id}`]));
  const keys = availableLesson(c, c.pages[0]).questions.map(questionKey);
  c.seen = keys.slice(2);
  const p = plan(c);
  assert.equal(p.strategy.practiceCount, 2);
  assert.deepEqual(p.tasks.filter(t => t.practiceCount).map(t => t.page), [0, 1]);
  assert(!p.tasks.some(t => t.extra));
  for (const k of keys) assert(!JSON.stringify(p).includes(k));
  const first = analyze(c).find(t => t.page === 0);
  c.dependencies = { [first.id]: ['missing'] };
  const one = plan(c);
  assert.equal(one.strategy.practiceCount, 2);
  assert(one.tasks.some(t => t.extra && t.page === 1 && t.locked));
  assert(!one.tasks.some(t => t.page === 0));
  c.dependencies = {};
  c.seen = keys.slice(1);
  assert.equal(plan(c).strategy.practiceCount, 1);
  assert.equal(c.plan.tasks.filter(t => t.practiceCount === 0 && !t.rest).length, 1);
});

test('旧计划主任务完成后，追练仍受新前置、缺项和循环限制', () => {
  const c = course(applied, '欧姆定律 U=IR');
  c.exam.mockMinutes = 0;
  const [base, next] = analyze(c).sort((a, b) => a.page - b.page);
  c.completed = [{ topic: next.id, source: next.source, at: now, minutes: 10 }];
  c.dependencies = { [next.id]: [base.id] };
  const extras = plan(c).tasks.filter(t => t.topic === next.id);
  assert(extras.length && extras.every(t => t.extra && t.locked));
  assert.equal(finishTask(c, next.id, now), false);
  c.dependencies[next.id] = ['missing'];
  assert(!plan(c).tasks.some(t => t.topic === next.id));
  c.dependencies = { [next.id]: [base.id], [base.id]: [next.id] };
  assert.equal(plan(c).tasks.length, 0);
});

test('显式模考使用真实规则卷入口：短来源、前置缺失、混入纯回忆都不能触发预留', async () => {
  const c = course('欧姆定律', recall);
  assert(analyze(c).some(t => t.canPractice));
  await assert.rejects(runLab(c, { op: 'exam', count: 1, minutes: 20 }, now), /没有未见/);
  const p = plan(c);
  assert.equal(p.strategy.mock.scheduled, 0);
  assert.match(p.strategy.mock.reason, /题源|未见题/);
  assert(!p.tasks.some(t => t.mock || t.title === '模考前机动'));
  const missing = course('构造 LL(1) 预测分析表', recall);
  assert.equal(plan(missing).strategy.mock.scheduled, 0);
  assert.equal(missing.plan.strategy.practiceCount, 0);
});

test('模考与练习不可重复使用最后的题；预留场次能实开，无题释放分钟和机动', async () => {
  const c = course(applied);
  const keys = availableLesson(c, c.pages[0]).questions.map(questionKey);
  c.seen = keys.slice(3);
  let p = plan(c);
  assert.equal(p.strategy.practiceCount, 3);
  assert.equal(p.strategy.mock.scheduled, 0);
  assert.equal(p.strategy.mock.used, 0);
  assert(!p.tasks.some(t => t.mock || t.title === '模考前机动'));
  c.seen = keys.slice(4);
  p = plan(c);
  assert.equal(p.strategy.mock.scheduled, 1);
  assert.equal(p.strategy.mock.used, 25);
  assert.equal(p.used, p.tasks.reduce((sum, t) => sum + t.minutes, 0));
  assert.equal(p.used + p.remaining, exam.budget);
  assert.deepEqual(c.seen, keys.slice(4));
  c.seen.push(...keys.slice(0, 3));
  await runLab(c, { op: 'exam', count: 3, minutes: 20 }, now);
  assert.deepEqual(c.lab.items.map(q => q.key), [keys[3]]);
});
