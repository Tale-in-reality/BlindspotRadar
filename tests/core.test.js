import { test } from "node:test";
import assert from "node:assert/strict";
import { parse } from "../src/parse.js";
import { chapters, rules } from "../src/scope.js";
import { local, grade, guide } from "../src/learn.js";
import { fixtures } from "./samples.js";
import CFB from "cfb";
const fs = await fixtures();
test("pptx: native slide locations and Chinese", async () => {
  let r = await parse("a.pptx", fs["课程课件.pptx"]);
  assert.equal(r.results.length, 2);
  assert.match(r.results[0].text, /第3章 Cache 直接映射/);
  assert.equal(r.results[1].loc, "幻灯片 2");
});
test("docx: paragraphs", async () => {
  let r = await parse("a.docx", fs["复习资料.docx"]);
  assert.equal(r.results.length, 2);
  assert.match(r.results[1].text, /阶码/);
});
test("pdf: preserve location and flag unreadable page", async () => {
  let r = await parse("a.pdf", fs["教材.pdf"]);
  assert.match(r.results[0].text, /Memory/);
  assert.match(r.warnings[0], /第 2 页/);
});
test("binary ppt container: Unicode slide text", async () => {
  function rec(type, data, flag = 0) {
    let b = Buffer.alloc(8);
    b.writeUInt16LE(flag);
    b.writeUInt16LE(type, 2);
    b.writeUInt32LE(data.length, 4);
    return Buffer.concat([b, data]);
  }
  let f = CFB.utils.cfb_new();
  CFB.utils.cfb_add(
    f,
    "PowerPoint Document",
    rec(1006, rec(4000, Buffer.from("第3章 测试", "utf16le")), 15),
  );
  assert.equal(
    (await parse("a.ppt", CFB.write(f, { type: "buffer" }))).results[0].text,
    "第3章 测试",
  );
});
test("scope: range, keyword and whole chapter exclusions", () => {
  const pages = chapters(
    [
      {
        name: "课件",
        id: 0,
        results: [
          {
            loc: "1",
            text: "第一章 数据\n第4章 浮点数运算\n第5章 测试\n第七章 无关\n第8章 数据",
          },
        ],
      },
    ],
    "第1～6章、第8章，第4章不考浮点数，第五章不考",
  );
  assert.deepEqual(
    pages.map((p) => p.on),
    [true, false, false, false, true],
  );
  assert.equal(guide(pages.filter((p) => p.on)).length, 2);
  assert.throws(() => rules("第9-1章"));
});
test("reject corrupt documents and unknown formats", async () => {
  for (let ext of ["ppt", "pptx", "doc", "docx", "pdf", "exe"])
    await assert.rejects(parse("x." + ext, Buffer.from("x")));
});
test("cache: step correction, new numbers and independent correct answer", () => {
  let l = local({ text: "Cache 直接映射" }),
    [q, next] = l.questions;
  assert.deepEqual(
    grade(q, ["12", "10", "8"]).map((e) => e.name),
    ["块内偏移位"],
  );
  assert.deepEqual(grade(next, ["12", "7", "6"]), []);
  assert.notEqual(q.prompt, next.prompt);
  assert.throws(() => grade(q, []));
});
test("stack and general material", () => {
  assert.equal(
    local({ text: "栈是后进先出的结构" }).questions[0].answers[0],
    "F",
  );
  let x = local({
    text: "机会成本是为了得到某种东西所放弃的其他选择中价值最高的一项。需求曲线反映了价格与需求数量之间的关系。",
  });
  assert.ok(x.questions.length >= 2);
  assert.equal(local({ text: "目录" }), null);
});
