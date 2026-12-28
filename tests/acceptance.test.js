import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { retrievalReport, retrievalTemplate } from "../scripts/acceptance/retrieval.js";
import { studyReport, studyTemplate } from "../scripts/acceptance/study.js";

// All fixtures are invented in memory. 'field' exercises the gate, not an observation.
function fixture() {
  const form = studyTemplate();
  const yes = row => Object.fromEntries(Object.keys(row).map(k => [k, row[k] ?? true]));
  return {
    ...yes(form), source: "field", sample: "A001", course: "C001", scope: ["U001"], blockers: [],
    studySec: 54000, cutoffSec: 172800,
    pretest: { ...yes(form.pretest), score: 2, max: 20, nearZeroMax: 2 },
    usability: { ...yes(form.usability), activeSec: 130, waitingSec: 450, otherSec: 20 },
    core: form.core.map(r => ({ ...yes(r), outsideHelp: false })),
    ...Object.fromEntries(["first", "transfer", "delayed"].map(k => [k, form[k].map(r => ({
      ...yes(r), hinted: false, guessed: false, outsideHelp: false,
      ...(k === "delayed" && { baselineSec: 1200, dueSec: 87600, startedSec: 87600 }),
    }))])),
    papers: form.papers.map((r, i) => ({ ...yes(r), usedSec: 5400, limitSec: 5400, outsideHelp: false,
      score: i ? 76 : 60, max: i ? 120 : 100, passLine: i ? 76 : null })),
  };
}

function courses() {
  const form = retrievalTemplate();
  form.source = "field";
  form.courses.forEach((c, i) => {
    Object.assign(c, { real: true, usedForDebug: !i, structure: `S00${i + 1}`, length: i ? "short" : "long",
      coverage: i ? ["table", "missing"] : ["text", "formula", "image"], imported: true, timedExam: true,
      personalManual: true, frozenBeforeRun: true, independentSupport: true, independentRelevance: true });
    for (const q of c.questions) Object.assign(q, { unseen: true, separateFromExams: true, ranked: ["P001"],
      relevance: [{ id: "P001", relevant: true }], support: [{ id: "P001", supports: false }] });
  });
  return form;
}

const effects = d => studyReport(d).G11_4;
const course = d => retrievalReport(d).courses[0];

test("空表、缺样本、无同意不会输出通过或泄露样本", () => {
  const d = fixture();
  d.consent = false;
  for (const input of [null, studyTemplate(), d]) {
    assert.equal(effects(input).status, "未验");
    assert.ok(!JSON.stringify(studyReport(input)).includes("A001"));
  }
  const e = effects({ ...fixture(), plan: {}, core: [], first: [], delayed: [], transfer: [], papers: [] });
  assert.equal(e.status, "未验");
  assert.equal(e.metrics.first.rate, null);
  assert.equal(e.examSec, null);
  assert.equal(course(retrievalTemplate()).top5Hit.rate, null);
  assert.equal(retrievalReport({}).G11_2, "未验");
});

test("实地门槛逐项缺失：合成、非真人、模拟时钟、前测和范围均不能替代", () => {
  const d = fixture();
  for (const patch of [{ source: "synthetic" }, { observedHuman: false }, { realClock: false }, { realCourse: null },
    { scope: [] }, { blockers: null }, { pretest: { ...d.pretest, independent: false } },
    { pretest: { ...d.pretest, score: 3 } }, { pretest: { ...d.pretest, nearZeroMax: 20 } }]) {
    const report = studyReport({ ...d, ...patch });
    assert.equal(report.G11_3.status, "未验");
    assert.equal(report.G11_4.status, "未验");
    assert.equal(report.G11_4.metrics.first.status, "未验");
    assert.equal(report.G11_4.papers[0].status, "未验");
  }
});

test("有效首任务按总墙钟 600 秒，旁观未确认不同于观察到失败", () => {
  const d = fixture();
  const view = patch => studyReport({ ...d, usability: { ...d.usability, ...patch } }).G11_3;
  assert.equal(view({}).status, "样本达标");
  assert.equal(view({ waitingSec: 451 }).status, "未达标");
  assert.equal(view({ hasPractice: false }).withinTarget, null);
  assert.equal(view({ hasSource: null }).status, "未验");
  assert.equal(view({ otherSec: null }).elapsedSec, null);
  assert.equal(view({ resumedAfterRestart: false }).status, "未达标");
  assert.equal(view({ noPrompt: false }).status, "未达标");
  d.usability.noOutsideExplanation = false;
  assert.equal(effects(d).status, "未达标");
});

