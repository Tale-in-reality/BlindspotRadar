import test from "node:test";
import assert from "node:assert/strict";
import { importReport } from "../src/scope.js";
import { rebuild } from "../src/intake.js";
import { analyze } from "../src/topics.js";

function fixture() {
  return {
    files: [
      {
        id: "a",
        name: "课件.pdf",
        results: [
          { loc: "页1", text: "第1章 欧姆定律" },
          { loc: "页2", text: "第2章 Cache 直接映射", ocr: true },
          { loc: "页3", text: "第3章 □□ 乱码" },
          { loc: "页4", text: "" },
          { loc: "页5", text: "第4章 不应进入", error: "解析失败" },
        ],
      },
    ],
    scope: "",
    history: [],
    groups: [{}],
    lessons: {},
  };
}
test("逐文件区分重复、失败、部分成功和成功，解释空白与校对状态", () => {
  const [f] = fixture().files;
  assert.equal(importReport(f).status, "部分成功");
  assert.match(importReport(f).reason, /1 处无可读文字；3 处待校对/);
  assert.equal(
    importReport({ ...f, failed: true, warnings: ["读取失败"] }).status,
    "失败",
  );
  assert.equal(importReport({ ...f, duplicate: true }).status, "重复");
  assert.equal(
    importReport({ ...f, results: f.results.slice(0, 1) }).status,
    "成功",
  );
});
test("未校对的各类资料不入导读、统计或训练，原地核对后恢复且只读不算掌握", () => {
  const c = fixture();
  rebuild(c);
  assert.equal(c.pages.filter((p) => p.on).length, 1);
  assert.doesNotMatch(JSON.stringify(c.groups), /Cache|乱码|不应进入/);
  assert.equal(analyze(c).length, 1);
  c.files[0].results[1].checked = true;
  rebuild(c);
  assert.equal(analyze(c).length, 2);
  assert.equal(analyze(c).find((t) => t.method === "cache").state, "未验证");
  c.lessons[1] = { openedAt: Date.now() };
  const t = analyze(c).find((t) => t.method === "cache");
  assert.equal(t.state, "已接触");
  assert.equal(t.passed, 0);
  assert.equal(t.attempts, 0);
});
