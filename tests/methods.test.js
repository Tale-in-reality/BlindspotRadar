import test from "node:test";
import assert from "node:assert/strict";
import { rebuild } from "../src/intake.js";
import {
  analyze,
  changeRules,
  overrideRank,
  priorityRules,
  questionKey,
} from "../src/topics.js";
import { local } from "../src/learn.js";
import { manual } from "../src/manual.js";
import {
  current,
  startQuestion,
  requestHelp,
  practiceView,
  submit,
} from "../src/training.js";

test("同章 DFA 与全称合并，NFA、确定化任务和其他章分别保留", () => {
  const c = course("第2章 DFA\n第2章 确定有限自动机\n第2章 NFA\n第2章 非确定有限自动机\n第2章 NFA 转 DFA\n第3章 DFA");
  c.scope = "";
  rebuild(c, true);
  c.groups = [{}];
  const topics = analyze(c);
  assert.equal(topics.length, 4);
  assert.deepEqual(topics.map(t => t.refs.length).sort(), [1,1,2,2]);
  assert.equal(topics.filter(t=>t.method==="nfa").length,1);
});
function course(text) {
  const c = {
    files: [{ id: "1", name: "课件.pdf", results: [{ loc: "页8", text }] }],
    scope: "第2章",
    history: [],
    groups: [{}],
    lessons: {},
  };
  rebuild(c);
  return c;
}
test("三套卷中两套有同类题，重复题、副本和预留不抬高分级，人工覆盖可撤销", () => {
  const c = course("第2章 预测分析表");
  const paper = (id, text, hold = false) => ({
    id,
    name: id + "试卷.txt",
    results: [{ loc: "页1", text: "第2章 " + text }],
    hold,
  });
  const repeated =
    "1. 构造 LL(1) 分析表\n2. 构造 LL(1) 分析表\n3. 构造 LL(1) 分析表";
  c.files = [
    paper("A", repeated),
    paper("副本", repeated),
    paper("B", "填写预测分析表"),
    paper("C", "NFA 转 DFA"),
    paper("D", "专门的预留试卷内容", true),
  ];
  rebuild(c);
  const topic = () => analyze(c).find((t) => t.method === "ll");
  assert.deepEqual(
    [topic().papers, topic().totalPapers, topic().rank],
    [2, 3, "A"],
  );
  changeRules(c, 3, 3);
  assert.equal(topic().rank, "B");
  assert.throws(() => changeRules(c, 3, 0), /套数/);
  overrideRank(c, topic(), "S");
  assert.equal(topic().rank, "S");
  overrideRank(c, topic(), "");
  assert.equal(topic().rank, "B");
  assert.deepEqual(
    topic().adjustments.map((x) => x.to),
    ["S", ""],
  );
  changeRules(c, 3, 3);
  assert.equal(priorityRules(c).version, 2);
  assert.deepEqual(analyze(JSON.parse(JSON.stringify(c))), analyze(c));
});
test("手册以当前确认范围为准，隔离预留、校对中材料、原始文件名与个人作答", () => {
  const c = course("第2章 LL(1) 预测分析表。PRIVATE_BODY");
  c.files[0].name = "PRIVATE_NAME.pdf";
  const example = local(c.pages[0]).example;
  c.files.push(
    {
      id: "2",
      name: "试卷.txt",
      hold: true,
      results: [{ loc: "页1", text: example.prompt }],
    },
    {
      id: "3",
      name: "讲义.txt",
      results: [{ loc: "页1", text: "第2章 NFA 转 DFA", ocr: true }],
    },
    {
      id: "4",
      name: "笔记.txt",
      results: [{ loc: "页1", text: "第3章 串联电路电流" }],
    },
  );
  c.history.push({ answers: ["PRIVATE_HISTORY"] });
  rebuild(c);
  const { markdown, included } = manual(c);
  assert.deepEqual([...included], ["ll"]);
  assert(!markdown.includes(example.prompt));
  assert.doesNotMatch(markdown, /PRIVATE|NFA|串联电路/);
  c.pages[0].on = false;
  assert.throws(() => manual(c), /没有可安全导出/);
});
test("一页五个目标分别归类，保留原页、依赖及独立验证范围", () => {
  const c = course(
    "第2章 复习题\n1. 简述 FIRST 的定义。\n2. 求 FIRST 和 FOLLOW 集。\n3. 构造 LL(1) 预测分析表。\n4. 将 NFA 转 DFA。\n5. 解释 Cache 作用。",
  );
  assert.equal(c.pages.length, 5);
  assert(
    c.pages.every((p) => p.loc === "页8" && p.ch === 2 && p.partIndex === 0),
  );
  const ts = analyze(c);
  const by = (m) => ts.find((t) => t.method === m);
  for (const [key, ability] of Object.entries({
    firstDefinition: "记忆",
    first: "计算",
    ll: "综合",
    nfa: "应用",
    cacheRole: "理解",
  })) {
    assert.deepEqual(by(key).abilities, [ability]);
    assert(by(key).canPractice);
  }
  assert.deepEqual(by("ll").needed, [by("first").id]);
  assert.deepEqual(by("first").needed, [by("firstDefinition").id]);
  c.active = 0;
  const l = { ...local(c.pages[0]), index: 0 };
  startQuestion(c, l);
  submit(c, l, { answers: current(l).answers, confidence: 3 });
  assert.equal(analyze(c).find((t) => t.method === "first").attempts, 0);
});
test("同一行带题号可拆，单个分析表题中的 FIRST 提示不另立考点", () => {
  const c = course(
    "第2章 （1）背诵 FIRST 定义；（2）计算 FIRST 集；（3）由 FIRST 构造 LL(1) 分析表。",
  );
  assert.equal(analyze(c).length, 3);
  assert.equal(
    analyze(course("第2章 LL(1) 预测分析表。根据 FIRST 和 FOLLOW 选择产生式。"))
      .length,
    1,
  );
});
for (const [key, text] of Object.entries({
  ll: "LL(1) 预测分析表",
  first: "求 FIRST 与 FOLLOW 集",
  nfa: "NFA 转 DFA",
})) {
  test(key + " 逐级求助只展示其他例题，重载后答对仍不算独立", () => {
    const c = course("第2章 " + text);
    c.active = 0;
    let l = { ...local(c.pages[0]), index: 0 };
    startQuestion(c, l);
    const q = current(l);
    assert.equal(l.method, key);
    assert.equal(practiceView(c, l).lesson.hints.length, 0);
    for (let i = 1; i <= 5; i++) {
      requestHelp(l, { action: "hint", draft: ["草稿"], confidence: 3 });
      l = JSON.parse(JSON.stringify(l));
      const view = practiceView(c, l).lesson;
      assert.equal(view.hints.length, i);
      assert.equal(view.draft[0], "草稿");
      assert.equal(view.confidence, 3);
      assert.doesNotMatch(
        JSON.stringify(view),
        /"answers"|"correct"|"steps"|"solution"/,
      );
      assert.equal(
        JSON.stringify(view.hints).includes(l.example.prompt),
        i === 5,
      );
      assert(!JSON.stringify(view.hints).includes(q.prompt));
    }
    c.reserved = [questionKey(l.example)];
    assert.equal(practiceView(c, l).lesson.hints.length, 4);
    submit(c, l, { answers: q.answers, confidence: 3 });
    assert.equal(c.history[0].hintStep, 5);
    assert.equal(c.history[0].independent, false);
    assert.equal(analyze(c)[0].state, "待换题");
  });
}
