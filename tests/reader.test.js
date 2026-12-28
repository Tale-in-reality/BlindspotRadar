import { current, readerPracticeKind, startReaderPractice, submit } from "../src/training.js";
import { availableLesson, questionKey } from "../src/questions.js";
import test from "node:test";
import assert from "node:assert/strict";
import { syllabus, writeSection } from "../src/reader.js";
import { verifiedTask, evaluate } from "../src/verify-task.js";
import { teach, tutorView } from "../src/tutor-session.js";
const allow = () => false;
function fixture(texts) {
  return {
    groups: [{}],
    files: [{ id: "f", name: "教材.txt" }],
    lessons: {},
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
test("整章自动切节：讲义优先、顺序稳定、去重，隔离及未核对来源不可见", () => {
  const c = fixture([
    "简述本章的主要结论是什么？",
    ...Array.from({ length: 10 }, (_, i) => "本节概念的定义和应用 " + i),
    "本节概念的定义和应用 0",
    "本段没有经过核对",
    "不应进入教材的内容",
    "不应进入教材的答案",
    "考试范围外的章节",
  ]);
  c.pages[12].unverified = true;
  c.files.push({ id: "a", name: "答案.txt" });
  c.pages[14].file = "a";
  c.pages[15].on = false;
  const s = syllabus(c, (x) => x.includes("不应"));
  assert.equal(s.count, 11);
  const [first, next] = s.chapters[0].sections;
  assert.equal(first.rows.length, 8);
  assert.equal(first.rows[0].id, 1);
  assert.equal(next.rows.at(-1).id, 0);
  assert.equal(next.bridge, first.rows.at(-1).title);
  c.files[0].hold = true;
  assert.equal(syllabus(c, allow).count, 0);
});
test("跨章陌生题型按内容和要求归组，异类不硬合并", () => {
  const c = fixture([
    "计算仓库库存周转率，已知全年销售成本。",
    "求出仓库库存周转率，已知本年销售成本。",
    "计算两列火车相遇时刻，已知速度。",
    "比较仓库库存周转率，已知全年销售成本。",
  ]);
  c.files[0].role = "作业";
  c.pages[1].ch = 2;
  const s = syllabus(c, allow);
  assert.deepEqual(
    s.clusters.map((g) => g.ids),
    [[0, 1], [2], [3]],
  );
});
test("整章重启可续写，变更原文后拒绝旧请求，纠正文法示例", async (t) => {
  const c = fixture(["消除左递归，求 FIRST 和 FOLLOW。\nA→Aa|b"]);
  const old = [process.env.AI_ENDPOINT, process.env.AI_MODEL];
  let calls = 0;
  t.after(() => {
    for (const [i, k] of ["AI_ENDPOINT", "AI_MODEL"].entries())
      if (old[i] === undefined) delete process.env[k];
      else process.env[k] = old[i];
  });
  process.env.AI_ENDPOINT = "http://localhost/api/chat";
  process.env.AI_MODEL = "fixture";
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    return Response.json({
      message: {
        content: JSON.stringify({
          goal: "目标",
          basics: "入门",
          steps: "错误方法",
          example: "错误文法",
          pitfall: "边界",
          recall: "请复述",
        }),
      },
    });
  });
  const first = () => syllabus(c, allow).chapters[0].sections[0];
  const { key } = first();
  await writeSection(c, key, allow);
  await writeSection(c, key, allow);
  assert.equal(calls, 1);
  assert.match(first().lesson.steps, /SELECT/);
  assert.match(first().lesson.example, /A′ → aA′/);
  c.pages[0].text += "附加新条件";
  assert(!first().lesson);
  await assert.rejects(writeSection(c, key, allow), /变化/);
});
test("算术题先校验已有结果，再精确比较等值分数，不计算任意输入", () => {
  const q = verifiedTask("计算 2 ÷ 4 = 0.5");
  assert(q);
  for (const s of ["0.75", "3/4", "6/8"]) assert(evaluate(q, s).match);
  for (const s of ["0.75001", "3/0", "3/4+0", ""])
    assert(!evaluate(q, s).match);
  assert(!verifiedTask("计算 2 ÷ 4 = 0.4"));
  assert(!verifiedTask("计算 2 ÷ 0"));
  assert(evaluate(verifiedTask("计算 2 - 8 = -6"), "-5").match);
});
test("文法分支可换序但不可漏空串，提交前无答案，提交后不改变掌握", async () => {
  const c = fixture(["消除文法的左递归。\nA→Aw|Az|b"]);
  await teach(c, { id: 0, action: "verifiedTask" });
  const q = tutorView(c, allow)[0].exercises[0];
  assert(!q.answer && !q.evidence);
  const b = {
    id: 0,
    action: "checkVariation",
    key: q.key,
    answer: "ε|zA'|wA'",
  };
  await teach(c, b);
  const graded = tutorView(c, allow)[0].exercises[0];
  assert(graded.submission.match);
  assert(!evaluate(graded, "zA'|wA'").match);
  await assert.rejects(teach(c, b));
  assert.deepEqual(c.lessons, {});
});

