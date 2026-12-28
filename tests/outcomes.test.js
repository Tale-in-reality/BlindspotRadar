import { questionKey as questionKeyForWeak } from "../src/questions.js";
import { runLab, labView } from "../src/lab.js";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { analyze } from "../src/topics.js";
import { learningOutcomes, recordExamResult } from "../src/outcomes.js";
import { current, materialFor, recordExposure, requestHelp, revisitError,
  saveDraft, startQuestion, submit } from "../src/training.js";

const day = 86400000;
function fixture(text = "求 FIRST 集和 FOLLOW 集") {
  const p = { id: 0, file: "a", name: "合成课件", loc: "第1页", text, on: true };
  const c = { active: 0, files: [{ id: p.file, name: p.name, results: [{ text }] }],
    pages: [p], history: [], lessons: {}, groups: [{}] };
  const l = c.lessons[0] = { ...materialFor(p, c), index: 0, stage: "lesson" };
  return { c, l };
}
function answer(c, l, confidence, wrong = false) {
  const answers = [...current(l).answers];
  if (wrong) answers[0] = "错误";
  submit(c, l, { answers, confidence });
  return c.history.at(-1);
}

test("缺把握、猜对、低把握和查手册均不能报独立通过；首份草稿不等于首次提交", () => {
  for (const confidence of [undefined, 0, 1, 2, 3]) {
    const { c, l } = fixture();
    startQuestion(c, l);
    saveDraft(l, { draft: ["初稿"] });
    if (confidence === 3) l.session.manual = true;
    const a = answer(c, l, confidence);
    assert.equal(a.independent, false);
    assert.equal(analyze(c)[0].passed, 0);
    assert.equal(a.firstAnswers[0], "初稿");
    assert.notEqual(a.answers[0], "初稿");
  }
});

test("低把握答对提示独立换题，不误报猜对或把受助说成仅仅不确定", () => {
  for (const helped of [false, true]) {
    const { c, l } = fixture();
    startQuestion(c, l);
    if (helped) requestHelp(l, { action: "hint" });
    answer(c, l, 2);
    const topic = analyze(c)[0], stats = learningOutcomes(c);
    assert.equal(topic.state, "待换题");
    assert.equal(topic.independent, 0);
    assert.equal(topic.due, c.history[0].at);
    assert.equal(stats.evidence[0].state, helped ? "受助答对" : "低把握答对");
    assert.match(topic.reminder, helped ? /提示/ : /不确定|低把握/);
    assert.doesNotMatch(topic.reminder, /猜对/);
    if (!helped) assert.match(topic.reminder, /换.*题.*验证/);
  }
});

test("旧版独立和隔日标记只留作历史，不能替代未见题和开题证据", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 123456789 });
  const { c, l } = fixture();
  for (let i = 0; i < 2; i++) {
    startQuestion(c, l, i > 0);
    const a = answer(c, l, 4);
    for (const field of ["started", "simulated", "unseenAtStart", "evidence"]) delete a[field];
    a.independent = true;
    a.delayed = i > 0;
    t.mock.timers.tick(day);
  }
  const snapshot = structuredClone(c);
  const topic = analyze(c)[0], stats = learningOutcomes(c);
  assert.equal(topic.attempts, 2);
  assert.equal(topic.independent, 0);
  assert.equal(topic.passed, 0);
  assert.equal(topic.state, "待换题");
  assert.match(topic.reminder, /证据不足|无法核验/);
  assert.equal(stats.first.total, 0);
  assert.equal(stats.delayed.total, 0);
  assert.equal(stats.evidence[0].state, "证据不足");
  assert.deepEqual(c, snapshot);
});

test("隔日按新题首次打开计时，不能提前开卷拖到到期才交；隔日失败重新补习", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 123456789 });
  const { c, l } = fixture();
  startQuestion(c, l);
  answer(c, l, 4);
  t.mock.timers.tick(day - 1);
  startQuestion(c, l, true);
  t.mock.timers.tick(2);
  const early = answer(c, l, 4);
  assert.equal(early.delayed, false);
  assert.equal(analyze(c)[0].state, "待复测");
  t.mock.timers.tick(day);
  startQuestion(c, l, true);
  const failed = answer(c, l, 4, true);
  assert.equal(failed.delayed, true);
  assert.equal(failed.started - early.at, day);
  assert.equal(analyze(c)[0].state, "需补习");
});

