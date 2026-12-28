import test from "node:test";
import assert from "node:assert/strict";
import { searchCourse } from "../src/retrieval.js";

const course = (...texts) => ({
  id: "fixture",
  version: 1,
  groups: [{}],
  files: [{ id: "f", role: "课件", name: "index.txt" }],
  pages: texts.map((text, id) => ({
    id,
    file: "f",
    loc: id + 1,
    on: true,
    text,
  })),
});
const find = (c, q, blocked = () => false) => searchCourse(c, q, blocked).hits;

test("多词英文保留词界，避免在单词中间扩展缩写", () => {
  const c = course(
    "内部电阻（IR）用于估计损耗。内部电阻越小越好。",
    "Direct current flows through a conductor.",
    "The structure of a crystal determines its properties.",
    "How can we form a circuit with two switches?",
  );
  const hits = find(
    c,
    "Which properties are determined by crystal structures?",
  );
  assert.equal(hits[0].id, 2);
  assert.ok(!find(c, "direct current").some((x) => x.id === 0));
  assert.ok(!find(c, "IR").some((x) => x.id === 1));
  assert.ok(find(c, "ir").some((x) => x.alias === "内部电阻"));
});

test("多义缩写、并列短语和跨页复核不引入额外别名", () => {
  const c = course(
    "电压放大器（AMP）可以放大输入信号。",
    "放大器模块（AMP）是另一种称谓。",
    "放大器模块内部有反馈。",
    "甲结构和乙结构（结构体）属于不同类型。",
  );
  assert.ok(find(c, "AMP").every((x) => !x.alias));
  assert.ok(find(c, "结构体").every((x) => !x.alias));
  c.pages[1].unverified = true;
  assert.ok(find(c, "AMP").some((x) => x.alias === "电压放大器"));
  c.pages[0].on = false;
  assert.deepEqual(find(c, "AMP"), []);
});

test("同页证据可互补，重复行不挤掉相关原页，截取长段时提示", () => {
  const c = course(
    "光学原理概论。光学原理简介。光学原理前言。光学原理练习。光学原理复习。",
    "光学与成像。透镜材料的色散与折射率有关。",
    "光学原理和成像是本节主题。" + "余".repeat(12100),
  );
  const result = searchCourse(c, "光学原理怎样解释透镜色散", () => false);
  assert.ok(result.truncated);
  assert.ok(result.hits.slice(0, 3).some((x) => x.id === 1));
  assert.ok(find(c, "光 学 原 理").every((x, i) => i > 0 || x.exact));
  assert.ok(
    find(c, "光学", (s) => s === "光学原理概论").every(
      (x) => x.quote !== "光学原理概论",
    ),
  );
});

test("同页跨行引文逐字保留，句号、敏感字段与隔离片段阻止扩展", () => {
  const c = course(
    "前一句。几何体的体积公式由底面\n面积乘以高度。后一段不相关描述。",
    "联立求解需要先消元\n参考答案：不可扩展",
    "室温下的弹性常数\n隔离片段样本结束",
  );
  const q = find(c, "体积公式")[0].quote;
  assert.equal(q, "几何体的体积公式由底面\n面积乘以高度");
  assert(c.pages[0].text.includes(q));
  assert.equal(find(c, "联立求解")[0].quote, "联立求解需要先消元");
  assert.equal(
    find(c, "弹性常数", (s) => s === "隔离片段样本结束")[0].quote,
    "室温下的弹性常数",
  );
});

test("完整提问优先返回定义、分类和相邻的原因，所有引文都来自原段", () => {
  const c = course(
    ...Array(9)
      .fill(0)
      .map((_, i) => "异步通信的示例 " + i + "，本节讨论通信协议的定义。"),
    "异步通信：字符不必共享同一时钟。接收端依靠起始位建立同步。",
    "按传输方向划分，通信分为单工、半双工和全双工三类。",
    "载荷增加使传输时延升高。因此传输效率发生变化。",
  );
  for (const [q, k] of [
    ["异步通信是如何定义的", 9],
    ["传输方向的分类有哪些", 10],
    ["传输效率为何发生变化", 11],
  ]) {
    const hits = find(c, q);
    assert.equal(hits[0].id, k);
    for (const hit of hits) {
      assert(
        hit.quote.length <= 240 && c.pages[hit.id].text.includes(hit.quote),
      );
      assert(!("start" in hit));
    }
    if (k === 11) assert.match(hits[0].quote, /载荷增加/);
  }
});
test("跨句补全不得熔接两个段落、引入隔离题或回显换行后的答案", () => {
  const c = course(
    "甲类信号会衰减。乙类信号为受限片段。",
    "甲类信号会衰减。\n\n因此乙类信号在另一自然段。",
    "甲类信号会衰减。正确 答案：\n孤立的隐藏结论。\n下一段普通说明内容。",
    "答案：\n孤立的隐藏结论。",
  );
  const hits = find(
    c,
    "甲类和乙类信号会怎样衰减",
    (s) => s === "乙类信号为受限片段",
  );
  for (const hit of hits) {
    assert.doesNotMatch(hit.quote, /受限片段|正确 答案|隐藏结论/);
    assert(!hit.quote.includes("\n\n"));
  }
  assert.equal(find(c, "孤立的隐藏结论").length, 0);
  assert(find(c, "下一段普通说明").some((h) => h.id === 2));
});

test("重复引文保留其他可见出处，预留、OCR 待核与不同内容不可混入", () => {
  const line = "分频寄存器改变输入时钟的分频系数";
  const c = course(
    ...Array.from({ length: 6 }, (_, i) => "第" + i + "个例子。" + line + "。"),
    line + "的计算方法。",
  );
  c.pages[2].on = false;
  c.pages[3].unverified = true;
  c.files.push({ id: "hidden", hold: true, role: "课件" });
  c.pages[4].file = "hidden";
  const list = find(c, "分频寄存器");
  const first = list.find((x) => x.quote === line);
  assert.deepEqual(first.also, [1, 5]);
  assert.equal(list.filter((x) => x.quote === line).length, 1);
  c.pages[1].on = false;
  assert.deepEqual(
    find(c, "分频寄存器").find((x) => x.quote === line).also,
    [5],
  );
});
test("英文相邻词、连字符断行和具体文件名优先，长表格保留文件说明", () => {
  const c = course(
    "What are the main advantages of the circuit? Gain is high.",
    "Transistor mixer\nAdv. low noise, high gain",
    "Medium-term frequency stability within one day.",
    "S hort - term frequency stability within one hour.",
    "驱动文件功能代号 ".repeat(50) +
      "\nio_table.h\n声明接口\nio_table.c\n串口初始化流程\n" +
      "其他接口模块 ".repeat(40),
  );
  assert.equal(
    find(c, "What advantages does the transistor mixer provide?")[0].id,
    1,
  );
  assert.equal(find(c, "short term frequency stability")[0].id, 3);
  const result = find(c, "io_table.c 文件的功能是什么")[0];
  assert.match(result.quote, /io_table\.c\n串口初始化流程/);
  assert(c.pages[result.id].text.includes(result.quote));
});
