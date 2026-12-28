import test from "node:test";
import assert from "node:assert/strict";
import { analyze } from "../src/topics.js";
import { configuration, schedule, replan, finishTask, recordAttemptTime, planCourses } from "../src/planner.js";

const now = new Date(2026, 5, 1, 8).getTime(), day = 86400000;
const conf = { exam: now + 3 * day, start: 480, end: 1200, goal: 60, daily: 300, budget: 900 };
const topic = (id, extra = {}) => ({
  id, page: Number(id), source: `v1-${id}`, name: `考点${id}`, reason: "重点",
  rank: "A", state: "未验证", abilities: ["计算"], canPractice: true,
  minutes: 20, refs: [], ...extra,
});

test("总评反推按整数向上取整，最低线、缺失、零权重和不可达有区别", () => {
  const target = (overrides) => schedule([], configuration({ ...conf, goalType: "overall", ...overrides }, now), now).strategy.target;
  assert.equal(target({ goal: 75, coursework: 85, examWeight: 60 }).required, 69);
  assert.equal(target({ coursework: 85, examWeight: 60, paperMinimum: 55 }).required, 55);
  assert.equal(target({ examWeight: 100 }).required, 60);
  assert.equal(target({ coursework: 90, examWeight: 0 }).required, 0);
  assert.equal(target({ coursework: 40, examWeight: 0 }).reachable, false);
  const impossible = target({ goal: 90, coursework: 10, examWeight: 50 });
  assert.equal(impossible.required, 170);
  assert.equal(impossible.reachable, false);
  assert.equal(target({}).required, null);
  assert.match(target({}).basis, /平时.*权重/);
  assert.equal(target({ goalType: "paper", goal: 76 }).required, 76);
  assert.throws(() => target({ examWeight: 101 }));
  assert.throws(() => target({ goalType: "bad" }));
});

test("同卷同题跨知识点只计一次；只覆盖一部分不算独立通过，预留、未知和无卷不补分", () => {
  const text = "综合题\n1.（10分）计算下列各项\n（1）求 FIRST 集（4分）\n（2）构造 LL(1) 预测分析表（6分）\n2. 没写分值";
  const c = {
    exam: conf, groups: [{}], files: [
      { id: "p", name: "历史试卷" }, { id: "h", name: "预留试卷", hold: true },
    ], pages: [
      { id: 0, file: "p", on: true, text: text + "\n" + text },
      { id: 1, file: "h", on: true, text: "1. （99分）不能出现" },
    ],
  };
  const ts = [topic("0", { refs: [{ id: 0 }], method: "first", attempts: 2, passed: 1, state: "已复测" }),
    topic("1", { refs: [{ id: 0 }], method: "ll", attempts: 1, passed: 1, state: "待换题" })];
  replan(c, ts, [], now);
  const coverage = c.plan.strategy.coverage;
  assert.equal(coverage.papers.length, 1);
  const [p] = coverage.papers;
  assert.equal(p.known, 10);
  assert.equal(p.unknown, 1);
  assert.equal(p.scheduled, 6);
  assert.equal(p.practiced, 10);
  assert.equal(p.independent, 4);
  assert.equal(p.unverified, 6);
  assert.equal(p.omitted, 0);
  assert.equal(coverage.topics.independent, 1);
  c.pages[0].on = false;
  replan(c, ts, [], now);
  assert.deepEqual(c.plan.strategy.coverage.papers, []);
  assert.equal(c.plan.strategy.coverage.topics.practiced, 2);
});

test("目标与可用时间改变选题和实际可执行的练习，追练单独扣时而非首题即完成", () => {
  const ts = [topic("0"), topic("1", { abilities: ["综合"] })];
  const make = (goal, budget) => schedule(ts, { ...conf, goal, budget, mockMinutes: 0 }, now);
  const pass = make(60, 900), high = make(85, 900), short = make(85, 90);
  const count = (p) => p.tasks.reduce((s, t) => s + (t.practiceCount || 0), 0);
  assert.equal(pass.tasks[0].topic, "0");
  assert.equal(high.tasks[0].topic, "1");
  assert.equal(count(pass), 2);
  assert.equal(count(high), 4);
  assert.equal(count(short), 2);
  assert.equal(count(make(90, 900)), 6);
  assert.match(pass.tasks.find((t) => t.topic === "1").depth, /步骤/);
  assert(high.tasks.some((t) => t.extra && /迁移/.test(t.depth)));
  assert(high.used > pass.used);
  const c = { exam: { ...conf, goal: 85, mockMinutes: 0 } };
  replan(c, ts, [], now);
  assert(finishTask(c, "1", now, 17));
  replan(c, ts, [], now);
  assert.equal(c.exam.budget, 883);
  assert.equal(c.plan.tasks.filter((t) => t.topic === "1").length, 1);
  assert(c.plan.tasks.find((t) => t.topic === "1").extra);
  assert.equal(make(85, 0).used, 0);
});