test("复测按当前两次有效作答及新题开题时间重算，旧 delayed 不能覆盖结果", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 123456789 });
  const { c, l } = fixture();
  startQuestion(c, l);
  const a = answer(c, l, 4);
  t.mock.timers.tick(day);
  startQuestion(c, l, true);
  const b = answer(c, l, 4);
  const check = (passes, delayed, state) => {
    const topic = analyze(c)[0], stats = learningOutcomes(c);
    assert.equal(topic.passed, passes);
    assert.equal(stats.first.passed, passes);
    assert.equal(topic.state, state);
    assert.equal(stats.delayed.passed, delayed);
  };
  b.delayed = false;
  check(2, 1, "已复测");
  b.delayed = true;
  b.started--;
  check(2, 0, "待复测");
  b.started++;
  const original = structuredClone(a);
  for (const patch of [{ started: undefined }, { questionVersion: "旧版" }, { manual: true },
    { confidence: null }, { confidence: 2 }, { hintUsed: true }, { answers: ["旧答案"] }]) {
    Object.assign(a, original, patch);
    check(1, 0, "待复测");
  }
  Object.assign(a, original);
  b.reviewed = true;
  check(1, 0, "待换题");
});

test("版本失效、待复核或缺少验证凭据的快照不计掌握，不误报受助或订正为通过", () => {
  const { c, l } = fixture();
  startQuestion(c, l);
  const a = answer(c, l, 4);
  for (const patch of [{ stale: true }, { invalidated: true }, { needsReview: true },
    { pendingReview: true }, { valid: false }, { errors: undefined }, { unseenAtStart: "true" },
    { verified: "true" }, { simulated: undefined, repeat: true }]) {
    c.history = [{ ...a, ...patch }];
    assert.equal(analyze(c)[0].passed, 0, JSON.stringify(patch));
    const stats = learningOutcomes(c);
    assert.equal(stats.first.total, 0);
    assert.doesNotMatch(stats.evidence[0].state, /通过/);
  }
});

test("模拟时钟可走完整考点复测，但不产生正式样本，也不覆盖正式待复测记录", (t) => {
  const now = 123456789;
  t.mock.timers.enable({ apis: ["Date"], now });
  for (const formal of [false, true]) {
    const { c, l } = fixture();
    if (formal) {
      startQuestion(c, l);
      answer(c, l, 4);
    }
    for (const at of [now, now + day]) {
      startQuestion(c, l, c.history.length > 0);
      submit(c, l, { answers: current(l).answers, confidence: 4 }, at);
    }
    if (!formal) {
      const topic = analyze(c, now)[0];
      assert.equal(topic.state, "已复测");
      assert.equal(topic.passed, 2);
    }
    const stats = learningOutcomes(c, now + day);
    assert.equal(stats.first.total, Number(formal));
    assert.equal(stats.transfer.total, 0);
    assert.equal(stats.delayed.total, 0);
    assert.equal(stats.excluded, 2);
    assert.equal(stats.due, Number(formal));
    assert.equal(stats.evidence[0].state, formal ? "新题独立通过" : "未接触");
  }
});

test("历史重复不增加独立作答，失效或预留的中间记录不能跳过后串联复测", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 123456789 });
  const { c, l } = fixture();
  startQuestion(c, l);
  const a = answer(c, l, 4);
  c.history.push(structuredClone(a));
  let topic = analyze(c)[0];
  assert.equal(topic.attempts, 2);
  assert.equal(topic.independent, 1);
  assert.equal(topic.passed, 1);
  assert.equal(topic.state, "待换题");
  assert.equal(learningOutcomes(c).first.total, 1);
  c.history.pop();
  startQuestion(c, l, true);
  const middle = answer(c, l, 4);
  t.mock.timers.tick(day);
  startQuestion(c, l, true);
  answer(c, l, 4);
  for (const patch of [{ reserved: [middle.key] }, { reserved: [] }]) {
    Object.assign(c, patch);
    if (!c.reserved.length) middle.source.revision = "失效";
    topic = analyze(c)[0];
    assert.equal(topic.passed, 2);
    assert.equal(topic.state, "待复测");
    assert.equal(learningOutcomes(c).delayed.total, 0);
  }
});

