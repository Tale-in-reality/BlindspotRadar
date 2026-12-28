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

test("两份独立、无冲突的章号加具体题型才自动归类，仍遵守范围", () => {
  const refs = [
    source("a", "第6章 LL(1) 预测分析表"),
    source("b", "Chapter 6 LL(1) 文法"),
  ];
  const q = source("q", "请构造这个文法的 LL(1) 分析表");
  const last = (scope, files = refs) => chapters([...files, q], scope).at(-1);
  const hit = last("第6章");
  assert.equal(hit.ch, 6);
  assert.deepEqual(hit.chapterAuto, { method: "ll", count: 2 });
  assert.equal(hit.on, true);
  assert.equal(last("不考第6章").on, false);
  assert.equal(last("只考6.1").on, false);
  assert.equal(last("只考第3章").on, false);
  assert.equal(last("第6章", [refs[0], refs[0]]).ch, null);
  assert.equal(last("", [...refs, source("c", "第5章 LL(1) 文法")]).ch, null);
  assert.equal(last("", [refs[0], { ...refs[1], hold: true }]).ch, null);
  q.results[0].ocr = true;
  assert.equal(last("").ch, null);
  q.results[0].checked = true;
  editChapterRange(q, { op: "chapterRange", index: 0, end: 0, value: 2 });
  assert.equal(last("").ch, 2);
  editChapterRange(q, { op: "undoRange" });
  assert.equal(last("").ch, 6);
});

test("混合题、课程目录和单独术语不强配；同一课程的不同考法独立投票", () => {
  const refs = [
    source("a", "第3章 NFA 确定化为 DFA"),
    source("b", "第3章 NFA 转 DFA"),
  ];
  const page = (t) => chapters([...refs, source("test", t)], "").at(-1);
  assert.equal(page("请将下面的 NFA 确定化为 DFA").ch, 3);
  for (const t of [
    "目录 NFA 确定化为 DFA",
    "NFA 确定化和 LL(1) 文法",
    "NFA 转 DFA",
  ])
    assert.equal(page(t).ch, null);
});
test("同包图片和 Word 固定版副本不是两份独立依据", () => {
  const q = source("q", "判断该文法是否是 LL(1) 文法");
  const a = source("a", "第4章 LL(1) 分析表");
  const b = source("b", "第4章 LL(1) 文法");
  for (const refs of [
    [a, { ...b, packetId: "a" }],
    [
      { ...a, name: "讲义.docx" },
      { ...b, name: "讲义.docx.pdf" },
    ],
  ]) {
    const p = chapters([...refs, q], "第4章").at(-1);
    assert.equal(p.ch, null);
    assert.deepEqual(p.chapterHint, [{ ch: 4, count: 1 }]);
  }
});

test("公式、回顾段、目录及待核标题不能给后页改章", () => {
  const f = source("one", "第7章 变换域分析");
  const snippets = [
    "0.5 1 0.5",
    "4.166 10 0.0017",
    "3.3 V 供电",
    "第4章已经学习了其他方法",
    "第五章介绍了求解办法",
    "目录\n第2章 消元法\n第3章 选元法",
    "第8章 未核原文",
    "后续内容",
  ];
  snippets.forEach((text, i) =>
    f.results.push({ text, loc: "页" + (i + 2), ocr: i === 6 }),
  );
  const result = chapters([f], "第7章");
  assert(result.filter((p) => !p.unverified).every((p) => p.ch === 7 && p.on));
  assert.equal(result.at(-2).on, false);
  assert.equal(result.at(-1).ch, 7);
  f.results.at(-2).checked = true;
  assert.equal(chapters([f], "").at(-1).ch, 8);
  const conflict = chapters([source("第2章", "第3章 案例")], "不考第3章")[0];
  assert.deepEqual(conflict.chapterConflict, { file: 2, body: 3 });
  assert.equal(conflict.reason, "明确排除");
});
test("相同正文、互转和副本文件只给一票，独立来源不受顺序影响", () => {
  const a = source("实验讲义", "第6章 LL(1) 文法");
  const b = source("实验讲义-副本", "第6章 LL(1) 分析表");
  const d = source("不同名", a.results[0].text);
  const q = source("其他", "求 LL(1) 预测分析表");
  for (const files of [
    [a, b, d],
    [d, b, a],
  ]) {
    const p = chapters([...files, q], "第6章").at(-1);
    assert.deepEqual(p.chapterHint, [{ ch: 6, count: 1 }]);
    assert.equal(p.ch, null);
    assert.equal(p.on, false);
  }
});
test("课程内独有的重合短语仅建议，引用两处；冲突、校对、重复和预留不参与", () => {
  const a = source("甲", "第5章 自适应滤波概述");
  const b = source("乙", "第5章 设计自适应滤波电路");
  const q = source("摘录", "自适应滤波");
  const check = (...refs) => chapters([...refs, q], "只考第5章").at(-1);
  let p = check(a, b);
  assert.equal(p.ch, null);
  assert.equal(p.on, false);
  assert.equal(p.chapterSuggestion[0].ch, 5);
  assert.deepEqual(
    p.chapterSuggestion[0].refs.map((r) => r.file),
    ["甲", "乙"],
  );
  for (const extra of [
    { duplicate: true },
    { hold: true },
    { overlap: true },
    { failed: true },
    { role: "试卷" },
    { name: "甲.txt" },
    { results: [{ text: b.results[0].text, ocr: true }] },
  ])
    assert.equal(check(a, { ...b, ...extra }).chapterSuggestion, undefined);
  assert.equal(
    check(a, b, source("其他", "第3章 自适应滤波")).chapterSuggestion,
    undefined,
  );
  editChapterRange(q, { op: "chapterRange", index: 0, end: 0, value: 3 });
  assert.equal(check(a, b).ch, 3);
  assert.equal(check(a, b).chapterSuggestion, undefined);
  editChapterRange(q, { op: "undoRange" });
  assert.equal(check(a, b).chapterSuggestion[0].ch, 5);
});
