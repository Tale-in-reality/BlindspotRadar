import test from "node:test";
import assert from "node:assert/strict";
import { pageLinks } from "../src/word-links.js";
import { checkVisual, sameVisual } from "../src/visual-check.js";
test("Word 跨页双向跳转，重复、隔离、未校对或不匹配时不猜页", () => {
  const w = {
    name: "原文.docx",
    kind: "docx",
    id: "w",
    results: [{ loc: "段1", text: "abcd efghij" }],
  };
  const p = {
    name: "原文.docx.pdf",
    kind: "pdf",
    id: "p",
    results: [{ text: "012abcd" }, { text: "efghij" }],
  };
  const files = [w, p];
  assert.deepEqual(
    pageLinks(files, w)[0].map((x) => x.part),
    [0, 1],
  );
  assert.deepEqual(
    pageLinks(files, p).map((x) => x[0].part),
    [0, 0],
  );
  assert.equal(pageLinks([...files, p], w), undefined);
  for (const patch of [{ hold: true }, { layout: true }, { overlap: true }])
    assert.equal(pageLinks([w, { ...p, ...patch }], w), undefined);
  p.results[1].ocr = true;
  assert.deepEqual(pageLinks(files, w), [[]]);
  p.results[1].checked = true;
  assert.equal(pageLinks(files, w)[0].length, 2);
  p.results.push({ text: "abcdefghij" });
  assert.deepEqual(pageLinks(files, w), [[]]);
  p.results.pop();
  w.results.push(w.results[0]);
  assert.deepEqual(pageLinks(files, w), [[], []]);
});
test("结构校验与真值核对分离，箭头反向不算正确", () => {
  const g = {
    nodes: ["a", "b"],
    edges: [{ from: "a", to: "b", label: "x" }],
    initial: "a",
    final: ["b"],
  };
  assert.deepEqual(checkVisual("graph", JSON.stringify(g)).issues, []);
  assert.equal(
    sameVisual("graph", g, {
      ...g,
      edges: [{ from: "b", to: "a", label: "x" }],
    }),
    false,
  );
  assert.ok(
    checkVisual("graph", JSON.stringify({ ...g, nodes: ["a"] })).issues.length,
  );
});
test("树环、缺列、截断公式和非法 JSON 必须复核", () => {
  for (const [task, data] of [
    [
      "tree",
      {
        root: "r",
        nodes: ["r", "a", "b"],
        edges: [
          { from: "a", to: "b" },
          { from: "b", to: "a" },
        ],
      },
    ],
    ["table", { rows: [["a"], ["b", "c"]] }],
    ["formula", { latex: "x^{2", symbols: ["x"] }],
  ]) {
    assert.ok(checkVisual(task, JSON.stringify(data)).issues.length);
  }
  assert.ok(checkVisual("formula", "{").issues.length);
});

test("视觉模型复读示例或只转录一行时标疑", () => {
  const input = JSON.stringify({ latex: "A \\to X", symbols: ["关键符号"] });
  const { issues } = checkVisual("formula", input, "A→X\nB→Y");
  assert.ok(issues.some((x) => x.includes("占位")));
  assert.ok(issues.some((x) => x.includes("漏行")));
  assert.deepEqual(
    checkVisual(
      "formula",
      JSON.stringify({
        latex: "A \\to X\nB \\rightarrow Y",
        symbols: ["X", "Y"],
      }),
      "A→X\nB→Y",
    ).issues,
    [],
  );
});
