import test from "node:test";
import assert from "node:assert/strict";
import { concepts, focusTopics } from "../src/focus.js";
import { transferInputs, supportedPair, transfer } from "../src/transfer.js";
import { analyze } from "../src/topics.js";
import { configuration, replan } from "../src/planner.js";
import { syllabus } from "../src/reader.js";
import { homework, linkAnswer } from "../src/homework.js";
function fixture(texts) {
  return {
    id: "a",
    groups: [{}],
    files: [{ id: "f", name: "教材.txt", results: [] }],
    lessons: {},
    history: [],
    pages: texts.map((text, id) => ({
      id,
      file: "f",
      loc: id + 1,
      text,
      ch: 1,
      on: true,
    })),
  };
}
test("章节内唯一别名合并，歧义缩写不跨章节", () => {
  const c = fixture([
    "库存控制(ABC)\n库存控制是指合理配置库存。",
    "ABC\n例如：每周进行库存盘点。",
    "ABC\n第二章有另一种含义。",
  ]);
  c.pages[2].ch = 2;
  const units = () =>
    concepts(
      c,
      syllabus(c, () => false),
    );
  assert.deepEqual(
    units().map((x) => x.ids),
    [[0, 1], [2]],
  );
  c.pages[2].ch = 1;
  c.pages[2].text = "成本核算(ABC)\n成本核算采用不同的定义。";
  assert.equal(units().length, 3);
});
test("突击优先选卷面证据；预算含休息，范围外和占位资料不进计划", () => {
  const c = fixture([
    "库存周转\n期初库存与期末库存的平均数。",
    "需求弹性\n价格变化会影响消费者购买数量。",
    "课件页 P12（见配图）",
    "试卷保留资料不纳入复习。",
  ]);
  c.files.push({ id: "p", name: "试卷", results: [] });
  c.pages[1].file = "p";
  c.pages[3].on = false;
  const time = new Date(2026, 6, 1, 8).getTime();
  const ts = analyze(c, time);
  c.exam = configuration(
    {
      focus: true,
      goal: 75,
      exam: time + 3 * 86400000,
      start: 480,
      end: 1200,
      daily: 60,
      budget: 30,
    },
    time,
  );
  replan(c, ts, [], time);
  assert.equal(c.plan.tasks.length, 1);
  assert.equal(c.plan.tasks[0].page, 1);
  assert.match(c.plan.tasks[0].reason, /套卷/);
  assert.equal(focusTopics(c, ts).length, 2);
  c.exam.budget = 0;
  replan(c, ts, [], time);
  assert.equal(c.plan.tasks.length, 0);
});
test("非模板迁移要求双侧操作，拒绝泛化、越界和伪造引文", async (t) => {
  const a = fixture(["比较两种运输方式的成本差异？"]),
    b = fixture(["对比两种存储方案的时延差异？"]);
  b.id = "b";
  const pair = {
    left: 0,
    right: 0,
    leftQuote: "比较两种运输方式",
    rightQuote: "对比两种存储方案",
    skill: "比较方案",
    shared: "统一条件后对比成本",
    difference: "时延与货币单位不同",
  };
  assert(!supportedPair(["消除左递归", "共享打印机是如何"], "简化", "分析"));
  const old = [process.env.AI_ENDPOINT, process.env.AI_MODEL];
  t.after(() => {
    for (const [i, k] of ["AI_ENDPOINT", "AI_MODEL"].entries())
      if (old[i] === undefined) delete process.env[k];
      else process.env[k] = old[i];
  });
  process.env.AI_ENDPOINT = "http://localhost/api/chat";
  process.env.AI_MODEL = "fixture";
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      message: {
        content: JSON.stringify({
          pairs: [
            { ...pair, left: 999 },
            { ...pair, leftQuote: "编造原文" },
            pair,
            pair,
          ],
        }),
      },
    }),
  );
  const result = await transfer(a, b);
  assert.equal(result.pairs.length, 1);
  b.files[0].hold = true;
  assert.throws(() => transferInputs(a, b));
});
test("新候选即使没有改变选中答案也要求重审，旧指纹不能覆盖；撤销不写成绩", () => {
  const c = fixture([]);
  c.files = ["作业", "答案", "答案"].map((name, i) => ({
    id: String(i),
    name,
    bundle: "x",
    results: [{ text: ["1. 求总价", "1. 十元", "1. 二十元"][i], loc: 1 }],
  }));
  const get = () => homework(c)[0];
  const q = get();
  assert(q.conflict);
  linkAnswer(c, q.id, q.candidates[0].id, "对照原页", q.fingerprint);
  assert.equal(get().review.note, "对照原页");
  assert(get().confirmed);
  c.files[2].results[0].text = "1. 十二元";
  assert(!get().confirmed);
  assert.equal(get().status, "来源已变化");
  assert(!get().review);
  assert.throws(() =>
    linkAnswer(c, q.id, q.candidates[0].id, "", q.fingerprint),
  );
  linkAnswer(c, q.id, null);
  assert.equal(get().status, "已解绑");
  assert.deepEqual(c.history, []);
});