test("未见题分母包含受助、猜对、缺把握和答错，不会因订正、已曝光、旧快照而改变", () => {
  const { c, l } = fixture();
  assert.equal(learningOutcomes(c).first.rate, null);
  startQuestion(c, l);
  answer(c, l, 4, true);
  revisitError(l);
  startQuestion(c, l);
  answer(c, l, 4);
  for (const confidence of [1, 2, undefined, 3, 4]) {
    startQuestion(c, l, true);
    if (confidence === 3) requestHelp(l, { action: "solution" });
    answer(c, l, confidence);
  }
  const legacy = { prompt: "旧题", verified: true, independent: true, errors: [] };
  c.history.unshift(legacy);
  const other = fixture();
  recordExposure(other.c, current(other.l).prompt);
  startQuestion(other.c, other.l);
  answer(other.c, other.l, 4);
  assert.equal(learningOutcomes(other.c).first.total, 0);
  const copy = structuredClone(c);
  const stats = learningOutcomes(c);
  assert.deepEqual(c, copy);
  assert.deepEqual(stats.first, { passed: 1, total: 6, rate: 1 / 6 });
  assert.equal(stats.excluded, 2);
  assert.equal(stats.delayed.total, 0);
  assert.equal(stats.waiting, 1);
  assert.equal(stats.due, 0);
  assert.equal(learningOutcomes(c, c.history.at(-1).at + day).due, 1);
});

test("可回填零分和非百分制成绩、失分与遗漏；拒绝无效数据，自报不计掌握", () => {
  const { c } = fixture();
  for (const score of [null, true, -1, 151, "", "  ", "0x22", NaN, Infinity])
    assert.throws(() => recordExamResult(c, { score, total: 150 }));
  assert.throws(() => recordExamResult(c, { score: 0, total: 0 }));
  assert.throws(() => recordExamResult(c, { score: 60, total: 100, missed: ["x"] }));
  assert.throws(() => recordExamResult(c, { missed: "x".repeat(1001) }));
  recordExamResult(c, { score: 0, total: 150, losses: " 首步 ", missed: "漏条件" });
  recordExamResult(c, { score: "98.5", total: "120" });
  recordExamResult(c, { missed: "漏考点" });
  const { results, first } = learningOutcomes(JSON.parse(JSON.stringify(c)));
  assert.deepEqual(results.map(r => r.score), [0, 98.5, null]);
  assert.equal(results[0].losses, "首步");
  assert.equal(results[2].missed, "漏考点");
  assert.equal(first.total, 0);
  assert.deepEqual(c.history, []);
});

test("历史页无样本不渲染假百分比，显示零分、分母和转义后的漏点", () => {
  const env = { document: { addEventListener() {} }, h: text => String(text).replaceAll("<", "&lt;") };
  runInNewContext(readFileSync(new URL("../public/outcomes.js", import.meta.url), "utf8"), env);
  const { c, l } = fixture();
  const empty = env.outcomesView(learningOutcomes(c));
  assert.match(empty, /尚未验证/);
  assert.doesNotMatch(empty, /0%/);
  startQuestion(c, l);
  answer(c, l, 4);
  recordExamResult(c, { score: 0, total: 100, missed: "<img>" });
  const html = env.outcomesView(learningOutcomes(c));
  assert.match(html, /1 \/ 1/);
  assert.match(html, /0 \/ 100/);
  assert.match(html, /&lt;img/);
  assert.doesNotMatch(html, /<img>/);
});