test("四个分母按预登记分别计数，边界包含等号，提示和猜对不刷分", () => {
  const d = fixture();
  let seq = 100;
  for (const [k, n, pass] of [["core", 10, 9], ["first", 4, 3], ["transfer", 10, 7], ["delayed", 10, 7]]) {
    d[k] = Array.from({ length: n }, (_, i) => ({ ...d[k][0], id: `I${seq++}`,
      ...(k === "core" ? { completed: i < pass } : k === "first" ? { hinted: i >= pass } :
        k === "transfer" ? { guessed: i >= pass } : { correct: i < pass }),
    }));
    d.plan[k] = d[k].map(r => r.id);
    const m = effects(d).metrics[k];
    assert.equal(m.numerator, pass);
    assert.equal(m.denominator, n);
    assert.equal(m.rate, m.target);
  }
  assert.equal(effects(d).status, "样本达标");
  d.core[0].outsideHelp = true;
  assert.equal(effects(d).metrics.core.rate, 0.8);
  assert.deepEqual(effects(d).outsideHelp, [d.core[0].id]);
  assert.equal(effects(d).status, "未达标");
});

test("漏填、重试、曝光、未改条件和待复核保留计划分母，不授予达标", () => {
  const d = fixture();
  d.plan.core.push("I030");
  d.first[0].graded = false;
  d.transfer[0].changedCondition = false;
  const { metrics, status } = effects(d);
  assert.equal(status, "未验");
  assert.equal(metrics.core.denominator, 2);
  assert.deepEqual(metrics.core.missing, ["I030"]);
  assert.equal(metrics.first.pending, 1);
  assert.equal(metrics.first.rate, null);
  assert.equal(metrics.transfer.excluded.length, 1);
  for (const patch of [{ unseen: false }, { firstAttempt: false }, { guessed: null }, { correct: null }]) {
    const input = fixture();
    Object.assign(input.first[0], patch);
    assert.equal(effects(input).status, "未验");
  }
  assert.equal(effects({ ...fixture(), planFrozen: false }).status, "未验");
});

test("混合样本只列可判子集，不能用它替代完整预登记分母", () => {
  const d = fixture();
  d.plan.delayed.push("I200", "I201");
  d.delayed.push({ ...d.delayed[0], id: "I200", dueSec: 180000, startedSec: null },
    { ...d.delayed[0], id: "I201", graded: false, correct: null });
  const m = effects(d).metrics.delayed;
  assert.equal(m.planned, 3);
  assert.equal(m.denominator, 2);
  assert.equal(m.assessed, 1);
  assert.equal(m.assessedRate, 1);
  assert.equal(m.rate, null);
  assert.equal(m.status, "未验");
  assert.equal(effects(d).status, "未验");
});

test("真实隔日：需有效基线、至少24小时、到期至截点间首次作答", () => {
  const d = fixture();
  const metric = patch => effects({ ...d, delayed: [{ ...d.delayed[0], ...patch }] }).metrics.delayed;
  const future = metric({ dueSec: 180000, startedSec: null });
  assert.equal(future.notDue.length, 1);
  assert.equal(future.denominator, 0);
  assert.equal(future.rate, null);
  for (const patch of [{ dueSec: 87599 }, { startedSec: 87599 }, { startedSec: 172801 }, { startedSec: null },
    { baselinePassed: false }, { baselineSec: null }]) assert.equal(metric(patch).status, "未验");
  assert.equal(metric({ correct: false }).status, "未达标");
});

test("学习和考试分表计时，非百分制不猜线，每卷分别核对隔离、时限、复核与分数", () => {
  const d = fixture();
  assert.equal(effects(d).examSec, 10800);
  assert.equal(effects(d).status, "样本达标");
  for (const patch of [{ projectOnly: false }, { studySec: 54001 }]) assert.equal(effects({ ...d, ...patch }).status, "未达标");
  assert.equal(effects({ ...d, papersDisjoint: false }).status, "未验");
  assert.equal(effects({ ...d, papers: d.papers.slice(0, 1) }).status, "未验");
  for (const patch of [{ independentReview: false }, { courseRubric: null }, { final: false }, { isolatedFromTraining: false },
    { isolatedFromTeaching: false }, { isolatedFromRetrieval: false }, { outsideHelp: true }, { usedSec: 5401 },
    { realRules: false }, { passLine: null }, { score: 121 }, { score: null }, { unseen: false }]) {
    assert.equal(effects({ ...d, papers: [d.papers[0], { ...d.papers[1], ...patch }] }).status, "未验");
  }
  d.papers[0].score = 100;
  d.papers[1].score = 75;
  assert.equal(effects(d).status, "未达标");
});

