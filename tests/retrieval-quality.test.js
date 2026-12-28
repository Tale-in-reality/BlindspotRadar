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

test("同页跨行引文逐字保留，句号、敏感字段与隔离片段阻止扩展",()=>{
 const c=course("前一句。几何体的体积公式由底面\n面积乘以高度。后一段不相关描述。",
   "联立求解需要先消元\n参考答案：不可扩展",
   "室温下的弹性常数\n隔离片段样本结束");
 const q=find(c,"体积公式")[0].quote;
 assert.equal(q,"几何体的体积公式由底面\n面积乘以高度");
 assert(c.pages[0].text.includes(q));
 assert.equal(find(c,"联立求解")[0].quote,"联立求解需要先消元");
 assert.equal(find(c,"弹性常数",s=>s==="隔离片段样本结束")[0].quote,"室温下的弹性常数");
});
