import test from "node:test";
import assert from "node:assert/strict";
import { rebuild } from "../src/intake.js";
import { isolation, paperEvidence } from "../src/papers.js";
import { setHold } from "../src/topics.js";
import { availableLesson, questionKey } from "../src/questions.js";
import { local } from "../src/learn.js";

const stem = "蓝鲸测量站在连续三个夜晚接收脉冲，求信号传播时延。";
const file = (id, name, text, extra = {}) => ({
  id,
  name,
  warnings: [],
  results: [{ loc: "页1", text }],
  ...extra,
});
const paper = (extra = {}) =>
  file("p", "2025期末试卷A.txt", `1. ${stem}\n2. 写出校验条件。`, extra);
function course(...files) {
  const c = { files, scope: "", groups: [], lessons: {}, history: [] };
  rebuild(c);
  return c;
}

test("未确认范围也能看到原件：先导入再预留不能变回独立盲测，旧页面与重启亦然", () => {
  let c = course(paper());
  assert(c.pages.length && !c.groups.length);
  c.pages[0].on = false;
  setHold(c, c.files[0], true);
  rebuild(c);
  assert.equal(c.files[0].exposed, true);
  c = JSON.parse(JSON.stringify(c));
  rebuild(c, true);
  assert.equal(c.files[0].exposed, true);
  assert.deepEqual(c.pages, []);
  const old = {
    files: [paper({ hold: true })],
    pages: [{ id: 0, file: "p", text: stem }],
    lessons: {},
    scope: "",
  };
  rebuild(old);
  assert.equal(old.files[0].exposed, true);
  const clean = course(paper({ hold: true }));
  rebuild(clean);
  assert(!clean.files[0].exposed && !clean.files[0].blindUnsafe);
});

test("同组扫描图、采集包共享图片与空白原页不可当独立卷，不能误封无关图", () => {
  const image = file("img", "图.jpg", "", { kind: "jpg" });
  const packet = file("b", "采集.bspot", "新题目", { bundle: "甲" });
  packet.results[0].question = {
    images: [image.id],
    stem: "新题目",
    options: [],
  };
  const duplicate = { ...image, results: [], duplicate: true, packetId: "b" };
  const unrelated = file("other", "图2.jpg", "另一幅图的注释", { kind: "jpg" });
  const c = course(image, unrelated);
  const held = paper({ hold: true, bundle: "甲" });
  c.files.push(packet, held, duplicate);
  rebuild(c);
  assert(held.blindUnsafe && held.exposed);
  assert(image.overlap && packet.overlap && !unrelated.overlap);
  assert.deepEqual(
    c.pages.map((p) => p.file),
    ["other"],
  );
  const restored = JSON.parse(JSON.stringify(c));
  rebuild(restored);
  assert(restored.files.find((f) => f.id === "p").blindUnsafe);
  for (const extra of [
    { kind: "png" },
    { images: 1 },
    { originalResults: [{ text: "" }] },
    { results: [{ text: stem, ocr: true }] },
    { results: [{ text: "" }] },
  ])
    assert(course(paper({ hold: true, ...extra })).files[0].blindUnsafe);
  setHold(c, held, false);
  rebuild(c);
  assert(!image.overlap && !packet.overlap);
});

test("近似版本、重排及历史页仅使相应预留卷失去独立性，不因主题相同误封", () => {
  const variant = "蓝鲸测量站连续三个夜晚接收脉冲，请计算信号传播时延。";
  const lecture = file("l", "课件.txt", `第4题（10分）${variant}`);
  const safe = file("s", "讲义.txt", "传播时延和传输时延有哪些不同？");
  const c = course(lecture, safe);
  const held = paper({ hold: true });
  const other = file(
    "b",
    "2024试卷B.txt",
    "1. 从矩阵的秩推导自由变量的个数。",
    { hold: true },
  );
  const reorder = file(
    "r",
    "习题.txt",
    "求信号传播时延。蓝鲸测量站在连续三个夜晚，接收脉冲",
  );
  const revised = file("v", "旧资料.txt", "当前看似无关", {
    originalResults: [{ text: variant }],
  });
  const partial = file("x", "版本试卷.txt", "与试卷关联的其他内容");
  partial.results.push({
    loc: "页2",
    text: "改写后",
    revisions: [{ text: stem }],
  });
  c.files.push(other, held, reorder, revised, partial);
  c.groups = [{}];
  rebuild(c);
  assert(
    lecture.overlap && reorder.overlap && revised.overlap && partial.overlap,
  );
  assert(held.exposed && !other.exposed && !safe.overlap);
  assert.deepEqual(
    c.pages.map((p) => p.file),
    ["s"],
  );
  assert.deepEqual(paperEvidence(c), []);
  const blocked = isolation(c.files);
  assert(blocked(variant) && blocked(reorder.results[0].text));
  assert(!blocked("第1章 综合题：信号传播时延"));
  assert(
    !course(paper({ hold: true }), file("new", "资料.txt", variant)).files[0]
      .exposed,
  );
});

