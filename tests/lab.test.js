import test from "node:test";
import assert from "node:assert/strict";
import { runLab, labView } from "../src/lab.js";
import { assess } from "../src/teachback.js";
const course = (
  text = "SPOOLing 共享打印机排队。用户进程请求打印时，先把打印数据写入输出井，再填写用户请求打印表。",
) => ({
  files: [{ id: "f", name: "教材", results: [{ text, loc: 1 }] }],
  groups: [{}],
  pages: [{ id: 0, file: "f", loc: 1, text, on: true }],
  lessons: {},
  history: [],
});
const exam = { op: "exam", minutes: 1, count: 3 };
test("互动课答错回原句，关闭原文复述，错步专项后恢复完整新题", async () => {
  const c = course();
  const go = (op, x = {}) => runLab(c, { op, ...x });
  await go("begin", { id: 0 });
  await go("hide");
  assert(!labView(c).pages && !labView(c).lab.text);
  await go("check", { value: "没有听过" });
  assert.equal(c.lab.phase, "repair");
  await go("hide");
  await go("check", { value: c.lab.check.answer });
  await go("retell", { value: "打印机忙时先暂存数据，完成后再打印。" });
  await go("again");
  assert(labView(c).lab.challenge);
  await go("retell", { value: "用户发起打印请求，数据应先存到输出井。" });
  await go("solve");
  const first = c.lab.items[0];
  assert(!labView(c).lab.items[0].answers);
  await go("submit", {
    answers: [first.answers.map((v, i) => (i ? v : "不会"))],
  });
  assert.equal(c.lab.results[0].errors.length, 1);
  await go("solve", { index: 0 });
  const second = c.lab.items[0];
  assert.notEqual(first.key, second.key);
  assert.equal(second.fields.length, 1);
  await go("submit", { answers: [second.answers] });
  assert(c.lab.results[0].ok);
  await go("solve", { index: 0 });
  assert.equal(c.lab.items[0].fields.length, first.fields.length);
  assert.deepEqual(c.history, []);
});
test("考试跨重启保留时限，超时拒收改答，空白计错不泄露答案", async () => {
  let c = course();
  await runLab(c, exam, 100);
  const a = labView(c, 200);
  assert.equal(a.lab.until, 60100);
  for (const q of a.lab.items)
    assert.deepEqual(Object.keys(q).sort(), ["fields", "manual", "prompt"]);
  const correct = c.lab.items.map((q) => q.answers);
  const draft = structuredClone(c.lab.draft);
  draft[0] = correct[0];
  await runLab(c, { op: "save", answers: draft }, 3000);
  c = JSON.parse(JSON.stringify(c));
  await assert.rejects(runLab(c, { op: "leave" }, 5000));
  await runLab(c, { op: "submit", answers: correct }, 60100);
  assert.equal(c.mockLog[0].passed, 1);
  assert.equal(c.mockLog[0].blank, 2);
  assert(c.lab.expired);
  assert.equal(c.lab.ended, 60100);
  await assert.rejects(runLab(c, { op: "submit", answers: correct }, 62000));
  const keys = c.lab.items.map((q) => q.key);
  await runLab(c, { op: "leave" });
  await runLab(c, exam);
  assert(c.lab.items.every((q) => !keys.includes(q.key)));
});
test("真题只出已预留纯题面，重复曝光、复核与客观题统计分离", async () => {
  const c = course();
  const file = {
    id: "p",
    name: "试卷",
    results: [
      {
        text: "一、计算题\n1. 求总量。\n二、论述题\n1. 解释条件的作用。",
        loc: 1,
      },
    ],
  };
  c.files.push(file);
  const start = { ...exam, paper: "p" };
  await assert.rejects(runLab(c, start));
  file.hold = true;
  await runLab(c, start);
  assert.equal(c.lab.items.length, 2);
  await runLab(c, { op: "submit", answers: [["2"], ["我不确定"]] });
  assert(c.lab.results.every((r) => r.ok === null));
  assert.equal(c.mockLog[0].auto, 0);
  await runLab(c, { op: "mark", index: 1, value: "缺少边界条件" });
  assert.equal(c.mockLog[0].notes, 1);
  await runLab(c, { op: "leave" });
  await runLab(c, start);
  assert(c.lab.review);
});
test("未核对页面、预留来源和正在进行的练习不能进入课堂", async () => {
  const c = course();
  c.pages[0].unverified = true;
  await assert.rejects(runLab(c, exam));
  c.pages[0].unverified = false;
  c.files[0].hold = true;
  await assert.rejects(runLab(c, { op: "begin", id: 0 }));
  c.files[0].hold = false;
  c.lessons[0] = { stage: "practice" };
  c.active = 0;
  await assert.rejects(runLab(c, exam));
});
test("直接左递归追问不采用模型编造的式子；换题需结构等价", async () => {
  const text = "消除文法中的左递归。\nA→Aa|b";
  const info = await assess(text, "我把左递归分支删除了", () => false);
  assert(text.includes(info.quote) && info.probe.includes("空串"));
  const c = course(text);
  await runLab(c, exam);
  assert.equal(c.lab.items.length, 3);
  const answers = c.lab.items.map((q) => [
    q.answers[0].split("|").reverse().join("|"),
  ]);
  answers[0] = ["aA′"];
  await runLab(c, { op: "submit", answers });
  assert.equal(c.mockLog[0].passed, 2);
});
