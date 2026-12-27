import test from "node:test";
import assert from "node:assert/strict";
import { chapters, editChapterRange } from "../src/scope.js";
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

const file = () => ({
  name: "课件",
  id: "f",
  results: ["第2章 主题", "内容甲", "内容乙", "内容丙"].map((text, i) => ({
    text,
    loc: "页" + i,
  })),
});
const batch = { op: "chapterRange", index: 1, end: 2, value: 4 };
test("连续校准不串章，保留 OCR 门禁，撤销恢复原推断", () => {
  const f = file();
  f.results[2].ocr = true;
  const before = chapters([f], "第4章");
  editChapterRange(f, batch);
  const pages = chapters([f], "第4章");
  assert.deepEqual(
    pages.map((p) => p.ch),
    [2, 4, 4, 2],
  );
  assert.deepEqual(
    pages.map((p) => p.on),
    [false, true, false, false],
  );
  assert.throws(() => editChapterRange(f, batch));
  editChapterRange(f, { op: "undoRange" });
  assert.deepEqual(chapters([f], "第4章"), before);
});
test("区间拒绝越界、隔离、整份手改，按逆序撤销", () => {
  const f = file();
  for (const fields of [
    { end: 4 },
    { index: -1 },
    { value: 0 },
    { value: 1000 },
    { index: 3 },
  ])
    assert.throws(() => editChapterRange(f, { ...batch, ...fields }));
  for (const fields of [{ hold: true }, { overlap: true }, { chapter: 2 }])
    assert.throws(() => editChapterRange({ ...f, ...fields }, batch));
  editChapterRange(f, batch);
  editChapterRange(f, { ...batch, index: 3, end: 3, value: 6 });
  editChapterRange(f, { op: "undoRange" });
  assert.equal(f.results[2].manualChapter, 4);
  assert.equal(f.results[3].manualChapter, undefined);
});