test("禁止跨组复用编号、重复观测、计划外记录、自由文本和非法值", () => {
  const d = fixture();
  for (const patch of [{ sample: "not-an-id" }, { studySec: -1 }, { consent: "true" }, { note: "text" },
    { first: [...d.first, ...d.first] }, { core: [{ id: "I090" }] }, { plan: { ...d.plan, core: d.plan.first }, core: [] },
    { papers: [{ ...d.papers[0], raw: "text" }] }]) assert.throws(() => effects({ ...d, ...patch }));
});

test("前五按原顺序截取，按题命中与按段误召回分开，支持不是相关性的副本", () => {
  const d = courses();
  const [q, empty] = d.courses[0].questions;
  q.ranked = ["P001", "P002", "P003", "P004", "P005", "P006"];
  q.relevance = q.ranked.map((id, i) => ({ id, relevant: i === 5 }));
  q.support = q.ranked.map((id, i) => ({ id, supports: i === 5 }));
  Object.assign(empty, { ranked: [], support: [], relevance: [] });
  const result = course(d);
  assert.equal(result.top5Hit.rate, 18 / 20);
  assert.equal(result.anyFalseRecall.rate, 1 / 20);
  assert.equal(result.noResult.rate, 1 / 20);
  assert.equal(result.falseRecall.rate, 5 / 23);
  assert.equal(result.supported.rate, 0);
  assert.equal(result.anySupport.rate, 0);
  assert.equal(retrievalReport(d).courses[1].top5Hit.rate, 1);
  assert.equal(retrievalReport(d).gaps.length, 0);
});

test("缺支持标注不抹掉相关性，未运行不算空检索，盲卷混入不够20题", () => {
  const d = courses();
  const [a, b, c, e] = d.courses[0].questions;
  a.support = null;
  b.relevance = [];
  Object.assign(c, { ranked: null, relevance: null, support: null });
  e.separateFromExams = false;
  const r = course(d);
  assert.equal(r.eligible, 19);
  assert.equal(r.notRun, 1);
  assert.equal(r.noResult.denominator, 18);
  assert.equal(r.noResult.numerator, 0);
  assert.equal(r.missingSupport, 1);
  assert.equal(r.missingRelevance, 1);
  assert.equal(r.top5Hit.denominator, 17);
  assert.equal(r.supported.denominator, 17);
  assert.equal(retrievalReport(d).G11_2, "未验");
});

test("检索不能合并凑数；课程迁移、独立标注、编号和标注对应关系均核查", () => {
  for (const patch of [{ usedForDebug: true }, { structure: "S001" }, { independentSupport: false },
    { independentRelevance: false }, { real: false }, { coverage: [] }, { personalManual: false }, { length: "long" }]) {
    const d = courses();
    Object.assign(d.courses[1], patch);
    assert.equal(retrievalReport(d).G11_2, "未验");
  }
  const d = courses();
  d.courses[0].questions.pop();
  d.courses[1].questions.push({ ...d.courses[1].questions[0], id: "Q021" });
  assert.equal(retrievalReport(d).G11_2, "未验");
  const q = d.courses[0].questions[0];
  for (const patch of [{ ranked: ["P001", "P001"] }, { support: [{ id: "P011", supports: true }] },
    { id: "Q002" }, { relevance: [...q.relevance, ...q.relevance] }]) {
    const copy = structuredClone(d);
    Object.assign(copy.courses[0].questions[0], patch);
    assert.throws(() => retrievalReport(copy));
  }
});

test("离线 CLI：空表可直接管道回读，错误不回显原文", () => {
  const cli = fileURLToPath(new URL("../scripts/acceptance/cli.js", import.meta.url));
  const run = (args, input = "") => spawnSync(process.execPath, [cli, ...args], { input, encoding: "utf8" });
  for (const mode of ["study", "retrieval"]) {
    const t = run([mode, "--template"]);
    assert.equal(t.status, 0);
    const report = run([mode], `\uFEFF${t.stdout}`);
    assert.equal(report.status, 0);
    assert.match(report.stdout, /未验/);
  }
  for (const input of ['{"PRIVATE":1}', '{"sample":"PRIVATE"}', 'PRIVATE']) {
    const err = run(["study"], input);
    assert.equal(err.status, 2);
    assert.equal(err.stdout, "");
    assert.doesNotMatch(err.stderr, /PRIVATE/);
  }
});