test("仅实测样本校准，保留必要推导、前置与桥接，提前复测不取代补习", () => {
  const ts = [topic("0", { minutes: 8 }), topic("1", { needed: ["0"] }),
    topic("2", { needed: ["1"], minutes: 30, hint: "符号", bridge: { minutes: 5 } })];
  const measured = [{ topic: "9", measured: true, estimated: 10, minutes: 15, at: now - day },
    { topic: "8", estimated: 10, minutes: 45, at: now - day },
    { topic: "mock", mock: true, measured: true, estimated: 10, minutes: 40, at: now - day }];
  const plan = (budget) => schedule(ts, { ...conf, budget, mockMinutes: 0 }, now, [], measured);
  const p = plan(200);
  assert.equal(p.strategy.calibration.samples, 1);
  assert.equal(p.tasks.find((t) => t.topic === "1").minutes, 30);
  assert.equal(p.tasks.find((t) => t.topic === "2").minutes, 55);
  assert(!plan(90).tasks.some((t) => t.topic === "2"));
  ts[0].state = "已复测";
  assert.equal(plan(90).tasks[0].topic, "1");
  ts[1].missing = true;
  assert.equal(plan(200).tasks.length, 0);
  const review = topic("3", { minutes: 30, state: "需补习", due: now, bridge: { minutes: 5 } });
  assert.equal(schedule([review], { ...conf, budget: 30 }, now).tasks.length, 0);
});

test("模考按目标保留完整时段和机动；提前、共享不足不硬塞，已考不重复排或扣费", () => {
  const ts = Array.from({ length: 40 }, (_, i) => topic(String(i)));
  const course = (id, goal, budget = 900) => ({ id, exam: configuration({ ...conf, goal, budget }, now) });
  const low = course("a", 60), high = course("b", 85), tight = course("c", 90, 90);
  for (const c of [low, high, tight]) replan(c, ts, [], now);
  assert.equal(low.plan.tasks.filter((t) => t.mock).length, 1);
  assert.equal(high.plan.tasks.filter((t) => t.mock).length, 2);
  assert.equal(tight.plan.tasks.filter((t) => t.mock).length, 0);
  assert.match(tight.plan.strategy.mock.reason, /时间|预算/);
  assert.equal(high.plan.used, high.plan.tasks.reduce((n, t) => n + t.minutes, 0));
  assert(high.plan.used <= 900);
  assert(high.plan.tasks.every((t) => !t.mock || (t.rest && t.minutes === 60 && t.end <= conf.exam)));
  high.completed = [{ mock: true, source: "x", topic: "mock", at: now, minutes: 51 }];
  high.exam.budget = 849;
  replan(high, ts, [], now);
  assert.equal(high.plan.tasks.filter((t) => t.mock).length, 1);
  assert.equal(high.plan.used + high.plan.remaining, 849);
  planCourses([{ course: low, topics: ts }, { course: high, topics: ts }], 180, now);
  const tasks = [...low.plan.tasks, ...high.plan.tasks].sort((a, b) => a.start - b.start);
  for (let i = 1; i < tasks.length; i++) assert(tasks[i].start >= tasks[i - 1].end);
  assert(tasks.filter((t) => t.start < now + day).reduce((n, t) => n + t.minutes, 51) <= 180);
  high.exam.exam = now + 45 * 60000;
  replan(high, ts, [], now);
  assert.equal(high.plan.strategy.mock.scheduled, 0);
  assert.throws(() => configuration({ ...conf, mockMinutes: 181 }, now));
});

