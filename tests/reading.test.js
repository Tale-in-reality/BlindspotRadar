import test from "node:test";
import assert from "node:assert/strict";
import { definitions, readingNotes } from "../src/reading.js";
import { rebuild } from "../src/intake.js";
import { methodSources, paperEvidence } from "../src/papers.js";
import { manual } from "../src/manual.js";
import { detect } from "../src/methods.js";

function file(id, name, lines, extra = {}) {
  return {
    id,
    name,
    results: lines.map((text, i) => ({ text, loc: "段 " + (i + 1) })),
    ...extra,
  };
}
function course(files) {
  const c = { files, lessons: {}, history: [], scope: "", groups: [{}] };
  rebuild(c);
  return c;
}
test("明确释义支持前后两种记法，疑问、否定和仅出现符号不构成定义", () => {
  assert.deepEqual(
    definitions(
      "第3章 用 λ 表示空串，输入结束符记为 $。传感器是指将被测量转换为信号的器件。λ 是否表示空串？λ 不表示空串。费用 $20。",
    ).map((x) => [x.term, x.meaning]),
    [
      ["λ", "空串"],
      ["$", "输入结束符"],
      ["传感器", "将被测量转换为信号的器件"],
    ],
  );
});
test("符号优先取课件并列冲突，合并短段仍定位到原段，校对、改范围和隔离后重算", () => {
  const c = course([
    file("1", "作业.txt", ["第2章 求 FIRST 和 FOLLOW 集，λ 的意义见课件。"]),
    file("2", "教材.txt", ["第2章 λ 表示到达率。"]),
    file("3", "配套课件.txt", [
      "第2章 文法约定",
      "λ 表示空串。输入结束符记为 $。",
    ]),
    file("4", "课件.txt", ["第3章 λ 表示波长。"]),
    file("5", "另一份课件.txt", ["第2章 λ 表示预留秘密。"], { hold: true }),
    file("6", "参考答案.txt", ["第2章 λ 表示答案。"]),
    file("7", "单独课件.txt", ["第2章 λ 表示疑似乱码□□。"]),
  ]);
  const notes = () => readingNotes(c, c.pages[0], "first");
  const [n, end] = notes();
  assert.equal(n.conflict, true);
  assert.equal(n.term, "λ");
  assert.deepEqual(
    n.refs.map((x) => x.meaning),
    ["空串", "到达率"],
  );
  assert.equal(n.refs[0].part, 1);
  assert.equal(n.refs[0].loc, "段 2");
  assert.equal(end.refs[0].local, "#");
  c.pages[n.refs[1].id].on = false;
  assert(!notes()[0].conflict);
  c.files[2].hold = true;
  rebuild(c);
  assert.deepEqual(notes(), []);
});
test("非模板术语回查本章，未标章号时不跨文件，原文修订不沿用旧解释", () => {
  const c = course([
    file("a", "讲义.txt", ["第4章 设计传感器电路。"]),
    file("b", "教材.txt", ["第4章 传感器是指将物理量转换成信号的器件。"]),
  ]);
  const notes = () => readingNotes(c, c.pages[0], "recall");
  assert.equal(notes()[0].term, "传感器");
  c.files[1].results[0].text = "第4章 执行器是指完成动作的装置。";
  rebuild(c);
  assert.deepEqual(notes(), []);
  c.pages[0].ch = c.pages[1].ch = null;
  c.pages[0].text = "执行器";
  assert.deepEqual(notes(), []);
});
test("方法反查题号、子问和卷序，手册不包含原始试题、姓名和预留题", () => {
  const c = course([
    file("a", "2025年试卷.txt", [
      "第3章 综合题\n1.（10分）PRIVATE_BODY\n（1）欧姆定律求电压\n（2）计算串联电阻的电流",
    ]),
    file("b", "2024年试卷.txt", ["第3章 2. 用欧姆定律求电压"]),
    file("c", "2023年试卷.txt", ["第3章 3. 用欧姆定律求电流"], { hold: true }),
  ]);
  const idx = methodSources(paperEvidence(c));
  assert.equal(idx.get("ohm").length, 2);
  assert.match(idx.get("series")[0].label, /2025 年 · 第 1 题（2）/);
  const md = manual(c).markdown;
  assert.match(md, /卷 1 · 2025 年 · 第 1 题（1）/);
  assert.match(md, /卷 2 · 2024 年 · 第 2 题/);
  assert.doesNotMatch(md, /2023|PRIVATE_|求电压|试卷.txt/);
});
test("识别其他问法，不给缺少条件、多打印机或反方向任务套题", () => {
  assert.equal(detect("一台打印机 FCFS 调度，求等待时间"), "spool");
  assert.equal(detect("将非确定有限自动机化为确定有限自动机"), "nfa");
  for (const text of [
    "DFA 转为 NFA",
    "只求 DFA 最小化，不涉及 NFA",
    "SPOOLing 两台打印机",
    "缺少条件，求 Cache 命中率",
    "NFA 确定化除外",
  ])
    assert.equal(detect(text), null, text);
});
