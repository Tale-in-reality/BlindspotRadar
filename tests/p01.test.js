import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rankSources, webStudy } from "../src/web-study.js";
import { startMeter, reserve, usage } from "../src/meter.js";
import { initProvider, configure } from "../src/provider.js";
import { ask } from "../src/model.js";
import { syllabus, writeSection } from "../src/reader.js";
import { searchCourse } from "../src/retrieval.js";
import { teach, tutorView } from "../src/tutor-session.js";
const dir = () => mkdtempSync(join(tmpdir(), "course-"));
const item = (site, date) => ({
  title: "实验课程",
  url: "https://" + site + "/",
  score: 2,
  date,
  summary: "实验课程" + site,
  content:
    site === "b.org"
      ? "实验课程应先熟悉仪器的操作方法和注意事项，确保所有测量结果都注明单位和精度。"
      : site === "c.org"
        ? "实验课程记录包括原始数据表、结果的不确定度估算，还需给出对照组和误差分析。"
        : "实验课程" +
          site +
          "的学习目标包括理解抽象思想、推理过程并且通过独立练习应用方法。",
});
test("时效过滤、日期异常、同站去重及静态资料保留", () => {
  const rows = [
    item("x.a.edu", "2026-03-18"),
    item("y.a.edu", "2026-03-10"),
    item("b.org", null),
    item("c.org", "2025-01-01"),
    item("d.cn", "2026-05-01"),
    item("e.net", "2026-02-30"),
  ];
  const now = Date.parse("2026-04-01");
  assert.equal(rankSources(rows, "实验课程", false, now).hits.length, 3);
  assert.deepEqual(
    rankSources(rows, "实验课程最新版本", false, now).hits.map((x) => x.site),
    ["a.edu"],
  );
});
test("预算并发预留、失败释放、重启保留", () => {
  const path = dir();
  startMeter(path);
  const finish = reserve("search", {}, 0.005);
  assert.throws(() => reserve("search", {}, 0.005));
  finish(null, true);
  reserve("search", {}, 0.005)();
  startMeter(path);
  assert.equal(usage().searches, 1);
  assert.throws(() => reserve("search", {}, 0.005));
});
test("自动分配仅显式启用，伪造网页引文不发布", async (t) => {
  const d = dir();
  initProvider(d, join(d, "missing"));
  configure({
    provider: "deepseek",
    model: "deepseek-flash",
    auto: true,
    key: "sk-" + "x".repeat(25),
  });
  const models = [];
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    const b = JSON.parse(opts.body);
    if (url.endsWith("search"))
      return Response.json({
        results: [
          item("a.edu", null),
          { ...item("b.org", null), rerank_score: 2 },
        ],
      });
    models.push(b.model);
    return Response.json({
      choices: [
        {
          message: {
            content: JSON.stringify({
              verdict: "agree",
              lesson: "结论",
              boundary: "条件",
              quote1: "完全无依据的第一段虚构文字",
              quote2: "完全无依据的第二段虚构文字",
            }),
          },
        },
      ],
      usage: { prompt_tokens: 120, completion_tokens: 50 },
    });
  });
  await ask("讲题", "", {}, 900, true);
  const r = await webStudy("实验课程", false, true);
  assert.equal(r.lesson, undefined);
  assert.equal(usage().input, 240);
  assert.deepEqual(models, ["deepseek-v4-pro", "deepseek-flash"]);
});
const fixture = (text) => ({
  groups: [{}],
  files: [{ id: "f", role: "教材", name: "资料.txt" }],
  lessons: {},
  pages: [{ id: 0, file: "f", loc: 1, text, ch: 1, on: true }],
});
const allow = () => false;
test("多块摘要独立保存、恢复、末段参与整合", async (t) => {
  const d = dir();
  initProvider(d, join(d, "missing"));
  configure({ provider: "ollama", port: 11434, model: "demo" });
  let c = fixture("原文教学概念。".repeat(370) + "末段限定");
  const messages = [];
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    const text = JSON.parse(opts.body).messages[1].content;
    messages.push(text);
    const result =
      messages.length < 3
        ? { summary: text.slice(-12), quote: text.slice(0, 14) }
        : Object.fromEntries(
            ["goal", "basics", "steps", "example", "pitfall", "recall"].map(
              (k) => [k, "举例说明概念"],
            ),
          );
    return Response.json({ message: { content: JSON.stringify(result) } });
  });
  const part = () => syllabus(c, allow).chapters[0].sections[0];
  await writeSection(c, part().key, allow, true);
  c = structuredClone(c);
  assert.equal(part().done, 1);
  await writeSection(c, part().key, allow, true);
  await writeSection(c, part().key, allow, true);
  assert.match(messages[2], /末段限定/);
  assert.ok(part().lesson.deep);
});
test("本课显式别名能带出另一种表述；错项优先复测", async () => {
  const c = fixture(
    "数据转换器又称转换器。转换器能够对数值进行精确变换。线性变换保持基本几何性质。",
  );
  assert.ok(searchCourse(c, "数据转换器", allow).hits.some((r) => r.alias));
  const run = (action, b = {}) => teach(c, { id: 0, action, ...b });
  await run("compound");
  const view = () => tutorView(c, allow)[0].exercises.at(-1);
  await run("checkVariation", {
    key: view().key,
    answers: view().fields.map(() => "错"),
  });
  const first = view().answers[0];
  await run("followTask");
  assert.equal(view().kind, "gap");
  await run("checkVariation", { key: view().key, answer: first });
  assert.ok(view().submission.match);
});