test("分文件短答案按卷名、题号与明确答案语境隔离，普通数字和不同卷别保留", () => {
  const key = file("key", "2025 年期末 A 卷参考答案.txt", "1. Ｂ\n第2题：42");
  const c = course(key);
  const held = paper({ hold: true });
  const notes = file("notes", "复习卡.txt", "第2题答案：42");
  const copy = file("copy", "截图摘录.txt", "2. 42\n1. B");
  const other = file("other", "2025期末试卷B答案.txt", "1. D\n2. 35");
  const safe = file("safe", "讲义.txt", "B 组共有 42 个结点。\n第3题答案：42");
  c.files.push(held, notes, copy, other, safe);
  rebuild(c);
  assert(key.overlap && notes.overlap && copy.overlap && held.exposed);
  assert(!other.overlap && !safe.overlap);
  const blocked = isolation(JSON.parse(JSON.stringify(c.files)));
  for (const text of [
    "答案：B",
    "第２题（3分）参考答案：４２。",
    "板书：正确答案为 B",
    '{"answer":"42"}',
  ])
    assert(blocked(text), text);
  for (const text of [
    "B",
    "42",
    "42.5",
    "答案：420",
    "答案：Blue",
    "第3题答案：42",
    "变量 B 的值为 42",
  ])
    assert(!blocked(text), text);
  setHold(c, held, false);
  rebuild(c);
  assert(!key.overlap && !notes.overlap && !isolation(c.files)("答案：B"));
});

test("旧讲义、已见题键及原页近似模板触发定向失效，不能把其他参数的题清空", () => {
  const source = file("s", "课件.txt", "第3章 Cache 直接映射");
  const c = course(source);
  const { questions } = local(c.pages[0]);
  const [first, second] = questions;
  const key = questionKey(first);
  const held = paper({ hold: true });
  const templatePaper = file("t", "试卷B.txt", "1. 课程小测的其他问题", {
    hold: true,
    originalResults: [
      { text: `3. ${first.prompt.replace("数据容量", "的容量")}` },
    ],
  });
  c.files.push(held, templatePaper);
  c.seen = [key];
  c.overview = { intro: stem };
  c.lessons[0] = { ...local(c.pages[0]), intro: stem };
  rebuild(c);
  assert(held.exposed && templatePaper.exposed);
  assert.equal(c.overview, null);
  assert.deepEqual(c.lessons, {});
  assert(c.reserved.includes(key));
  assert(!c.reserved.includes(questionKey(second)));
  const kept = availableLesson(c, c.pages[0]);
  assert(kept.questions.some((q) => q.prompt === second.prompt));
  assert(!JSON.stringify(kept).includes(first.prompt));
});

test("已考卷重新排序后作为另一份预留导入，不得认作新的独立卷", () => {
  const c = course(paper({ hold: true }));
  c.examPapers = ["p"];
  const copy = file("copy", "试卷重排.txt", `1. 写出校验条件。\n2. ${stem}`, {
    hold: true,
  });
  c.files.unshift(copy);
  rebuild(c);
  assert(copy.exposed);
});

test("近似卷的另一批答案也要拦截；关联前已可读的解析使对应原卷失去独立性", () => {
  const c = course(file("l", "讲义.txt", "参考答案：另批独有解析标志"));
  const held = paper({ hold: true });
  const version = file("v", "试卷补录.txt", `2. ${stem}\n3. 还有其他问题。`, {
    bundle: "另批",
  });
  const key = file("a", "另批答案.txt", "1. C\n2. 另批独有解析标志", {
    bundle: "另批",
  });
  c.files.push(key, held, version);
  rebuild(c);
  assert(c.files[0].overlap && version.overlap && key.overlap && held.exposed);
  assert(isolation(c.files)("答案：C"));
  assert.deepEqual(c.pages, []);
});

test("同一行多题、编号短题干和换序选项可拦；不凭编号下的首个单词或通用名词拦截", () => {
  const blocked = isolation([
    file("key", "参考答案.txt", "1.B 2.C 3.D", { hold: true }),
    file(
      "p",
      "试卷.txt",
      "1. 请说明峰值保持电路误差。\n第3题（4分）求平均值\n4. 选择正确项\nA. 山茶树\nB. 银杏树\nC. 枫叶树",
      { hold: true },
    ),
  ]);
  for (const text of [
    "第2题答案：C",
    "答案：A；参考答案：D",
    "请说明峰值保持电路的误差。",
    "第3题 求平均值",
    "选择正确项\nA. 银杏树\nB. 枫叶树\nC. 山茶树",
  ])
    assert(blocked(text), text);
  for (const text of [
    "1. B 组的样本数据。",
    "第1题答案：C",
    "统计学中如何求平均值",
    "A. 山茶树",
    "3. 求标准差",
  ])
    assert(!blocked(text), text);
});


test("预留卷仅与解题步骤重合时，替换例题并移除对应练习，保留其他变式", () => {
  const source = file("s", "讲义.txt", "第1章 电路原理：欧姆定律 U=IR，根据电阻与端电压求电流。");
  const { example, questions } = local({ text: source.results[0].text });
  const held = file("p", "试卷.txt", `1. ${example.steps[0]}
2. ${questions[1].steps[0]}`, { hold: true });
  const c = course(source, held);
  const blocked = isolation(c.files);
  assert(!blocked(example.prompt) && blocked(JSON.stringify(example)));
  for (const q of [example, questions[1]]) assert(c.reserved.includes(questionKey(q)));
  const safe = availableLesson(c, c.pages[0]);
  assert.deepEqual(safe.example, questions[0]);
  assert.deepEqual(safe.questions, questions.slice(2));
  assert(!blocked(JSON.stringify(safe)));
  assert(!held.exposed);
});
