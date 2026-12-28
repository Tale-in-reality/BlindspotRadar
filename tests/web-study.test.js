import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { initProvider, configure } from "../src/provider.js";
import { webStudy } from "../src/web-study.js";

const query = "运行周期";
const first = "运行周期由连续的三个阶段组成，单次完整运行需要30分钟。";
const second = "设备的完整运行周期耗时为30分钟，由三个连续阶段构成。";
const page = (site, content) => ({
  url: "https://" + site + "/doc",
  title: "运行周期介绍",
  rerank_score: 2,
  content,
});
const a = page("first.edu", first + "本实验要求使用标准设置并记录各段时间。");
const b = page(
  "second.edu",
  second + "以下是一次典型教学实验的准备流程和观察表。",
);
const proposal = {
  lesson: "一次运行周期需要30分钟。",
  boundary: "仅供本实验设置参考。",
  quote1: first,
  quote2: second,
};
const check = (...labels) => ({
  reviews: labels.map((status, i) => ({
    site: ["first.edu", "second.edu", "third.edu"][i],
    status,
  })),
});

async function run(
  t,
  pages,
  {
    draft = proposal,
    review = check("支持", "支持"),
    teach = true,
    change = false,
  } = {},
) {
  initProvider(mkdtempSync(join(tmpdir(), "web-check-")), "");
  configure({
    provider: "deepseek",
    model: "deepseek-flash",
    key: "sk-" + "x".repeat(25),
  });
  const messages = [];
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    if (url.endsWith("search")) return Response.json({ results: pages });
    messages.push(JSON.parse(opts.body).messages[1].content);
    if (change) configure({ provider: "off" });
    if (messages.length > 1 && review === null)
      return new Response("", { status: 429 });
    return Response.json({
      choices: [
        {
          message: {
            content: JSON.stringify(messages.length === 1 ? draft : review),
          },
        },
      ],
      usage: { prompt_tokens: 30, completion_tokens: 50 },
    });
  });
  const res = await webStudy(query, false, teach);
  return { res, messages };
}

test("真实引文不等于支持：伪造数字不发布", async (t) => {
  const { res, messages } = await run(t, [a, b], {
    draft: { ...proposal, lesson: "一次运行周期需要90分钟。" },
  });
  assert.equal(res.lesson, undefined);
  assert.equal(messages.length, 1);
  assert.match(res.note, /数字/);
});
test("即便复查模型同意，也不能从否定语境中截出肯定句", async (t) => {
  const { res, messages } = await run(t, [
    page("first.edu", "下面这段话并不成立：" + a.content),
    b,
  ]);
  assert.equal(res.lesson, undefined);
  assert.equal(messages.length, 1);
});
test("两站提供的相关段落不能为完全无关的结论背书", async (t) => {
  const { res } = await run(t, [a, b], {
    draft: { ...proposal, lesson: "所有机械设备只能使用太阳能。" },
  });
  assert.equal(res.lesson, undefined);
});
test("来源不同但修改了标题和标点的转载不足以支撑双站补讲", async (t) => {
  const { res, messages } = await run(t, [
    a,
    page("copy.edu", "课程整理：" + a.content.replaceAll("，", "、")),
  ]);
  assert.equal(res.lesson, undefined);
  assert.equal(messages.length, 0);
  assert.match(res.hits[1].warning, /first\.edu/);
});
test("第三站数字冲突不被近似转载去重掩盖", async (t) => {
  const { res, messages } = await run(t, [
    a,
    b,
    page("third.edu", a.content.replace("30", "32")),
  ]);
  assert.equal(res.lesson, undefined);
  assert.equal(messages.length, 0);
  assert.match(res.note, /冲突/);
});
test("正文条件取反也会阻断，单独搜索可看风险", async (t) => {
  const { res } = await run(
    t,
    [a, page("third.edu", a.content.replace("需要", "不需要"))],
    { teach: false },
  );
  assert.match(res.note, /冲突/);
});
test("显式转载单列，前两条有效引文、后续逐站语义复查通过才返回", async (t) => {
  const { res, messages } = await run(
    t,
    [
      a,
      b,
      page(
        "third.edu",
        "转载自：某网站。运行周期的具体说明详见课程指南。系统上电以后再启动计时装置。",
      ),
    ],
    { review: check("支持", "支持", "无关") },
  );
  assert.equal(messages.length, 2);
  assert.match(messages[1], /third\.edu/);
  assert.match(res.hits[2].warning, /转载/);
  assert.equal(res.lesson.text, proposal.lesson);
  assert.equal(res.lesson.quotes[0].text, first);
  assert.equal(JSON.stringify(res).includes("本实验要求使用"), false);
});
for (const [label, review] of [
  ["曲解语义", check("支持", "不足", "无关")],
  ["第三站反例", check("支持", "支持", "冲突")],
  ["漏审第三站", check("支持", "支持")],
  [
    "重复站点",
    { reviews: Array(3).fill({ site: "first.edu", status: "支持" }) },
  ],
  ["复查限流", null],
])
  test(label + "时撤下未核实讲解，保留检索链接", async (t) => {
    const { res, messages } = await run(
      t,
      [
        a,
        b,
        page(
          "third.edu",
          "另一种运行周期测试的要求是：只有在保温阶段结束之后才能开始计算时间，条件不同。",
        ),
      ],
      { review },
    );
    assert.equal(messages.length, 2);
    assert.equal(res.lesson, undefined);
    assert.ok(res.note);
    assert.equal(res.hits.length, 3);
    if (label === "第三站反例") assert.match(res.note, /third\.edu.*冲突/);
  });
test("切换模型后不续发复查或发布未经核实的草稿", async (t) => {
  const { res, messages } = await run(t, [a, b], { change: true });
  assert.equal(res.lesson, undefined);
  assert.equal(messages.length, 1);
});
