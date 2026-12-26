import test from "node:test";
import assert from "node:assert/strict";
import { analyze } from "../src/topics.js";
import { schedule } from "../src/planner.js";
import { chapters } from "../src/scope.js";
function sample(scope = "", base = true) {
  const files = [
    "第2章 构造 LL(1) 预测分析表",
    ...(base ? ["第1章 求 FIRST 与 FOLLOW 集"] : []),
  ].map((text, i) => ({
    id: String(i),
    name: "课件" + i,
    results: [{ text, loc: "页1" }],
  }));
  return {
    files,
    pages: chapters(files, scope),
    groups: [{}],
    lessons: {},
    history: [],
  };
}
const now = new Date(2026, 1, 1, 8).getTime();
const plan = (ts, budget = 90) =>
  schedule(
    ts,
    {
      exam: now + 86400000,
      start: 480,
      end: 1200,
      goal: 70,
      daily: 90,
      budget,
    },
    now,
  );
test("缺少 FIRST 不将 LL(1) 排为可独立开始", () => {
  const r = plan(analyze(sample("", false)));
  assert.equal(r.tasks.length, 0);
  assert.match(r.deferred[0].why, /FIRST/);
});
test("明确排除时只补五分钟，不计考点；预算不足不能偷排，未校对不提供补课", () => {
  const c = sample("第2章，第1章不考");
  const ts = analyze(c);
  assert.equal(ts.length, 1);
  assert.equal(ts[0].bridge.page, 1);
  assert.equal(plan(ts).tasks[0].minutes, 35);
  assert.equal(plan(ts, 30).tasks.length, 0);
  c.pages[1].unverified = true;
  assert.equal(plan(analyze(c)).tasks.length, 0);
});
test("先排未知基础，独立复测后跳过，人工取消不强加依赖", () => {
  const ts = analyze(sample());
  const first = ts.find((t) => t.method === "first");
  assert.equal(plan(ts).tasks[0].topic, first.id);
  first.state = "已复测";
  assert.equal(plan(ts).tasks.length, 1);
  const c = sample("", false);
  c.dependencies = { [analyze(c)[0].id]: [] };
  assert.equal(plan(analyze(c)).tasks.length, 1);
});