test("只认决策条件变化：可空符号位置、NFA 分支、映射范围；换数字或换变量不算", () => {
  for (const [text, transfer] of [
    ["求 FIRST 集", true], ["LL(1) 预测分析表", true], ["NFA 确定化为 DFA", true],
    ["判断 Cache 映射方式", true], ["Cache 直接映射", false], ["求 Cache 命中率", false],
    ["串联电阻", false], ["SPOOLing 共享打印机", false],
  ]) {
    const { c, l } = fixture(text);
    startQuestion(c, l);
    const a = answer(c, l, 4);
    assert.equal(a.evidence.state, "新题独立通过");
    startQuestion(c, l, true);
    const b = answer(c, l, 4);
    assert.equal(b.evidence.state, transfer ? "迁移通过" : "新题独立通过", text);
    assert.equal(Boolean(b.evidence.change), transfer, text);
    assert.equal(learningOutcomes(c).transfer.passed, Number(transfer), text);
  }
  const { c, l } = fixture("LL(1) 预测分析表");
  startQuestion(c, l);
  answer(c, l, 4);
  l.index++; // skip to the same structure with renamed symbols
  startQuestion(c, l, true);
  answer(c, l, 4);
  assert.equal(learningOutcomes(c).transfer.total, 0);
  startQuestion(c, l, true);
  requestHelp(l, { action: "hint" });
  const helped = answer(c, l, 4);
  assert.equal(helped.evidence.state, "受助答对");
  assert.deepEqual(learningOutcomes(c).transfer, { passed: 0, total: 1, rate: 0 });
  startQuestion(c, l, true);
  answer(c, l, 4);
  assert.equal(learningOutcomes(c).transfer.total, 1, "受助不能充当迁移基线");
});

test("隔日仅认当前可复核的前题；改题、失效、预留或模拟都不能提供基线", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 123456789 });
  for (const invalidate of [
    (c, a) => { a.questionVersion = "失效"; },
    (c, a) => { a.answers = ["待复核"]; },
    (c, a) => { a.simulated = true; },
    (c, a) => { c.reserved = [a.key]; },
    (c, a) => { a.source.revision = "失效"; },
    (c, a) => { delete a.unseenAtStart; },
  ]) {
    const { c, l } = fixture();
    startQuestion(c, l);
    const a = answer(c, l, 4);
    invalidate(c, a);
    t.mock.timers.tick(day);
    startQuestion(c, l, true);
    const b = answer(c, l, 4);
    assert.equal(b.delayed, false);
    assert.equal(b.evidence.change, null);
    const stats = learningOutcomes(c);
    assert.equal(stats.first.total, 1);
    assert.equal(stats.delayed.total, 0);
    assert.equal(stats.transfer.total, 0);
  }
});

test("学习档案按当前考点显示最新证据：未接触、已读、猜对、误解、订正和原文回忆不报通过", () => {
  const { c, l } = fixture();
  const state = () => learningOutcomes(c).evidence[0]?.state;
  assert.equal(state(), "未接触");
  l.openedAt = Date.now();
  assert.equal(state(), "已读，理解待验");
  startQuestion(c, l);
  answer(c, l, 1);
  assert.equal(state(), "猜对");
  startQuestion(c, l, true);
  answer(c, l, 4, true);
  assert.match(state(), /疑似误解/);
  revisitError(l);
  startQuestion(c, l);
  answer(c, l, 4);
  assert.equal(state(), "订正");
  assert.equal(learningOutcomes(c).first.total, 2);
  const r = fixture("甲术语是甲类事物的统称。乙术语是乙类事物的统称。丙术语是丙类事物的统称。");
  startQuestion(r.c, r.l);
  assert.equal(answer(r.c, r.l, 4).independent, false);
  assert.equal(learningOutcomes(r.c).first.total, 0);
  assert.equal(learningOutcomes(r.c).evidence[0]?.state, "原文回忆");
});

test("题库轮换：回到练过的条件仅换符号，不反复累计迁移；隔日仍有独立分母", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 123456789 });
  const { c, l } = fixture("NFA 确定化为 DFA");
  for (let i = 0; i < 4; i++) {
    if (i === 2) t.mock.timers.tick(day);
    startQuestion(c, l, i > 0);
    const a = answer(c, l, 4);
    if (i >= 2) assert.equal(a.evidence.change, null);
  }
  const stats = learningOutcomes(c);
  assert.deepEqual(stats.first, { total: 4, passed: 4, rate: 1 });
  assert.deepEqual(stats.transfer, { total: 1, passed: 1, rate: 1 });
  assert.deepEqual(stats.delayed, { total: 1, passed: 1, rate: 1 });
});