test("相同内容 ID 的重复副本不能遮蔽原件，原件预留后整组不可读", () => {
  const c = fixture(["绪论：课程中的主要研究对象是什么？"]);
  c.files.push({ ...c.files[0], duplicate: true });
  assert.equal(syllabus(c, allow).count, 1);
  c.files[0].hold = true;
  assert.equal(syllabus(c, allow).count, 0);
});

test("判定、建表、求 FIRST 和求 FOLLOW 分别归组，不把知识标题当考题", () => {
  const c = fixture([
    "LL(1)文法吗？说明原因。",
    "请构造该文法的 LL(1)分析表。",
    "给出每个产生式右部的 FIRST 集。",
    "给出每个非终结符的 FOLLOW 集。",
    "分析树和二义性：对应最左推导",
  ]);
  c.pages.slice(0, 4).forEach((p) => (p.file = "q"));
  c.files.push({ id: "q", name: "作业.txt" });
  assert.deepEqual(
    syllabus(c, allow).clusters.map((g) => g.name),
    ["LL(1) 条件判定", "LL(1) 预测分析表", "求 FIRST 集", "求 FOLLOW 集"],
  );
});


test("教材未见题跳过已曝光、已作答、预留及已开题项，耗尽不退回旧题", () => {
  const c = fixture(["电路原理：欧姆定律 U=IR，根据电阻与端电压求电流。"]);
  const [p] = c.pages;
  const keys = availableLesson(c, p).questions.map(questionKey);
  c.history = [{key: keys[0]}];
  c.exposures = {[keys[1]]: 1, [keys[2]]: 2};
  c.reserved = [keys[3]];
  c.seen = keys.slice(4, -1);
  assert.equal(readerPracticeKind(c, p, allow), "fresh");
  startReaderPractice(c, p, allow);
  const l = c.lessons[p.id];
  assert.equal(l.session.key, keys.at(-1));
  assert(l.session.unseenAtStart);
  l.session.draft = ["1"];
  assert.equal(readerPracticeKind(c, p, allow), "resume");
  assert.throws(() => startReaderPractice(c, p, allow), /进行中/);
  assert.deepEqual(l.session.draft, ["1"]);
  submit(c, l, { answers: current(l).answers, confidence: 4 });
  assert(c.history.at(-1).independent);
  assert.equal(readerPracticeKind(c, p, allow), "review");
  const before = structuredClone(c);
  assert.throws(() => startReaderPractice(c, p, allow), /暂无/);
  assert.deepEqual(c, before);
});

test("教材原文回忆、待校对和撤范围段落不可当作未见应用题", () => {
  const c = fixture(["候鸟是随季节迁徙的鸟类。留鸟是终年生活在同一地区的鸟类。旅鸟是在迁徙途中短暂停留的鸟类。"]);
  c.history = [];
  const [p] = c.pages;
  assert.equal(readerPracticeKind(c, p, allow), "recall");
  assert.throws(() => startReaderPractice(c, p, allow), /暂无/);
  p.unverified = true;
  assert.equal(readerPracticeKind(c, p, allow), undefined);
  p.unverified = false;
  p.on = false;
  assert.equal(readerPracticeKind(c, p, allow), undefined);
  assert.deepEqual(c.lessons, {});
});
