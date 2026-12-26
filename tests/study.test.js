import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import JSZip from "jszip";
import { parse } from "../src/parse.js";
import { grade, local } from "../src/learn.js";
import { aiLesson } from "../src/model.js";
import { rebuild } from "../src/intake.js";
import {
  configuration,
  schedule,
  finishTask,
  planCourses,
} from "../src/planner.js";
import { analyze, tagBatch, setHold } from "../src/topics.js";
import {
  startQuestion,
  submit,
  practiceView,
  upgrade,
  requestHelp,
  current,
  saveDraft,
  recordExposure,
  materialFor,
} from "../src/training.js";

const time = new Date(2026, 5, 1, 8).getTime(),
  day = 86400000;
const conf = {
  exam: time + day * 3,
  budget: 900,
  daily: 300,
  goal: 75,
  start: 480,
  end: 1200,
};
const topics = Array.from({ length: 55 }, (_, i) => ({
  id: String(i),
  name: "考点" + i,
  page: i,
  rank: "A",
  minutes: 20,
  abilities: ["计算"],
  state: "未验证",
  canPractice: true,
}));
const file = (id, name, text) => ({
  name,
  id,
  results: [{ loc: "段 1", text }],
  warnings: [],
});
function fixture() {
  const c = {
    id: "a",
    scope: "第1～5章",
    groups: [{}],
    files: [
      file("a", "课件.txt", "第3章 Cache 直接映射 重点"),
      file("b", "作业.txt", "第3章 Cache 直接映射 地址计算"),
      file("c", "真题甲.txt", "第3章 Cache 直接映射"),
      file(
        "d",
        "真题乙.txt",
        "第3章 Cache 直接映射\n第3章 Cache 直接映射 例题",
      ),
      file("e", "真题丙.txt", "第2章 欧姆定律 U=IR"),
    ],
    lessons: {},
    history: [],
  };
  rebuild(c);
  return c;
}
test("只看同类材料或同一串数字不算看答案，看到完整同题后跨来源、重启仍有效", () => {
  let c = fixture();
  const q = local(c.pages[0]).questions[0];
  recordExposure(c, "另一题的答案：12/10/5");
  c.active = 0;
  const l = (c.lessons[0] = { ...local(c.pages[0]), index: 0 });
  startQuestion(c, l);
  assert(!practiceView(c, l).lesson.answerSeen);
  recordExposure(c, q.prompt.replaceAll(" ", "\n") + "\n原题答案：12/10/5");
  c = JSON.parse(JSON.stringify(c));
  const restored = c.lessons[0];
  assert(practiceView(c, restored).lesson.answerSeen);
  submit(c, restored, { answers: q.answers });
  assert.equal(c.history[0].independent, false);
  assert.equal(c.history[0].helpLevel, 0);
  assert.equal(analyze(c)[0].explained, 1);
  startQuestion(c, restored, true);
  assert(!practiceView(c, restored).lesson.answerSeen);
});
test("存草稿不算帮助，首次填写、修改、题目版本和解析分开保存", () => {
  const c = fixture();
  c.active = 0;
  const l = { ...local(c.pages[0]), index: 0 };
  startQuestion(c, l);
  assert.throws(() => saveDraft(l, { key: "过期", draft: ["5"] }));
  saveDraft(l, { draft: ["11", "", ""], confidence: 4 });
  assert.equal(l.session.helpLevel, 0);
  requestHelp(l, { action: "hint", draft: ["12", "10", ""] });
  assert(!practiceView(c, l).lesson.solution);
  requestHelp(l, { action: "solution" });
  assert.deepEqual(
    practiceView(c, l).lesson.solution.answers,
    current(l).answers,
  );
  submit(c, l, { answers: current(l).answers });
  const [a] = c.history;
  assert.deepEqual(a.firstAnswers, ["11", "10", "5"]);
  assert(a.questionVersion && a.graderVersion);
  assert(a.edits.length > 0);
  assert(a.answerSeen && a.hintUsed);
  assert.equal(a.helpLevel, 3);
  const [t] = analyze(c);
  assert.deepEqual([t.passed, t.hinted, t.explained], [0, 0, 1]);
});
test("原题重做记为已看答案，题干相同但没有答案的原文仅记已见", () => {
  const c = fixture();
  c.active = 0;
  const l = { ...local(c.pages[0]), index: 0 };
  l.questions.length = 1;
  recordExposure(
    c,
    current(l).prompt + "\n我的答案：12/10/5\n参考答案：未公布",
  );
  startQuestion(c, l);
  submit(c, l, { answers: current(l).answers });
  assert.equal(c.history[0].independent, false);
  assert.equal(c.history[0].answerSeen, false);
  startQuestion(c, l, true);
  submit(c, l, { answers: current(l).answers });
  assert(c.history[1].repeat && c.history[1].answerSeen);
});
test("预留卷避开示范和练习，追加预留时清除撞题缓存，恢复时保留其他草稿", () => {
  const c = fixture();
  const { example, questions } = local(c.pages[0]);
  c.active = 0;
  const l = (c.lessons[0] = { ...local(c.pages[0]), index: 0 });
  startQuestion(c, l);
  c.files.push({
    ...file(
      "hold",
      "预留卷.txt",
      "第一题 " +
        questions[0].prompt.replaceAll(" ", "\n") +
        "\n第二题 " +
        example.prompt,
    ),
    hold: true,
  });
  rebuild(c);
  assert(!c.lessons[0]);
  const safe = (c.lessons[0] = { ...materialFor(c.pages[0], c), index: 0 });
  assert.equal(safe.example.prompt, questions[1].prompt);
  assert.equal(safe.questions[0].prompt, questions[2].prompt);
  c.active = 0;
  startQuestion(c, safe);
  saveDraft(safe, { draft: ["23"] });
  setHold(c, c.files.at(-1), false);
  rebuild(c);
  assert.equal(current(c.lessons[0]).prompt, questions[2].prompt);
  assert.deepEqual(c.lessons[0].session.draft, ["23"]);
  assert.equal(c.lessons[0].example.prompt, example.prompt);
});
test("全部模板被预留时回退阅读，其他资料中重复的原题也不进导读", () => {
  const c = fixture();
  const { example, questions } = local(c.pages[0]);
  c.files.push({
    ...file(
      "hold",
      "预留卷.txt",
      [example, ...questions].map((q) => q.prompt).join("\n"),
    ),
    hold: true,
  });
  c.files.push(file("duplicate", "教材.txt", "第3章 " + questions[0].prompt));
  rebuild(c);
  assert(!c.pages.some((p) => p.file === "duplicate"));
  assert.equal(materialFor(c.pages[0], c).questions.length, 0);
  assert.equal(analyze(c).find((t) => t.page === 0).canPractice, false);
});
test("按放映顺序定位，不依赖 slideN.xml 文件名", async () => {
  const zip = await JSZip.loadAsync(readFileSync("examples/课程课件.pptx"));
  const path = "ppt/presentation.xml";
  zip.file(
    path,
    (await zip.file(path).async("string")).replace(
      /(<p:sldId [^>]+\/>)(<p:sldId [^>]+\/>)/,
      "$2$1",
    ),
  );
  const f = await parse(
    "test.pptx",
    await zip.generateAsync({ type: "nodebuffer" }),
  );
  assert.match(f.results[0].text, /第5章/);
  assert.deepEqual(f.slideOrder, [2, 1]);
});
test("同卷多段只算一套，预留答案跟组，历史证据不会错指新页", () => {
  const c = fixture();
  let [t] = analyze(c, time);
  assert.deepEqual([t.files, t.papers, t.totalPapers, t.rank], [4, 2, 3, "S"]);
  c.files[2].bundle = "甲";
  c.files.push(file("f", "答案.txt", "第3章 TEST-RESERVED"));
  tagBatch(c, 5, { role: "答案", bundle: "甲", hold: true });
  rebuild(c);
  assert.equal(c.files[2].hold, true);
  assert(!JSON.stringify(c.pages).includes("TEST-RESERVED"));
  t = analyze(c)[0];
  assert.deepEqual([t.papers, t.totalPapers], [1, 2]);
  setHold(c, c.files[2], false);
  rebuild(c);
  assert(!c.pages.some((p) => p.file === "f"));
  c.pages[1].on = false;
  c.files[1].results[0].text += " 已校对";
  rebuild(c);
  assert.equal(c.pages[1].on, false);
  assert.equal(analyze(c)[0].files, 3);
});
test("排除标题延续到续页和长段，新的小节、章节或文件开始后恢复纳入", () => {
  const c = fixture();
  c.scope = "第 1～6、8 章，排除第 4 章浮点数";
  c.files = [
    {
      id: "f",
      name: "讲义.pdf",
      results: [
        "第1章 引言",
        "第4章 浮点数",
        "沿用上一页的例子，本页计算尾数、阶码与对阶结果。" + "甲".repeat(1700),
        "4.2 定点运算",
        "第4章 4.3 浮点数运算",
        "沿用上一页的示例。",
        "第7章 课外",
        "第8章 总结",
      ].map((text, i) => ({ text, loc: "第 " + i + " 页" })),
    },
    file("s", "第4章.txt", "定点运算"),
  ];
  rebuild(c);
  assert.deepEqual(
    c.pages.map((p) => p.on),
    [true, false, false, false, true, false, false, false, true, true],
  );
  assert.match(c.pages[2].reason, /沿用上文/);
  assert.doesNotMatch(JSON.stringify(c.groups), /尾数|浮点数|课外/);
  assert(!analyze(c).some((t) => t.refs.some((r) => !c.pages[r.id].on)));
});
test("小节范围支持中英文编号、章内连续小节、单独排除与续页", () => {
  const c = fixture();
  c.files = [
    file(
      "f",
      "讲义.txt",
      "第3章 3.1 加法\n第3章 3.2 减法\n第三节 乘法\n3.4 除法",
    ),
  ];
  c.files[0].results.push({ loc: "第 2 页", text: "沿用上页示例。" });
  for (const scope of ["只考3.2", "只考第3章第2节", "第三章第二节"]) {
    c.scope = scope;
    rebuild(c, true);
    assert.deepEqual(
      c.pages.filter((p) => p.on).map((p) => p.section),
      ["3.2"],
    );
  }
  c.scope = "3.2～3.4，排除3.3";
  rebuild(c, true);
  assert.deepEqual(
    c.pages.filter((p) => p.on).map((p) => p.section),
    ["3.2", "3.4", "3.4"],
  );
});
test("跨章文件冲突待定，明确排除不被文件名覆盖", () => {
  const c = fixture();
  c.files = [file("a", "第3章.txt", "第3章 运算\n第4章 浮点数")];
  rebuild(c, true);
  assert.equal(c.pages[1].on, false);
  assert.match(c.pages[1].reason, /冲突/);
  c.scope = "第3章，第4章不考";
  rebuild(c, true);
  assert.equal(c.pages[1].reason, "明确排除");
});
test("五种 Cache 目标分别归类并使用对应问题，排除和不适用条件停止出题", () => {
  const c = fixture();
  c.files = [
    "解释 Cache 直接映射的作用",
    "判断 Cache 是否采用直接映射",
    "计算 Cache 直接映射的地址划分",
    "求 Cache 直接映射的命中率",
    "计算 Cache 直接映射的平均访问时间",
  ].map((t, i) => file(String(i), "课件.txt", "第3章 " + t));
  rebuild(c);
  assert.equal(analyze(c).length, 5);
  const lessons = c.pages.map((p) => local(p));
  assert.deepEqual(
    lessons.map((l) => l.method),
    ["cacheRole", "cacheMapping", "cache", "cacheHit", "cacheTime"],
  );
  assert.equal(new Set(lessons.map((l) => l.questions[0].fields[0])).size, 5);
  for (const q of lessons[3].questions) {
    const [total, missed] = q.prompt.match(/\d+/g).map(Number);
    assert.equal(+q.answers[0], ((total - missed) * 100) / total);
  }
  for (const q of lessons[4].questions) {
    const [hit, rate, loss] = q.prompt.match(/\d+/g).map(Number);
    assert.equal(+q.answers[0], hit + ((100 - rate) * loss) / 100);
  }
  for (const text of [
    "不考 LL(1)，只讨论 LR(1)",
    "Cache 直接映射按字编址",
    "两级 Cache 平均访问时间",
    "Cache 地址划分，条件不足",
    "Cache 二路组相联地址划分",
  ])
    assert.equal(local({ text }), null);
});
test("单位大小写、集合与不同位置的可空符号按各自规则评分", () => {
  const q = { answers: ["MW"], fields: ["单位"], steps: ["兆瓦"] };
  assert.equal(grade(q, ["mW"]).length, 1);
  assert.notEqual(
    local({ text: "Cache 本节不讨论直接映射，只考二路组相联。" })?.method,
    "cache",
  );
  const ll = local({ text: "构造 LL(1) 预测分析表" });
  assert.deepEqual(ll.example.answers, ["A b", "a", "ε", "A b"]);
  assert.throws(() => grade(ll.questions[0], ["1"]));
  assert.deepEqual(grade(ll.example, ["Ab", "a", "ε", "A b"]), []);
  assert.deepEqual(
    local({ text: "求 FIRST 与 FOLLOW 集" }).questions[0].answers,
    ["d,ε", "c", "#"],
  );
  assert.deepEqual(
    grade(local({ text: "NFA 转 DFA" }).example, ["{1,0}", "2,1"]),
    [],
  );
  for (const q of local({ text: "电阻串联电路" }).questions) {
    const [u, r, s] = [...q.prompt.matchAll(/(\d+) (?:V|Ω)/g)].map((m) =>
      Number(m[1]),
    );
    assert.deepEqual(q.answers.map(Number), [
      r + s,
      u / (r + s),
      (u * s) / (r + s),
    ]);
  }
});
test("模型即使返回矛盾答案也没有判分权限", async (t) => {
  process.env.AI_ENDPOINT = "http://127.0.0.1/api/chat";
  process.env.AI_MODEL = "mock";
  const fake = {
    concept: "串联",
    intro: "提示",
    points: ["步骤一", "步骤二"],
    questions: [{ answer: "999" }],
  };
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ message: { content: JSON.stringify(fake) } }),
  );
  const l = await aiLesson({ text: "串联电阻的电流" });
  assert.equal(l.method, "series");
  assert(!JSON.stringify(l).includes("999"));
  assert.equal((await aiLesson({ text: "题目" })).questions.length, 0);
});
test("答题视图隔离答案、跨资料选未见题、帮助和延时复测有区别", () => {
  const c = fixture();
  c.active = 0;
  const l = { ...local(c.pages[0]), index: 0 };
  c.lessons[0] = l;
  startQuestion(c, l);
  const v = JSON.stringify(practiceView(c, l));
  assert.doesNotMatch(v, /answers|example|steps|history|pages|correct|clips/);
  requestHelp(l, { action: "hint", draft: ["12", "", ""] });
  assert.equal(l.session.draft[0], "12");
  const first = current(l);
  submit(c, l, { answers: first.answers, confidence: 3 }, time);
  assert.equal(analyze(c, time)[0].state, "待换题");
  const next = { ...local(c.pages[1]), index: 0 };
  c.active = 1;
  startQuestion(c, next);
  assert.notEqual(current(next).prompt, first.prompt);
  submit(
    c,
    next,
    { answers: current(next).answers, confidence: 3 },
    time + 1000,
  );
  assert.equal(analyze(c, time)[0].state, "待复测");
  assert.equal(analyze(c, time)[0].passed, 1);
  startQuestion(c, next, true);
  submit(
    c,
    next,
    { answers: current(next).answers, confidence: 4 },
    time + day + 1001,
  );
  assert.equal(analyze(c, time)[0].state, "已复测");
  startQuestion(c, next, true);
  submit(
    c,
    next,
    { answers: ["0", "0", "0"], confidence: 4 },
    time + day + 2000,
  );
  assert.equal(analyze(c, time)[0].state, "需补习");
  assert.equal(analyze(c, time)[0].highErrors, 1);
  setHold(c, c.files[0], true);
  rebuild(c);
  assert.equal(analyze(c, time)[0].attempts, 3);
});
test("旧课原本误套用的 Cache 地址题不再计入命中率", () => {
  const c = fixture();
  c.studySchema = 2;
  c.active = 0;
  c.pages[0].text = "求 Cache 直接映射的命中率";
  const l = (c.lessons[0] = { ...local({ text: "Cache 直接映射" }), index: 0 });
  startQuestion(c, l);
  submit(c, l, { answers: current(l).answers });
  upgrade(c);
  assert.equal(c.lessons[0].method, "cacheHit");
  assert.equal(analyze(c).find((t) => t.method === "cacheHit").attempts, 0);
  assert.equal(c.history.length, 1);
});
test("旧课程保留历史快照，停用旧 AI 评分键", () => {
  const c = fixture();
  c.history = [{ id: 0, prompt: "旧题" }];
  c.lessons[0] = {
    stage: "practice",
    source: "AI 精讲",
    questions: [{ answers: ["999"] }],
  };
  upgrade(c);
  assert.equal(c.history[0].verified, false);
  assert.equal(c.lessons[0].stage, "lesson");
  assert(!JSON.stringify(c.lessons).includes("999"));
});
test("15 小时、90 分钟、0 分钟、考试已过与两门课共享时段", () => {
  assert.throws(() => configuration({ ...conf, exam: time }, time));
  assert.throws(() => configuration({ ...conf, end: 360 }, time));
  const a = schedule(topics, conf, time);
  assert(a.used > 800);
  assert(a.used <= 900);
  assert(a.tasks.some((t) => t.rest));
  const days = Map.groupBy(a.tasks, (t) => new Date(t.start).getDate());
  assert.equal(days.size, 3);
  for (const ts of days.values())
    assert(ts.reduce((s, t) => s + t.minutes, 0) <= 300);
  const b = schedule(topics, { ...conf, budget: 90 }, time, a.tasks);
  assert(b.used > 0 && b.used <= 90);
  assert(b.deferred.length > 0);
  const tasks = [...a.tasks, ...b.tasks].sort((x, y) => x.start - y.start);
  for (let i = 1; i < tasks.length; i++)
    assert(tasks[i].start >= tasks[i - 1].end);
  assert.equal(schedule(topics, { ...conf, budget: 0 }, time).tasks.length, 0);
  assert.equal(schedule(topics, conf, conf.exam + 1).tasks.length, 0);
  assert.equal(schedule(topics, conf, conf.exam - 1).tasks.length, 0);
});
test("共享预算按考试先后分配，每天含已用和休息不超限，实耗只扣一次", () => {
  const courses = [2, 1].map((i) => ({
    course: {
      id: String(i),
      exam: { ...conf, daily: 60, budget: 60, exam: time + i * day },
    },
    topics: topics.slice(0, 2).map((t) => ({ ...t, minutes: 25 })),
  }));
  planCourses(courses, 60, time);
  const [{ course: later }, { course: earlier }] = courses;
  assert.equal(earlier.plan.used, 50);
  assert(later.plan.tasks[0].start >= time + day);
  assert(finishTask(earlier, "0", time, 4));
  assert.equal(finishTask(earlier, "0", time, 4), false);
  assert.equal(earlier.exam.budget, 56);
  assert.equal(earlier.completed[0].estimated, 25);
  planCourses(courses, 60, time);
  const tasks = [...later.plan.tasks, ...earlier.plan.tasks].sort(
    (a, b) => a.start - b.start,
  );
  const today = tasks.filter((t) => t.start < time + day);
  assert.equal(
    today.reduce((n, t) => n + t.minutes, 4),
    54,
  );
  for (let i = 1; i < tasks.length; i++)
    assert(tasks[i].start >= tasks[i - 1].end);
  assert.throws(() => planCourses(courses, -1, time));
  planCourses(courses, null, time);
  assert(later.plan.tasks[1].start < time + day);
});
test("缩时保留完成项，重复完成不扣时，复测不得越过考期", () => {
  const c = { exam: { ...conf, budget: 240 } };
  c.plan = schedule(topics, c.exam, time);
  c.plan.version = 1;
  assert(finishTask(c, "0", time));
  c.exam.budget = 90;
  c.plan = schedule(topics, c.exam, time, [], c.completed);
  assert.equal(finishTask(c, "0", time), false);
  assert.equal(c.completed.length, 1);
  assert.equal(c.exam.budget, 90);
  assert.equal(
    schedule([{ ...topics[0], due: conf.exam + 1 }], conf, time).tasks.length,
    0,
  );
});
import { linkTopics, updateLinks } from "../src/dependencies.js";
test("共享前置只排一次，依赖可调整，循环与失效来源不会误排", () => {
  const c = {};
  const [base, ll, last] = linkTopics([
    { ...topics[0], method: "first", rank: "C" },
    { ...topics[1], method: "ll", rank: "S" },
    { ...topics[2], rank: "A" },
  ]);
  const graph = [base, ll, last];
  updateLinks(c, graph, last.id, [base.id, base.id]);
  linkTopics(graph, c.dependencies);
  assert.deepEqual(last.needed, [base.id]);
  assert.throws(() => updateLinks(c, graph, base.id, [ll.id]), /循环/);
  assert.throws(() => updateLinks(c, graph, base.id, ["missing"]), /编号/);
  const a = schedule(graph, conf, time);
  assert.deepEqual(
    a.tasks.filter((x) => !x.rest).map((t) => t.topic),
    ["0", "1", "2"],
  );
  assert(a.tasks[1].start >= a.tasks[0].end);
  const b = schedule(graph, { ...conf, budget: 15 }, time);
  assert.equal(b.tasks.length, 0);
  assert.equal(b.deferred.filter((t) => t.why.includes("前置")).length, 2);
  const hidden = linkTopics([last], c.dependencies);
  assert.equal(schedule(hidden, conf, time).tasks.length, 0);
  const course = fixture();
  course.files.forEach((f) => setHold(course, f, true));
  rebuild(course);
  assert.deepEqual(analyze(course), []);
});
test("当天已用分钟计入上限，提前复测与重复提交均不扣时", () => {
  const c = { exam: { ...conf, daily: 30 } };
  c.plan = { ...schedule(topics, c.exam, time), version: 1 };
  assert(finishTask(c, "0", time));
  assert.equal(finishTask(c, "0", time), false);
  assert(
    schedule(topics, c.exam, time, [], c.completed).tasks[0].start >=
      time + day,
  );
  c.plan = {
    ...schedule([{ ...topics[0], due: time + day }], c.exam, time),
    version: 2,
  };
  assert.equal(finishTask(c, "0", time), false);
});
test("预留组不会静默跳过已经用于学习的重复文件", () => {
  const c = fixture();
  c.files.push({ ...c.files[0], duplicate: true });
  assert.throws(
    () => tagBatch(c, 5, { role: "试卷", bundle: "甲", hold: true }),
    /重复/,
  );
});
test("猜对不计入独立通过，校对前的作答不能证明新版本通过间隔复测", () => {
  const c = fixture();
  c.active = 0;
  let l = { ...local(c.pages[0]), index: 0 };
  c.lessons[0] = l;
  startQuestion(c, l);
  submit(c, l, { answers: current(l).answers, confidence: 1 }, time);
  assert.equal(analyze(c, time)[0].passed, 0);
  assert.equal(analyze(c, time)[0].state, "待换题");
  startQuestion(c, l, true);
  submit(c, l, { answers: current(l).answers, confidence: 4 }, time + 500);
  c.files[0].results[0].text += " 重新校对";
  rebuild(c);
  c.active = 0;
  l = { ...local(c.pages[0]), index: 0 };
  c.lessons[0] = l;
  startQuestion(c, l);
  submit(
    c,
    l,
    { answers: current(l).answers, confidence: 4 },
    time + day + 1000,
  );
  assert.equal(analyze(c, time)[0].state, "待复测");
  assert.equal(analyze(c, time)[0].passed, 1);
});
test("未校对的 OCR 不从旧课程恢复练习", () => {
  const c = fixture();
  c.files[0].results[0].ocr = true;
  delete c.pages[0].unverified;
  c.lessons[0] = { ...local(c.pages[0]), index: 0, stage: "practice" };
  upgrade(c);
  assert.equal(c.lessons[0].questions.length, 0);
  assert.equal(c.lessons[0].stage, "lesson");
});
test("移除首次答题的来源后，保留新题记录并重新等待验证", () => {
  const c = fixture();
  for (const [page, at] of [
    [0, time],
    [1, time + day],
  ]) {
    c.active = page;
    const l = { ...local(c.pages[page]), index: 0 };
    c.lessons[page] = l;
    startQuestion(c, l);
    submit(c, l, { answers: current(l).answers, confidence: 3 }, at);
  }
  assert.equal(analyze(c, time + day)[0].state, "已复测");
  setHold(c, c.files[0], true);
  rebuild(c);
  const updated = analyze(c, time + day)[0];
  assert.equal(updated.passed, 1);
  assert.equal(updated.state, "待复测");
});
test("预留文件失败保留用途，校对后的新来源可以再次排入计划", () => {
  const c = fixture();
  c.files.push({ ...file("bad", "预留卷.pdf", ""), failed: true });
  tagBatch(c, 5, { role: "试卷", bundle: "新卷", hold: true });
  assert(c.files[5].hold);
  assert.equal(c.files[5].bundle, "新卷");
  const done = [{ topic: "0", source: "old", at: time, minutes: 20 }];
  assert.equal(
    schedule([{ ...topics[0], source: "old" }], conf, time, [], done).tasks
      .length,
    0,
  );
  assert.equal(
    schedule([{ ...topics[0], source: "new" }], conf, time, [], done).tasks
      .length,
    1,
  );
});
