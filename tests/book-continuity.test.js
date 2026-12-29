import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { syllabus, writeSection } from "../src/reader.js";
import { analyze } from "../src/topics.js";
import { saveTeacher } from "../src/teacher.js";

const allow = () => false;
function course(...texts) {
  return {
    id: "synthetic",
    name: "合成课",
    groups: [{}],
    lessons: {},
    history: [],
    files: [{ id: "f", name: "课堂讲义", role: "课件" }],
    pages: texts.map((text, id) => ({
      id,
      ch: id + 1,
      file: "f",
      name: "合成讲义",
      loc: id + 1,
      on: true,
      text,
    })),
  };
}
const parts = (c, blocked = allow) =>
  syllabus(c, blocked).chapters.flatMap((ch) => ch.sections);
const sample = () =>
  course(
    "热量是指因温差传递的能量。",
    "热量传递\n学习目标：区分传导和对流。",
    "热传导\n观察热量传输方向。",
    "隔热\n识别空气层的作用。",
  );
function model(t) {
  process.env.AI_ENDPOINT = "http://localhost/api/chat";
  process.env.AI_MODEL = "synthetic";
  const sent = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "http://localhost/api/chat");
    const { messages, format } = JSON.parse(options.body);
    const content = messages[1].content;
    const block = format.required.includes("quote");
    sent.push(block ? content : JSON.parse(content));
    const result = block
      ? { quote: content.slice(0, 12), summary: content.slice(-12) }
      : {
          goal: "已讲目标" + sent.length,
          basics: "从原理开始",
          steps: "从温差找方向",
          example: "水杯散热",
          pitfall: "注意温差",
          recall: "怎样找方向？",
        };
    return Response.json({ message: { content: JSON.stringify(result) } });
  });
  return sent;
}

test("主资料和教师课件优先，不改变原有目录，过期教师标记不沿用", async (t) => {
  const sent = model(t);
  const c = course(
    "热平衡是指温度不再改变的状态。",
    "热传递是指热量迁移的现象。",
    "温差是指两物体的温度之差。",
    "热平衡用于描述物体温度状态。",
    "你能找出温差吗？",
  );
  c.files.push(
    { id: "q", role: "作业", main: true },
    { id: "b", role: "教材" },
    { id: "m", role: "教材", main: true },
  );
  c.pages.forEach((p, i) => {
    p.ch = 1;
    p.file = ["q", "b", "f", "m", "q"][i];
  });
  const topics = analyze(c);
  const topic = topics.find((x) => x.refs.some((r) => r.id === 2));
  saveTeacher(c, topics, [
    {
      topic: topic.id,
      status: "明确重点",
      source: 2,
      note: "不要把这段私人备注发送给模型",
    },
  ]);
  const [s] = parts(c);
  assert.deepEqual(
    s.rows.map((r) => r.id),
    [1, 2, 3, 0, 4],
  );
  assert.equal(s.rows[1].teacher, "明确重点");
  await writeSection(c, s.key, allow);
  assert.match(sent[0].来源顺序[1], /明确重点/);
  assert.doesNotMatch(JSON.stringify(sent), /私人备注/);
  c.pages[2].text += "两者单位相同。";
  assert.equal(parts(c)[0].rows[1].teacher, undefined);
  assert.equal(parts(c)[0].lesson, undefined);
});

test("39 节目录保留课务页、原编号和题目顺序，主资料标记只影响串讲", () => {
  const c = course(
    ...Array.from({ length: 312 }, (_, i) =>
      i % 8 === 0
        ? `课程安排：第 ${i} 期教学日历。`
        : `原始段落 ${i} 的合成原理。`,
    ),
  );
  c.files.push({ id: "b", role: "教材" }, { id: "q", role: "作业" });
  for (const p of c.pages) {
    p.ch = 1;
    if (p.id % 8 === 1) p.file = "q";
    else if (p.id % 8 === 2) p.file = "b";
  }
  const ids = () => parts(c).map((s) => s.rows.map((r) => r.id));
  const expected = c.pages
    .filter((p) => p.file !== "q")
    .concat(c.pages.filter((p) => p.file === "q"))
    .map((p) => p.id);
  const initial = ids();
  assert.equal(initial.length, 39);
  assert.deepEqual(initial.flat(), expected);
  c.files[1].main = true;
  assert.deepEqual(ids(), initial);
  assert.equal(parts(c)[0].objective.id, 2);
});

test("整课逐节重启：只接续已生成的两节、不传作答和后文正文，末节不预告", async (t) => {
  const sent = model(t);
  let c = sample();
  c.history.push({ mine: "私人作答" });
  c.pages[1].text += "下节未公开正文。";
  const keys = parts(c).map((s) => s.key);
  for (const key of keys) {
    await writeSection(c, key, allow);
    c = JSON.parse(JSON.stringify(c));
    await writeSection(c, key, allow);
  }
  assert.equal(sent.length, 4);
  assert.deepEqual(sent[0].前文已讲非掌握记录, []);
  assert.equal(sent[0].下节目标仅预告, "区分传导和对流");
  assert.doesNotMatch(JSON.stringify(sent[0]), /未公开正文|私人作答/);
  assert.deepEqual(
    sent[3].前文已讲非掌握记录.map((x) => x.目标),
    ["已讲目标2", "已讲目标3"],
  );
  assert.equal(sent[3].下节目标仅预告, undefined);
  assert.equal(parts(c).filter((s) => s.lesson).length, 4);
  assert.equal(c.history.length, 1);
  c.reader[keys[0]].goal = "重写第一节";
  assert.deepEqual(
    parts(c).map((s) => !!s.lesson),
    [true, false, false, false],
  );
});

