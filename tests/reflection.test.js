import test from "node:test";
import assert from "node:assert/strict";
import { reflect } from "../src/reflection.js";
import {
  startQuestion,
  current,
  submit,
  requestHelp,
  practiceView,
} from "../src/training.js";
import { analyze } from "../src/topics.js";
import { local } from "../src/learn.js";

const topics = [
  "NFA 转 DFA",
  "求 FIRST 与 FOLLOW 集",
  "LL(1) 预测分析表",
  "单台打印机 SPOOLing",
  "Cache 直接映射",
];
function sample(text = topics[0]) {
  const p = { id: 0, text, file: "f", loc: "页1", on: true };
  const l = { ...local(p), index: 0 };
  const c = {
    active: 0,
    pages: [p],
    files: [{ id: "f", name: "课件.txt", results: [p] }],
    groups: [{}],
    history: [],
    lessons: { 0: l },
  };
  startQuestion(c, l);
  return { c, l };
}
function send(c, params) {
  return reflect(c, {
    attemptId: c.lessons[0].result?.attemptId,
    text: "这是我的解释",
    action: "explainBack",
    ...params,
  });
}
test("查看解析时冻结原有理由和把握，不允许事后改写为独立作答", () => {
  const { c, l } = sample();
  requestHelp(l, { action: "solution", confidence: 1, reason: "记不清" });
  assert.equal(practiceView(c, l).lesson.reason, "记不清");
  submit(c, l, {
    answers: current(l).answers,
    confidence: 4,
    reason: "看过后确认",
  });
  assert.deepEqual(c.history[0].reasoning, { confidence: 1, reason: "记不清" });
  assert.equal(c.history[0].independent, false);
});
test("五类反例均分两轮，拒绝错位提交，理由用词和选择不影响掌握记录", async () => {
  for (const text of topics) {
    const { c, l } = sample(text);
    submit(c, l, { answers: current(l).answers, confidence: 4 });
    const baseline = analyze(c);
    await send(c, {});
    await assert.rejects(send(c, {}));
    assert(!JSON.stringify(l.result.reflection).includes('"answer"'));
    for (let turn = 0; turn < 2; turn++) {
      const params = { action: "challenge", choice: 1, turn };
      await send(c, params);
      await assert.rejects(send(c, params));
    }
    assert.match(l.result.reflection.summary, /有误/);
    assert.deepEqual(analyze(c), baseline);
    startQuestion(c, l, true);
    assert.doesNotMatch(
      JSON.stringify(practiceView(c, l)),
      /reflection|这是我的解释/,
    );
    submit(c, l, { answers: current(l).answers, confidence: 2 });
    assert(!c.history[0].reflection.validation);
    startQuestion(c, l, true);
    const a = [...current(l).answers];
    a[0] = "错误";
    submit(c, l, { answers: a, confidence: 4 });
    assert.equal(c.history[0].reflection.validation.correct, false);
    assert.equal(c.history.length, 3);
  }
});
test("AI 仅在显式选用时接收复述和主题，失效、粘贴题干、预留、版本变更拒绝", async (t) => {
  const { c, l } = sample();
  const { prompt, answers } = current(l);
  submit(c, l, { answers, confidence: 3 });
  process.env.AI_ENDPOINT = "http://127.0.0.1:11485/api/chat";
  process.env.AI_MODEL = "synthetic-test";
  const sent = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    sent.push(JSON.parse(JSON.parse(options.body).messages[1].content));
    return Response.json({
      message: {
        content: JSON.stringify({
          question: "若从 P 同时能到 Q、R，你会怎样记录？",
        }),
      },
    });
  });
  await assert.rejects(send(c, { text: prompt, ai: true }));
  await assert.rejects(send(c, { text: "   ", ai: true }));
  await assert.rejects(send(c, { attemptId: "old", ai: true }));
  c.reserved = [c.history[0].key];
  await assert.rejects(send(c, { ai: true }));
  c.reserved = [];
  c.pages[0].text += "改动";
  await assert.rejects(send(c, { ai: true }));
  c.pages[0].text = topics[0];
  assert.equal(sent.length, 0);
  await send(c, { ai: true });
  assert.deepEqual(Object.keys(sent[0]), ["topic", "explanation"]);
  assert.equal(sent[0].explanation, "这是我的解释");
  assert.match(l.result.reflection.followup, /若从 P/);
  await send(c, {
    action: "challenge",
    turn: 0,
    choice: 1,
    reply: "我会保留两个落点",
  });
  assert.equal(l.result.reflection.reply, "我会保留两个落点");
  assert.equal(sent.length, 1);
});
test("模型故障仍可做本地追问", async (t) => {
  const { c, l } = sample();
  submit(c, l, { answers: current(l).answers, confidence: 3 });
  t.mock.method(globalThis, "fetch", async () => {
    throw Error("offline");
  });
  await send(c, { ai: true });
  assert(l.result.reflection.fallback);
  assert.equal(l.result.reflection.next.choices.length, 2);
});
