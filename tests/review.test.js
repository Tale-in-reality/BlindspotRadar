import test from "node:test";
import assert from "node:assert/strict";
import { rebuild } from "../src/intake.js";
import { homework, linkAnswer } from "../src/homework.js";
import { reviewQueue } from "../src/review.js";
import { invalidPool } from "../src/questions.js";
import { local } from "../src/learn.js";
import { materialFor } from "../src/training.js";

function file(id, name, text, other = {}) {
  return {
    id,
    name,
    bundle: "示例",
    results: [{ text, loc: "页1", ...other }],
  };
}
function fixture() {
  const c = {
    files: [
      file("a", "作业.txt", "1. 欧姆定律求电压"),
      file("b", "答案.txt", "1. 2 V"),
    ],
    groups: [{}],
    scope: "",
    history: [],
    lessons: {},
  };
  rebuild(c);
  return c;
}
const queue = (c) => reviewQueue(c, homework(c));
test("确认、重启、新冲突与解除关联；参考答案不会写入模板评分键", () => {
  let c = fixture();
  const [q] = homework(c);
  const pool = materialFor(c.pages[0], c).questions;
  linkAnswer(c, q.id, q.candidates[0].id);
  c = JSON.parse(JSON.stringify(c));
  assert.deepEqual(queue(c), []);
  c.files.push(file("c", "补充答案.txt", "1. 4 V"));
  rebuild(c);
  assert.equal(queue(c)[0].reason, "来源已变化");
  assert.equal(homework(c)[0].confirmed, undefined);
  linkAnswer(c, q.id, q.candidates[0].id);
  assert.equal(queue(c).length, 0);
  assert.deepEqual(materialFor(c.pages[0], c).questions, pool);
  linkAnswer(c, q.id, null);
  assert.equal(queue(c)[0].reason, "已解绑");
  assert.equal(c.history.length, 0);
});
test("候选 OCR 未校对时拒绝确认，恢复相同文字但修订版本不同时也要复核", () => {
  const c = fixture();
  const row = c.files[1].results[0];
  row.ocr = true;
  const [q] = homework(c);
  assert.throws(() => linkAnswer(c, q.id, q.candidates[0].id), /校对/);
  assert.equal(queue(c)[0].kind, "原文校对");
  row.checked = true;
  linkAnswer(c, q.id, q.candidates[0].id);
  row.revisions = [{ text: "3 V" }];
  assert.equal(queue(c)[0].reason, "来源已变化");
});
test("乱码、缺图、选区和空白源归入复核，预留及副本不可见，撤销校对恢复隔离", () => {
  const c = fixture();
  c.files.push(
    file("p", "试卷.txt", "第3章 缺字□□"),
    file("e", "试卷空页.pdf", ""),
  );
  c.files.push({
    ...file("s", "SECRET试卷.txt", "SECRET", { ocr: true }),
    bundle: "独立预留",
    hold: true,
  });
  c.files.push({ ...file("d", "SECRET副本.txt", "SECRET"), duplicate: true });
  const row = c.files[0].results[0];
  row.question = {
    stem: row.text,
    options: [],
    partial: true,
    missing: ["image"],
  };
  rebuild(c);
  assert(!c.pages.find((p) => p.file === "a").on);
  assert.equal(queue(c).filter((r) => r.kind === "原文校对").length, 3);
  assert.doesNotMatch(JSON.stringify(queue(c)), /SECRET/);
  row.checked = true;
  rebuild(c);
  assert(c.pages.find((p) => p.file === "a").on);
  row.checked = false;
  rebuild(c);
  assert(!c.pages.find((p) => p.file === "a").on);
});
test("无效练习、同题异答、题库摘录失效只列位置和原因", () => {
  const c = fixture();
  const l = (c.lessons[0] = local(c.pages[0]));
  assert.equal(invalidPool(l), null);
  l.questions.push({ ...l.questions[0], answers: ["PRIVATE_MARK"] });
  assert.match(invalidPool(l), /不同答案/);
  const entries = reviewQueue(c, homework(c), [
    { type: "题目", stale: true, file: "a", index: 0 },
  ]);
  assert(entries.some((x) => x.kind === "练习校验"));
  assert(entries.some((x) => x.reason.includes("重新摘录")));
  assert(!JSON.stringify(entries).includes("PRIVATE_MARK"));
  l.questions[0].steps = [];
  assert.match(invalidPool(l), /不完整/);
});
