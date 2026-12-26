import test from "node:test";
import assert from "node:assert/strict";
import { rebuild } from "../src/intake.js";
import { analyze, setHold } from "../src/topics.js";
import { paperEvidence, parseItems, isolation } from "../src/papers.js";
import { aiOverview, aiLesson } from "../src/model.js";
import { guide } from "../src/learn.js";

const file = (id, name, text, extra = {}) => ({
  id,
  name,
  warnings: [],
  results: [{ text, loc: "第 1 页" }],
  ...extra,
});
const text =
  "第3章 综合题\n1.（10分）分析下列电路。\n（1）用欧姆定律求电压。\n（2）计算串联电阻的电流。\n2. 判断题 线性电阻的阻值恒定吗？";
const secret = "推导 HIDDEN_EXAM_MARK 的所有步骤";
const answer = "HIDDEN_KEY_MARK";
function fixture() {
  const c = {
    files: [
      file("a", "2025年试卷A.txt", text),
      file("b", "试卷B.txt", "第3章 计算题\n1.（5分）欧姆定律的应用。"),
      file("copy", "试卷A副本.txt", text.replaceAll(" ", "　")),
      file("h", "预留试卷.txt", "第3章\n第1题（8分）" + secret, {
        hold: true,
        bundle: "预留",
      }),
      file("j", "参考答案.txt", "1. " + answer, { hold: true, bundle: "预留" }),
      file("k", "讲义.txt", "第3章 例题：" + secret + "\n解答：" + answer),
      file("z", "独立答案.txt", "1. 额外答案标记"),
    ],
    groups: [{}],
    scope: "第3章",
    history: [],
    lessons: {},
  };
  rebuild(c);
  return c;
}
test("三套卷、全角副本、预留组与独立答案，分母为二，综合分值只记一次", () => {
  const c = fixture(),
    papers = paperEvidence(c);
  assert.equal(papers.length, 2);
  const a = papers.find((x) => x.year === 2025);
  assert.equal(a.knownPoints, 10);
  assert.equal(a.unknownPoints, 1);
  assert.equal(a.questions[0].number, "1");
  assert.equal(a.questions[0].type, "综合题");
  assert.deepEqual(
    a.questions[0].children.map((q) => q.number),
    ["1", "2"],
  );
  assert.deepEqual(a.questions[0].methods.sort(), ["ohm", "series"]);
  assert.equal(a.questions[1].points, null);
  assert.equal(papers.find((x) => x.year !== 2025).year, null);
  assert(analyze(c).every((t) => t.totalPapers === 2));
  assert.doesNotMatch(
    JSON.stringify([c.pages, c.groups, papers, analyze(c)]),
    /HIDDEN_|额外答案标记/,
  );
  const restored = JSON.parse(JSON.stringify(c));
  rebuild(restored);
  assert.deepEqual(paperEvidence(restored), papers);
});
test("跨页题保留两个定位，未知题号与分值留空，父题缺分时汇总明确的小题", () => {
  const items = parseItems([
    { text: "3、计算题\n（1）第一问（3分）", loc: "页1", id: 0 },
    { text: "续上题\n（2）第二问（4分）", loc: "页2", id: 1 },
  ]);
  assert.equal(items[0].points, 7);
  assert.deepEqual(
    items[0].refs.map((r) => r.loc),
    ["页1", "页2"],
  );
  assert.equal(items[0].children[0].stem, "第一问\n续上题");
  const [unknown] = parseItems([{ text: "解释什么是电阻", loc: "段 1" }]);
  assert.equal(unknown.number, null);
  assert.equal(unknown.points, null);
});
test("临时预留清除派生材料，恢复后仍保留已接触标记，模型输入不含预留数据", async (t) => {
  const c = fixture();
  const f = c.files[3];
  setHold(c, f, false);
  rebuild(c);
  assert.match(JSON.stringify(c.pages), /HIDDEN_EXAM_MARK/);
  c.groups = guide(c.pages.filter((p) => p.on));
  c.overview = { orientation: secret };
  setHold(c, f, true);
  rebuild(c);
  assert(f.exposed && c.files[4].hold);
  assert.equal(c.overview, null);
  const sent = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    sent.push(JSON.parse(init.body).messages.at(-1).content);
    const payload = {
      orientation: "课程",
      route: ["第一步"],
      chapter: "导读",
      essentials: ["重点", "方法"],
      concept: "概念",
      intro: "介绍",
      points: ["说明", "步骤"],
    };
    return Response.json({ message: { content: JSON.stringify(payload) } });
  });
  process.env.AI_ENDPOINT = "http://127.0.0.1/api/chat";
  process.env.AI_MODEL = "mock";
  await aiOverview(c);
  for (const p of c.pages) await aiLesson(p);
  assert(sent.length > 1);
  assert.doesNotMatch(JSON.stringify(sent), /HIDDEN_|额外答案标记/);
  const guard = isolation(c.files);
  assert(guard("其他讲解 " + answer));
  assert(!guard("欧姆定律"));
  setHold(c, f, false);
  rebuild(c);
  assert(f.exposed);
});
test("无试卷时不虚构分值或频次，未勾选的段落不进试题清单", () => {
  const c = fixture();
  c.pages.forEach((p) => (p.on = false));
  assert.deepEqual(paperEvidence(c), []);
  c.files = [file("t", "教材.txt", "第3章 欧姆定律")];
  rebuild(c, true);
  c.groups = guide(c.pages);
  assert.equal(analyze(c)[0].totalPapers, 0);
  assert.deepEqual(paperEvidence(c), []);
});
