import test from "node:test";
import assert from "node:assert/strict";
import { gap, audit, anchorText, directSteps } from "../src/tutor.js";
import { teach, tutorView, comparisonView } from "../src/tutor-session.js";
import { rebuild } from "../src/intake.js";
const text = "植物通过光合作用把光能转化为化学能。";
const candidate = {
  question: "叶片接收阳光后，哪一过程可将能量储存起来？",
  answer: "光合作用",
  evidence: text,
  explanation: "根据能量转化判定。",
};
const check = {
  answer: "光合作用",
  evidence: text,
  reason: "原文说明了输入与输出。",
};
const allow = () => false;
function course() {
  const c = {
    scope: "",
    files: [
      {
        name: "课件.txt",
        id: "f",
        results: [
          { loc: "页1", text },
          { loc: "页2", text: "细胞呼吸能释放有机物中的能量。" },
        ],
      },
    ],
    groups: [{}],
    lessons: {},
    history: [],
  };
  rebuild(c);
  return c;
}
function model(t, results) {
  const old = {
      fetch: global.fetch,
      url: process.env.AI_ENDPOINT,
      name: process.env.AI_MODEL,
    },
    calls = [];
  process.env.AI_ENDPOINT = "http://localhost/api/chat";
  process.env.AI_MODEL = "local-test";
  global.fetch = async (url, options) => {
    const body = JSON.parse(options.body);
    calls.push(
      JSON.parse(
        body.messages[1].content.startsWith("{")
          ? body.messages[1].content
          : "{}",
      ),
    );
    return Response.json({
      message: { content: JSON.stringify(results.shift()) },
    });
  };
  t.after(() => {
    global.fetch = old.fetch;
    for (const [k, v] of [
      ["AI_ENDPOINT", old.url],
      ["AI_MODEL", old.name],
    ])
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
  });
  return calls;
}
test("不依赖课程模板：盲解不见拟答，未提交不发判分键，自测不产生掌握记录", async (t) => {
  const calls = model(t, [candidate, check]);
  const c = course();
  await teach(c, { action: "variation", id: 0 });
  assert.deepEqual(Object.keys(calls[1]), ["资料", "题目"]);
  const q = tutorView(c, allow)[0].exercises[0];
  assert.equal(q.kind, "application");
  assert.equal(q.answer, undefined);
  assert.equal(q.evidence, undefined);
  assert.equal(q.reason, undefined);
  const b = { action: "checkVariation", id: 0, key: q.key, answer: "光合作用" };
  await assert.rejects(teach(c, { ...b, key: "wrong" }));
  await teach(c, b);
  await assert.rejects(teach(c, b));
  assert.equal(tutorView(c, allow)[0].exercises[0].submission.match, true);
  assert.equal(c.history.length, 0);
  c.files[0].results[0].text = "资料改变时必须清除失效记录。";
  rebuild(c);
  assert.equal(tutorView(c, allow).length, 0);
});
test("拟答冲突、编造术语、重复题干、泄题均不通过，证据原文重定位", () => {
  const ok = audit(
    text,
    { ...candidate, evidence: "假引用" },
    { ...check, evidence: "假引用" },
  );
  assert(ok.relocated && text.includes(ok.evidence));
  assert.match(audit(text, candidate, check, [ok]), /重复/);
  assert.match(audit(text, candidate, { ...check, answer: "呼吸" }), /不一致/);
  assert.match(
    audit(text, { ...candidate, answer: "不存在" }, check),
    /不是原文/,
  );
  assert.match(
    audit(text, { ...candidate, question: "什么是光合作用" }, check),
    /泄露/,
  );
});
test("回忆题不挖题号分值，拒绝假引文和模型编造的直接左递归改写", () => {
  const s =
    "1. (简答题, 20分)\n消除下面文法的左递归，然后消除左公共因子。\nA→Aw|Az|x";
  const q = gap(s);
  assert.equal(q.answer, "左公共因子");
  assert(s.includes(q.evidence));
  assert.equal(gap("3.1 章节编号\n1. (简答题, 20分)"), undefined);
  const card = anchorText(s, { quote: "虚构句子", inference: "A→xw" });
  assert.equal(card.quote, "");
  assert.match(card.strategy, /按左部/);
  assert.match(card.inference, /A′ → wA′ \| zA′ \| ε/);
  assert.equal(directSteps("消除左递归\nA→Ax"), "");
});
test("范围、预留、未核对、进行中练习均不送模型；移除来源后比较不可见", async (t) => {
  const calls = model(t, [
    {
      family: "结构比较",
      cues: "两段",
      process: "列出输入输出",
      exceptions: "不同条件",
      selfCheck: "反查",
    },
  ]);
  const c = course(),
    b = { action: "compareMethods", id: 0, ids: [0, 1] };
  for (const key of ["hold", "overlap", "failed", "duplicate"]) {
    c.files[0][key] = true;
    await assert.rejects(teach(c, b));
    delete c.files[0][key];
  }
  c.pages[1].unverified = true;
  await assert.rejects(teach(c, b));
  c.pages[1].unverified = false;
  c.active = 0;
  c.lessons[0] = { stage: "practice" };
  await assert.rejects(teach(c, b));
  c.active = null;
  assert.equal(calls.length, 0);
  await teach(c, b);
  assert.deepEqual(comparisonView(c, allow).ids, [0, 1]);
  c.pages[1].on = false;
  assert.equal(comparisonView(c, allow), undefined);
});
test("盲解冲突降级到原句校验，不保留错误模型拟答", async (t) => {
  model(t, [candidate, { ...check, answer: "另一个答案" }]);
  const c = course();
  await teach(c, { action: "variation", id: 0 });
  const q = tutorView(c, allow)[0].exercises[0];
  assert.equal(q.kind, "gap");
  assert.match(q.warning, /不一致/);
  assert(!JSON.stringify(c.tutorials).includes("另一个答案"));
});
