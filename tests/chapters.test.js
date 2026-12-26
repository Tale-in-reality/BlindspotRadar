import test from "node:test";
import assert from "node:assert/strict";
import { chapters } from "../src/scope.js";
const source = (id, text, extra = {}) => ({
  id,
  name: id + ".txt",
  role: "课件",
  results: [{ text, loc: "页1" }],
  ...extra,
});
test("同一考法只给候选，按资料去重，不跨文件继承，冲突不强配", () => {
  const f = [
    source("a", "Chapter 3 NFA 转 DFA"),
    source("b", "第4章 NFA 转 DFA"),
    source("c", "NFA 转 DFA"),
    source("d", "其他资料"),
  ];
  const ps = chapters(f, "第3章");
  assert.deepEqual(ps[2].chapterHint, [
    { ch: 3, count: 1 },
    { ch: 4, count: 1 },
  ]);
  assert.equal(ps[2].ch, null);
  assert.equal(ps[2].on, false);
  assert.equal(ps[3].chapterHint, undefined);
});
test("排除预留、重合、未确认 OCR 与重复，人工章节优先", () => {
  const f = [
    source("a", "第3章 NFA 转 DFA", { hold: true }),
    source("b", "第4章 NFA 转 DFA", { overlap: true }),
    source("c", "NFA 转 DFA"),
    source("d", "第2章 NFA 转 DFA", { duplicate: true }),
  ];
  f.push(source("e", "第5章 NFA 转 DFA"));
  f[4].results[0].ocr = true;
  assert.equal(chapters(f, "")[2].chapterHint, undefined);
  f[2].chapter = 7;
  assert.equal(chapters(f, "")[2].ch, 7);
});