test("预告、前置链和角色变化拒绝旧请求；范围外、未校对、答案和预留不入上下文", async (t) => {
  const sent = model(t);
  const c = sample();
  const original = parts(c);
  c.pages[1].text += "新目标";
  await assert.rejects(writeSection(c, original[0].key, allow), /变化/);
  assert.notEqual(parts(c)[3].key, original[3].key);
  const old = parts(c)[0].key;
  c.files[0].role = "教材";
  assert.notEqual(parts(c)[0].key, old);
  const hidden = course(
    "正常内容保留原文。",
    "范围外不可入模。",
    "未校对不可入模。",
    "答案不可入模正文。",
    "预留不可入模正文。",
    "隔离不可入模正文。",
  );
  hidden.files.push(
    { id: "a", role: "答案" },
    { id: "h", role: "试卷", hold: true },
  );
  hidden.pages[1].on = false;
  hidden.pages[2].unverified = true;
  hidden.pages[3].file = "a";
  hidden.pages[4].file = "h";
  const blocked = (text) => text.includes("隔离不可");
  const rows = parts(hidden, blocked);
  assert.equal(rows.length, 1);
  await writeSection(hidden, rows[0].key, blocked);
  assert.doesNotMatch(JSON.stringify([sent, rows]), /不可入模/);
});

test("同节新义立即停止旧义引用，单符号不匹配单词，无歧义时恢复依赖", async (t) => {
  const sent = model(t);
  const c = course(
    "介质：传播波动所需的物质。A 表示横截面积。",
    "介质：存放数据的设备。DATA 用于记录数据。",
    "本节讨论介质的应用与 A 的测量。",
  );
  const [, second, third] = parts(c);
  assert.deepEqual(second.ambiguous, ["介质"]);
  assert.deepEqual(second.background, []);
  assert.deepEqual(
    third.conflicts[0].variants.map((v) => v.id),
    [0, 1],
  );
  assert.deepEqual(
    third.background.map((v) => v.term),
    ["A"],
  );
  await writeSection(c, second.key, allow);
  assert.deepEqual(sent[0].同名待辨勿沿用, ["介质"]);
  assert.deepEqual(sent[0].已出现的术语, []);
  assert.doesNotMatch(JSON.stringify(sent), /传播波动/);
  c.pages[1].on = false;
  assert.equal(parts(c)[1].conflicts.length, 0);
  assert.ok(syllabus(c, allow).dependencies.some((d) => d.term === "介质"));
});

test("精读断点只恢复连续核引块，隔离变化重新摘要，整合后旧后节失效", async (t) => {
  const sent = model(t);
  const c = sample();
  c.pages[0].text += "传导过程遵循温差方向。".repeat(225) + "末尾限定";
  const [a, b] = parts(c);
  await writeSection(c, a.key, allow);
  await writeSection(c, b.key, allow);
  await writeSection(c, a.key, allow, true);
  assert.equal(parts(structuredClone(c))[0].done, 1);
  c.readNotes[a.key][0].summary = "不再允许的摘要";
  const blocked = (s) => s.includes("不再允许");
  assert.equal(parts(c, blocked)[0].done, 0);
  await writeSection(c, a.key, blocked, true);
  assert.equal(parts(c)[0].done, 1);
  await writeSection(c, a.key, allow, true);
  assert.equal(parts(c)[0].done, 2);
  await writeSection(c, a.key, allow, true);
  assert.match(JSON.stringify(sent.at(-1)), /末尾限定/);
  assert.equal(parts(c)[0].lesson.deep, true);
  assert.equal(parts(c)[1].lesson, undefined);
  assert.equal(c.readNotes[a.key], undefined);
});

test("阅读和 Markdown 展示同一接续、来源、消歧与预告；取消批量授权不请求", async (t) => {
  model(t);
  const c = course(
    "介质：传播波动所需的物质。",
    "介质：存放数据的设备。",
    "讨论介质在不同场景的应用。",
    "识别介质的不同用途。",
  );
  await writeSection(c, parts(c)[0].key, allow);
  c.syllabus = syllabus(c, allow);
  let blob,
    consent,
    requests = 0;
  const context = vm.createContext({
    c,
    list: { ai: true, courses: [] },
    h: String,
    ref: (p) => p.name,
    btn: () => "",
    localStorage: { getItem: () => parts(c)[2].key, setItem() {} },
    document: { addEventListener() {}, createElement: () => ({ click() {} }) },
    Blob,
    URL: {
      createObjectURL(x) {
        blob = x;
        return "blob:test";
      },
    },
    setTimeout() {},
    confirm(text) {
      consent = text;
      return false;
    },
    action() {
      requests++;
    },
  });
  for (const file of ["tutor", "cloud"])
    vm.runInContext(
      readFileSync(new URL(`../public/${file}.js`, import.meta.url), "utf8"),
      context,
    );
  context.todayPanel = () => "";
  const html = context.readerView();
  context.downloadBook();
  for (const text of [html, await blob.text()]) {
    for (const label of [
      "已讲目标1",
      "同名待辨",
      "存放数据",
      "传播波动",
      "下一节目标",
      "合成讲义",
    ])
      assert.ok(text.includes(label), label);
  }
  await context.readerAction("writeCourse", 0);
  assert.match(consent, /3 次请求/);
  assert.match(consent, /最近两节 AI/);
  assert.equal(requests, 0);
});