test("长课给高价值追练留位，资料不足和题库耗尽不虚报迁移或提前覆盖复测", () => {
  const ts = Array.from({ length: 70 }, (_, i) => topic(String(i)));
  const high = { ...conf, goal: 85 };
  const p = schedule(ts, high, now);
  assert(p.tasks.some((t) => t.extra));
  assert(p.strategy.practiceCount > schedule(ts, conf, now).strategy.practiceCount);
  const exhausted = schedule([topic("1", { freshCount: 0 })], high, now);
  assert.equal(exhausted.tasks.length, 1);
  assert.match(exhausted.tasks[0].depth, /重练/);
  assert.match(exhausted.strategy.rationale, /题库|未见题/);
  const passed = topic("2", { state: "待复测", due: now + day, passed: 1, attempts: 1 });
  const next = schedule([passed], high, now);
  assert(next.tasks.filter((t) => t.topic === "2").every((t) => t.ready >= now + day));
  const missing = schedule([topic("3", { missing: true })], high, now);
  assert.equal(missing.tasks.length, 0);
});

function syntheticCourse(texts) {
  return {
    files: [{ id: "slides", name: "合成课件" }], groups: [{}], history: [], lessons: {},
    pages: texts.map((text, id) => ({ id, text, file: "slides", on: true, loc: `页${id}`, ch: id })),
    exam: { ...conf, budget: 90, mockMinutes: 0 },
  };
}

test("2.8 FIRST 定义→集合→分析表：短测通过可跳，失败回流，时间不足不开放下游", () => {
  const c = syntheticCourse(["FIRST 集的定义", "计算 FIRST 与 FOLLOW 集", "构造 LL(1) 分析表"]);
  const ts = analyze(c, now), [base, calc, table] = [0,1,2].map((page) => ts.find((t) => t.page === page));
  const plan = () => { replan(c, ts, [], now); return c.plan; };
  const tasks = () => plan().tasks.filter((t) => !t.rest);
  assert.deepEqual(tasks().map((t) => t.topic), [base.id, calc.id, table.id]);
  assert.equal(tasks()[0].prerequisite, true);
  assert.equal(tasks()[2].locked, true);
  assert.equal(finishTask(c, table.id, now, 2), false);
  Object.assign(base, { passed: 1, attempts: 1, state: "待复测", due: now + day });
  assert.equal(tasks()[0].topic, calc.id);
  assert.match(plan().strategy.skipped.find((s) => s.topic === base.id).why, /独立.*复测/);
  Object.assign(calc, { passed: 2, state: "已复测" });
  assert.equal(tasks()[0].topic, table.id);
  assert(!tasks()[0].locked);
  Object.assign(calc, { state: "需补习", due: now, reminder: "错步补习" });
  assert.equal(tasks()[0].topic, calc.id);
  assert(tasks()[1].locked);
  c.exam.budget = 24;
  assert(!tasks().some((t) => t.topic === table.id));
  assert.match(plan().deferred.find((t) => t.topic === table.id).why, /前置/);
  c.pages[1].on = false;
  replan(c, analyze(c, now), [], now);
  assert.match(c.plan.deferred.find((t) => t.topic === table.id).why, /FIRST/);
});

test("2.8 第二课欧姆定律→串联：陈旧或缺少的关联不能让后继开放，人工取消依赖后可学", () => {
  const c = syntheticCourse(["欧姆定律 U=IR", "串联电阻计算电流"]);
  const ts = analyze(c, now), base = ts.find((t) => t.page === 0), next = ts.find((t) => t.page === 1);
  replan(c, ts, [], now);
  assert.equal(c.plan.tasks.find((t) => t.topic === next.id).locked, true);
  replan(c, [next], [], now);
  assert.equal(c.plan.tasks.length, 0);
  Object.assign(base, { state: "已复测", passed: 2 });
  replan(c, ts, [], now);
  assert.equal(c.plan.strategy.skipped[0].topic, base.id);
  assert.equal(c.plan.tasks[0].topic, next.id);
  assert(!c.plan.tasks[0].locked);
  c.dependencies = { [next.id]: [] };
  c.pages[0].on = false;
  replan(c, analyze(c, now), [], now);
  assert.equal(c.plan.tasks[0].topic, next.id);
});

test("试做只占用预算，不代替前置完成，重排后仍锁定", () => {
  const c = syntheticCourse(["计算 FIRST 与 FOLLOW 集", "构造 LL(1) 分析表"]);
  const ts = analyze(c, now), table = ts.find(t=>t.page===1);
  replan(c,ts,[],now);
  assert.equal(finishTask(c,table.id,now,3),false);
  recordAttemptTime(c,table.id,now,3);
  assert.equal(c.exam.budget,87);
  assert.equal(c.completed[0].attemptOnly,true);
  replan(c,ts,[],now);
  assert(c.plan.tasks.find(t=>t.topic===table.id).locked);
  assert.equal(c.plan.strategy.calibration.samples,0);
});