test("跨日答错、看解析和猜对均保留复测分母；历史重复、改版或预留后不回填通过", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 123456789 });
  for (const mode of ["wrong", "solution", "guess"]) {
    const { c, l } = fixture();
    startQuestion(c, l);
    const a = answer(c, l, 4);
    t.mock.timers.tick(day);
    startQuestion(c, l, true);
    if (mode === "solution") requestHelp(l, { action: "solution" });
    const b = answer(c, l, mode === "guess" ? 1 : 4, mode === "wrong");
    if (mode === "wrong") assert.match(b.evidence.state, /遗忘/);
    assert.deepEqual(learningOutcomes(c).delayed, { total: 1, passed: 0, rate: 0 });
    c.history.push(structuredClone(b));
    assert.equal(learningOutcomes(c).first.total, 2);
    c.reserved = [a.key];
    assert.equal(learningOutcomes(c).delayed.total, 0);
    c.pages[0].text += "新版本";
    assert.equal(learningOutcomes(c).first.rate, null);
  }
});

test("开卷后题干、评分点或来源变化应拒收，不写入独立通过记录", () => {
  for (const change of [
    (c, l) => { current(l).prompt += "改题"; },
    (c, l) => { current(l).answers[0] = "改评分点"; },
    c => { c.pages[0].text += "新版本"; },
    c => { c.pages[0].on = false; },
  ]) {
    const { c, l } = fixture();
    startQuestion(c, l);
    change(c, l);
    assert.throws(() => answer(c, l, 4), /变化|核对/);
    assert.equal(c.history.length, 0);
  }
});

const weakExam = { op: 'exam', weak: true, minutes: 10, count: 3 };
test('练习猜对、低把握、答错只出同一求解目标的未见题，交卷前隐藏原因', async () => {
  for (const [confidence, wrong, reason] of [[1,false,'猜对'],[2,false,'低把握答对'],[4,true,'练习错题']]) {
    const { c, l } = fixture('根据欧姆定律，给出电压与电阻求电流。');
    startQuestion(c,l);
    const a=answer(c,l,confidence,wrong);
    await runLab(c, weakExam);
    assert.equal(c.lab.items.length,3);
    assert(!JSON.stringify(labView(c)).includes('weakReason'));
    for(const q of c.lab.items){
      assert.notEqual(q.key,a.key);assert.deepEqual(q.fields,current(l).fields);
      assert.equal(q.weakReason,reason);
    }
    await runLab(c,{op:'submit',answers:c.lab.items.map(q=>q.answers)});
    assert.equal(c.history.length,1);assert.equal(learningOutcomes(c).first.passed,0);
    assert.equal(c.lab.gap,null);
  }
});
test('隔日失败入漏洞卷，受助通过不消除，完整新题独立通过才消除', async t => {
  t.mock.timers.enable({apis:['Date'],now:123456789});
  const {c,l}=fixture();startQuestion(c,l);answer(c,l,4);
  t.mock.timers.tick(day);startQuestion(c,l,true);answer(c,l,4,true);
  startQuestion(c,l,true);requestHelp(l,{action:'hint'});answer(c,l,4);
  const copy=JSON.parse(JSON.stringify(c));await runLab(copy,weakExam);
  assert.equal(copy.lab.items[0].weakReason,'隔日失误');
  startQuestion(c,l,true);answer(c,l,4);await assert.rejects(runLab(c,weakExam),/漏洞/);
});
test('过期、篡改错步、模拟、预留及已撤来源不进入漏洞卷，题库耗尽不借无关题',async()=>{
  const {c,l}=fixture();startQuestion(c,l);const a=answer(c,l,4,true);
  for(const alter of [x=>x.history[0].errors[0].name='FIRST(S)',x=>x.history[0].simulated=true,x=>x.history[0].stale=true,x=>x.reserved=[a.key],x=>x.pages[0].on=false,x=>x.files[0].hold=true,x=>x.pages[0].text+='修订']){
    const copy=structuredClone(c);alter(copy);await assert.rejects(runLab(copy,weakExam),/漏洞/);assert.deepEqual(copy.seen,c.seen);
  }
  c.seen.push(...l.questions.map(questionKeyForWeak));
  c.pages.push({id:1,file:'a',text:'根据欧姆定律，给出电压与电阻求电流。',loc:2,on:true});
  await assert.rejects(runLab(c,weakExam),/未见/);assert(!c.lab);
});
