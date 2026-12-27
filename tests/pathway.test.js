import { replan } from "../src/planner.js";
import test from "node:test";
import assert from "node:assert/strict";
import { rebuild } from "../src/intake.js";
import { analyze } from "../src/topics.js";
import { local } from "../src/learn.js";
import {
  current,
  startQuestion,
  submit,
  revisitError,
  requestHelp,
  practiceView,
} from "../src/training.js";
import { pathway, reviseDiagnosis } from "../src/pathway.js";
import { detect } from "../src/methods.js";

function fixture(text = "第3章 NFA 确定化为 DFA") {
  const c = {
    files: [{ name: "课件.pdf", id: "a", results: [{ loc: "页1", text }] }],
    scope: "",
    lessons: {},
    history: [],
    groups: [{}],
  };
  rebuild(c);
  c.active = 0;
  const l = (c.lessons[0] = {
    ...local(c.pages[0]),
    index: 0,
    stage: "lesson",
  });
  startQuestion(c, l);
  return { c, l };
}
const day = 86400000;
function answer(c, l, confidence, wrong = false, now = Date.now()) {
  const a = [...current(l).answers];
  if (wrong) a[0] = "错误";
  submit(c, l, { answers: a, confidence }, now);
}
test("错因小测只记录一次、可修正；重做仍错时改变教学，不重复记分", () => {
  const { c, l } = fixture();
  answer(c, l, 4, true);
  assert.equal(analyze(c)[0].repairPage, 0);
  assert.equal(l.result.diagnosis.probe.answer, undefined);
  reviseDiagnosis(c, undefined, 0);
  assert.equal(c.history[0].diagnosis.proof.pass, false);
  assert.throws(() => reviseDiagnosis(c, undefined, 1));
  assert.throws(() => reviseDiagnosis(c, "篡改分数"));
  reviseDiagnosis(c, "书写或计算失误");
  assert.equal(c.history.length, 1);
  assert.equal(c.history[0].errors.length, 1);
  revisitError(l);
  assert.match(l.remedy.advice, /核对/);
  startQuestion(c, l);
  answer(c, l, 3, true);
  assert.equal(l.result.diagnosis.repeated, true);
  revisitError(l);
  assert.match(l.remedy.alternate, /两栏/);
  assert.equal(c.history.length, 2);
  startQuestion(c, l);
  answer(c, l, 4);
  assert.equal(l.result.independent, false);
  assert.equal(analyze(c)[0].state, "待换题");
});
test("低把握答对立即换题，不能作为隔日掌握的基线；复测失败重开盲区", () => {
  const { c, l } = fixture();
  const now = Date.now();
  for (const [i, confidence, wrong, state] of [
    [0, 2, false, "待换题"],
    [1, 3, false, "待复测"],
    [2, 4, false, "已复测"],
    [3, 4, true, "需补习"],
  ]) {
    if (i) startQuestion(c, l, true);
    answer(c, l, confidence, wrong, now + i * day);
    const t = analyze(c, now + i * day)[0];
    assert.equal(t.state, state);
    if (!i || wrong) assert.equal(t.due, now + i * day);
  }
  const later = now + 3 * day;
  c.exam = {
    exam: later + 2 * day,
    budget: 120,
    daily: 60,
    start: 0,
    end: 1440,
    goal: 75,
  };
  replan(c, analyze(c, later), [], later);
  assert.ok(
    c.plan.tasks.some(
      (t) => t.review && t.ready <= later && t.topic === c.history.at(-1).topic,
    ),
  );
  assert.equal(new Set(c.history.map((x) => x.key)).size, 4);
});
test("四类方法含适用边界和可重试自检，提示进入证据，练习接口不发答案", () => {
  for (const text of [
    "NFA 确定化为 DFA",
    "求 FIRST 集和 FOLLOW 集 $",
    "LL(1) 文法",
    "SPOOLing 共享打印机",
  ]) {
    const { c, l } = fixture(text);
    const path = pathway(l, c.pages[0]);
    assert.ok(path.deep && path.boundary && path.checks.length === 2);
    if (text.includes("$")) assert.equal(path.notation.length, 1);
    requestHelp(l, { action: "hint" });
    assert.doesNotMatch(
      JSON.stringify(practiceView(c, l)),
      /"answers"|"correct"|"path"|"diagnosis"/,
    );
    answer(c, l, 3);
    assert.equal(c.history[0].hintsUsed.length, 1);
    assert.equal(analyze(c)[0].state, "待换题");
  }
});
test("打印排队不误用于抢占或多台设备，等待时间不含自己", () => {
  assert.notEqual(detect("多台打印机 SPOOLing"), "spool");
  assert.notEqual(detect("抢占 SPOOLing 打印"), "spool");
  const { l } = fixture("假脱机 共享打印机");
  assert.deepEqual(l.example.answers, ["4", "6"]);
  assert.equal(new Set(l.questions.map((q) => q.prompt)).size, 11);
});
