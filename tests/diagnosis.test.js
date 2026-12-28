import assert from "node:assert/strict";
import test from "node:test";
import {
  diagnose,
  reviseDiagnosis,
  diagnosisHistory,
} from "../src/diagnosis.js";
import { template, grade } from "../src/learn.js";

// [field, expected rule choice, expected condition choice]
const cases = {
  nfa: [
    [0, 1, 0],
    [1, 0, 1],
  ],
  first: [
    [0, 1, 0],
    [2, 0, 1],
  ],
  ll: [
    [0, 1, 0],
    [2, 0, 1],
  ],
  spool: [
    [0, 1, 0],
    [1, 0, 1],
  ],
  timerPeriod: [
    [0, 0, 1],
    [1, 1, 0],
    [2, 0, 1],
  ],
  series: [
    [0, 1, 0],
    [1, 0, 1],
    [2, 1, 0],
  ],
  cache: [
    [0, 1, 0],
    [1, 0, 1],
    [2, 1, 0],
  ],
  cacheTime: [[0, 1, 0]],
  stack: [[0, 0, 1]],
};
function fixture(method, field = 0, confidence = 3) {
  const q = template(method).questions[0];
  const errors = grade(q, q.answers.with(field, "?"));
  const result = { errors, confidence, attemptId: "a" };
  const l = { method, stage: "result", result };
  result.diagnosis = diagnose(l);
  const a = {
    ...result,
    verified: true,
    valid: true,
    source: { revision: "page" },
    method,
    key: "q1",
    at: 100,
  };
  return { history: [a], active: 0, lessons: [l] };
}
for (const [method, rows] of Object.entries(cases)) {
  test(method + " 每个诊断分支都独立核对规则和条件，不改原题成绩", () => {
    for (const [index, [field, x, y]] of rows.entries()) {
      const c = fixture(method, field);
      const initial = c.history[0].diagnosis;
      assert.equal(initial.focus, index);
      assert.equal(initial.cause, "待核实");
      assert.deepEqual(Object.keys(initial.probe).sort(), [
        "choices",
        "question",
      ]);
      assert.equal(initial.condition, undefined);
      assert.throws(() => reviseDiagnosis(c, undefined, y, "condition", "a"));
      assert.throws(() => reviseDiagnosis(c, undefined, x, "rule", "stale"));
      reviseDiagnosis(c, undefined, x, "rule", "a");
      const d = c.history[0].diagnosis;
      assert.equal(d.proof.pass, true);
      assert.equal(d.cause, "待核实");
      assert.deepEqual(Object.keys(d.condition).sort(), [
        "choices",
        "question",
      ]);
      assert.throws(() => reviseDiagnosis(c, undefined, x));
      const resumed = JSON.parse(JSON.stringify(c));
      reviseDiagnosis(resumed, undefined, y, "condition", "a");
      const final = resumed.history[0].diagnosis;
      assert.equal(final.conditionProof.pass, true);
      assert.equal(final.cause, "待核实");
      assert.throws(() =>
        reviseDiagnosis(resumed, undefined, y, "condition", "a"),
      );
      assert.equal(resumed.history.length, 1);
      assert.deepEqual(resumed.history[0].errors, c.history[0].errors);
      assert.deepEqual(resumed.lessons[0].result.diagnosis, final);
    }
  });
}
test("自信度不决定错因，条件与规则结果冲突时保留不确定性，自评独立保存", () => {
  for (const confidence of [1, 2, 3, 4]) {
    for (const [rule, condition, cause] of [
      [0, 1, "概念不清"],
      [0, 0, "待核实"],
      [1, 1, "用错方法"],
      [1, 0, "待核实"],
    ]) {
      const c = fixture("nfa", 0, confidence);
      reviseDiagnosis(c, undefined, rule);
      reviseDiagnosis(c, "书写或计算失误");
      reviseDiagnosis(c, undefined, condition, "condition");
      const d = c.history[0].diagnosis;
      assert.equal(d.cause, cause);
      assert.equal(d.corrected, "书写或计算失误");
      assert.match(d.advice, /抄回/);
    }
  }
  const c = fixture("ohm");
  assert.equal(c.history[0].diagnosis.probe, undefined);
  assert.equal(c.history[0].diagnosis.cause, "待核实");
  assert.throws(() => reviseDiagnosis(c, undefined, 0));
});
test("只取同一来源版本的下一道有把握独立新题，区分同错步、别处出错与全对", () => {
  const c = fixture("cache", 1);
  reviseDiagnosis(c, undefined, 1);
  reviseDiagnosis(c, undefined, 0, "condition");
  const a = c.history[0],
    b = {
      ...a,
      attemptId: "b",
      key: "q2",
      at: 101,
      independent: true,
      diagnosis: undefined,
    };
  const invalid = [
    { independent: false },
    { repeat: true },
    { verified: false },
    { valid: false },
    { answerSeen: true },
    { promptSeen: true },
    { hintUsed: true },
    { helpLevel: 1 },
    { reviewed: true },
    { manual: true },
    { solution: true },
    { source: { revision: "new" } },
    { method: "series" },
    { confidence: 2 },
    { key: "q1" },
    { attemptId: undefined },
    { at: 99 },
  ];
  for (const patch of invalid) {
    assert.equal(
      diagnosisHistory([a, { ...b, ...patch }])[0].diagnosis.validation,
      undefined,
    );
  }
  const other = { ...b, errors: [{ name: "标记位" }] };
  const good = { ...b, errors: [], at: 103, attemptId: "c" };
  const check = (...rows) =>
    diagnosisHistory([a, ...rows])[0].diagnosis.validation;
  assert.deepEqual(check(b, good), {
    attemptId: "b",
    at: 101,
    sameStep: true,
    correct: false,
  });
  assert.deepEqual(check(other), {
    attemptId: "b",
    at: 101,
    sameStep: false,
    correct: false,
  });
  assert.deepEqual(check({ ...b, valid: false }, good), {
    attemptId: "c",
    at: 103,
    sameStep: false,
    correct: true,
  });
  assert.equal(a.diagnosis.validation, undefined);
  assert.equal(check(), undefined);
});
test("题目快照变化、预留和重复提交无法修改旧的诊断证据", () => {
  const c = fixture("stack");
  c.reserved = ["q1"];
  assert.throws(() => reviseDiagnosis(c, undefined, 0));
  c.reserved = [];
  c.lessons[0].result.diagnosis.probe.choices.reverse();
  assert.throws(() => reviseDiagnosis(c, undefined, 0));
  assert.equal(c.history[0].diagnosis.proof, undefined);
});
