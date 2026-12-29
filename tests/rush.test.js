import test from "node:test";
import assert from "node:assert/strict";
import { configuration, schedule } from "../src/planner.js";
import { local, recallLesson } from "../src/learn.js";
import { startQuestion, submit, revisitError } from "../src/training.js";
import { warmup, checkWarmup } from "../src/rush.js";
const now = new Date(2026, 10, 1, 9, 0).getTime();
const day = 86400000;
const config = {
  exam: now + day * 3,
  daily: 300,
  budget: 900,
  start: 480,
  end: 1320,
  goal: 60,
  level: "zero",
  focus: true,
  mockMinutes: 0,
};
function fixture() {
  const p = {
    id: 0,
    on: true,
    file: "f",
    loc: "段1",
    text: "Cache 直接映射、主存地址划分，计算块内偏移位。",
  };
  const l = { ...local(p), index: 0, stage: "lesson" };
  return {
    active: 0,
    groups: [{}],
    pages: [p],
    lessons: { 0: l },
    files: [],
    exam: config,
    history: [],
  };
}
test("建课基础与时长改变任务，先补基础再练，长时段保留新题", () => {
  assert.throws(() => configuration({ ...config, level: "bad" }, now));
  const t = {
    id: "a",
    page: 0,
    name: "地址划分",
    rank: "S",
    hint: "位数",
    method: "cache",
    canPractice: true,
    minutes: 20,
    abilities: ["计算"],
    reason: "重点",
    focus: { pages: [] },
    freshCount: 3,
    freshKeys: ["a", "b", "c"],
  };
  const plan = (over = {}) =>
    schedule([t], configuration({ ...config, ...over }, now), now);
  const a = plan(),
    b = plan({ budget: 90 }),
    d = plan({ level: "review" });
  assert.equal(a.config.level, "zero");
  assert.ok(a.tasks[0].prep > 0);
  assert.ok(a.tasks[0].minutes > d.tasks[0].minutes);
  assert.ok(a.strategy.practiceCount > b.strategy.practiceCount);
  assert.ok(a.used <= 900 && b.used <= 90);
  assert.equal(b.strategy.practiceCount, 1);
  assert.equal(plan({ budget: 3 }).used, 0);
  assert.ok(plan({ budget: 3 }).deferred.length);
});
test("首错与带做顺序一致，重做保留原顺序草稿", () => {
  const c = fixture(),
    l = c.lessons[0];
  startQuestion(c, l);
  submit(c, l, { answers: ["18", "99", "88"], confidence: 4 });
  assert.deepEqual(
    l.result.errors.map((e) => e.name),
    ["块内偏移位", "行索引位", "标记位"],
  );
  assert.equal(l.result.diagnosis.focus, 2);
  revisitError(l);
  assert.equal(l.remedy.field, "块内偏移位");
  assert.deepEqual(l.session.draft, ["18", "99", "88"]);
});
test("封面、教师、邮件、目录和标题不出题，保留正文定义", () => {
  const header =
    "第 1 章 数据表示\n主讲教师：张老师\n电子邮件：demo@example.org\n课程目录：内容提要、课程安排、参考资料";
  assert.equal(recallLesson({ text: header }), null);
  const l = recallLesson({
    text:
      header +
      "\n二进制使用零和一表示数字。每增加一个二进制位，可区分的状态数就翻倍。按字节编址时，每个字节都需要一个独立的地址。",
  });
  assert.ok(l);
  assert.doesNotMatch(
    JSON.stringify([l.example, ...l.questions, l.points]),
    /张老师|demo|第 1 章|课程目录/,
  );
});
test("主动短测答错换讲法，跨重启继续，答对不计独立，资料变化失效", () => {
  let c = fixture();
  const start = warmup(c, () => false);
  assert.ok(start);
  assert.equal(start.answer, undefined);
  assert.throws(() =>
    checkWarmup(c, { index: start.index, choice: 200 }, () => false),
  );
  checkWarmup(c, { index: start.index, choice: 1 }, () => false);
  c = structuredClone(c);
  const retry = warmup(c, () => false);
  assert.ok(retry.explanation);
  assert.notEqual(retry.index, start.index);
  assert.throws(() =>
    checkWarmup(c, { index: start.index, choice: 0 }, () => false),
  );
  checkWarmup(c, { index: retry.index, choice: 0 }, () => false);
  assert.equal(warmup(c, () => false).passed, true);
  assert.equal(c.history.length, 0);
  assert.equal(c.seen, undefined);
  assert.equal(
    warmup(c, () => true),
    undefined,
  );
  c.pages[0].text += " 新定义";
  assert.equal(warmup(c, () => false).passed, false);
  c.pages[0].on = false;
  assert.equal(
    warmup(c, () => false),
    undefined,
  );
});
test("课务页留档不占突击时间，教师指定或必要前置优先", () => {
  const t = {
    id: "intro",
    page: 0,
    name: "学习安排",
    rank: "B",
    abilities: ["记忆"],
    reason: "按课件顺序",
    readingCaution: "疑似课务或参考资料",
    canPractice: false,
    minutes: 12,
  };
  const plan = (...topics) => schedule(topics, configuration(config, now), now);
  assert.equal(
    recallLesson({
      text: "课时安排\n课程一共安排三十二小时教学，学生可以在教学平台进行交流。",
    }),
    null,
  );
  assert.equal(plan(t).used, 0);
  assert.equal(plan(t).strategy.skipped[0].referenceOnly, true);
  assert.ok(plan({ ...t, teacher: "明确重点" }).used > 0);
  assert.ok(
    plan(t, {
      ...t,
      id: "new",
      page: 1,
      readingCaution: undefined,
      needed: ["intro"],
    }).tasks.some((x) => x.topic === "intro"),
  );
});
