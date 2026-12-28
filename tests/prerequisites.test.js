import test from "node:test";
import assert from "node:assert/strict";
import { analyze } from "../src/topics.js";
import { focusTopics } from "../src/focus.js";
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

test("三级依赖与两个目标共用一项基础，短预算不越过未排的前置", () => {
  const c = sample();
  for (const text of [
    "第1章 FIRST 的定义",
    "第3章 栈的入栈和出栈",
    "第4章 NFA 转 DFA",
  ]) {
    c.files.push({
      id: String(c.files.length),
      name: "课件",
      results: [{ text, loc: "页1" }],
    });
  }
  c.pages = chapters(c.files, "");
  const by = (method) => analyze(c).find((t) => t.method === method);
  const def = by("firstDefinition"),
    first = by("first"),
    ll = by("ll"),
    stack = by("stack"),
    nfa = by("nfa");
  c.dependencies = { [stack.id]: [first.id], [nfa.id]: [ll.id, stack.id] };
  for (const ts of [analyze(c), focusTopics(c, analyze(c))]) {
    const full = schedule(
      ts,
      {
        exam: now + 86400000,
        start: 480,
        end: 1200,
        daily: 300,
        budget: 300,
        goal: 80,
      },
      now,
    );
    const study = full.tasks.filter((t) => !t.rest);
    assert.equal(study.length, 5);
    assert.equal(study.filter((t) => t.topic === first.id).length, 1);
    const index = (id) => study.findIndex((u) => u.topic === id);
    for (const [x, y] of [
      [def, first],
      [first, ll],
      [first, stack],
      [stack, nfa],
      [ll, nfa],
    ])
      assert.ok(index(x.id) < index(y.id));
    const short = plan(ts, 90);
    assert.ok(short.used <= 90);
    assert.ok(short.deferred.some((t) => t.topic === nfa.id));
    const tiny = plan(ts, 17);
    assert.ok(tiny.tasks.every((t) => t.topic === def.id));
    for (const target of [ll, stack, nfa])
      assert.match(
        tiny.deferred.find((d) => d.topic === target.id).why,
        /前置/,
      );
    const repeat = plan(
      ts.map((x) =>
        x.id === first.id ? { ...x, state: "待复测", due: now + 86400000 } : x,
      ),
    );
    assert.ok(
      repeat.tasks
        .filter((t) => [ll.id, stack.id].includes(t.topic))
        .every((t) => t.skipped.includes(first.id)),
    );
    assert.equal(
      repeat.tasks.some((t) => t.topic === first.id),
      false,
    );
  }
});

test("排除章节补课仅取可核对的教学材料，显式设置仍优先", () => {
  for (const [goal, prerequisite] of [
    ["求 FIRST 与 FOLLOW 集", "FIRST 的定义"],
    ["串联电阻的电流", "欧姆定律"],
    ["Cache 平均访问时间", "Cache 命中率"],
    ["Cache 直接映射", "判断 Cache 映射方式"],
  ]) {
    const c = sample();
    c.files[0].results[0].text = "第2章 " + goal;
    c.files[1].results[0].text = "第1章 " + prerequisite;
    c.pages = chapters(c.files, "第2章，第1章不考");
    const [t] = analyze(c);
    assert.equal(t.bridge.page, 1, goal);
    assert.equal(plan([t]).used, t.minutes + 5);
    c.files[1].role = "作业";
    assert.equal(analyze(c)[0].bridge, undefined);
    c.files[1].role = "课件";
    c.dependencies = { [t.id]: [] };
    assert.equal(analyze(c)[0].bridge, undefined);
  }
});
