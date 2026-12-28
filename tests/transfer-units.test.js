import test from "node:test";
import assert from "node:assert/strict";
import { transferSkill, transferUnits } from "../src/transfer-units.js";
import { compilerLesson } from "../src/compiler.js";
import { local, grade } from "../src/learn.js";
import { questionKey } from "../src/questions.js";
import {
  current,
  startQuestion,
  submit,
  revisitError,
} from "../src/training.js";
import { pathway } from "../src/pathway.js";

const cues = {
  testPartitions: "测试用例的等价类划分，考虑取值范围。",
  decisionCoverage: "白盒测试与判定覆盖、语句覆盖。",
  staticNat: "静态 NAT：内部主机的一对一映射，外部地址如何选？",
};

test("非课程名触发，排除同词异义、范围否定和复合场景", () => {
  for (const [key, text] of Object.entries(cues)) {
    assert.equal(transferSkill(text), key);
    assert.equal(transferSkill("不考" + text), null);
    assert.equal(transferSkill(text + "除外"), null);
  }
  for (const text of [
    "计算机网络",
    "黑盒测试",
    "等价类关系和取值范围",
    "分支覆盖面积",
    "动态 NAT 一对一地址映射",
    "静态 NAT 一对一地址映射和端口映射",
    "静态 NAT 实验",
  ])
    assert.equal(transferSkill(text), null, text);
});

const axis = Array.from({ length: 61 }, (_, i) => i - 30);
const cmp = {
  "<": (a, b) => a < b,
  "≤": (a, b) => a <= b,
  ">": (a, b) => a > b,
  "≥": (a, b) => a >= b,
};
// Enumerate the finite regions induced by the public thresholds. No access
// to the generator, index, answer fields or explanation text.
function testPartitions(text) {
  const [, a, left, right, b] = text.match(/(-?\d+) ([<≤]) x ([<≤]) (-?\d+)/);
  assert(+a > axis[0] && +b < axis.at(-1));
  function group(x) {
    if (!cmp[left](+a, x)) return "low";
    if (!cmp[right](x, +b)) return "high";
    return "ok";
  }
  const valid = axis.filter((n) => group(n) === "ok");
  const tested = text
    .match(/已测：([^。]+)/)[1]
    .split("、")
    .map(Number);
  return [
    Math.min(...valid),
    Math.max(...valid),
    3 - new Set(tested.map(group)).size,
  ];
}
function decisionCoverage(text) {
  const [, op1, a, op2, b] = text.match(
    /A：x ([>≥]) (-?\d+)；B：y ([<≤]) (-?\d+)/,
  );
  const tested = [...text.matchAll(/\((-?\d+),(-?\d+)\)/g)].map((m) =>
    m.slice(1).map(Number),
  );
  function coverage(cases) {
    return [
      new Set(cases.map(([x]) => cmp[op1](x, +a))).size,
      new Set(cases.map(([, y]) => cmp[op2](y, +b))).size,
    ];
  }
  const before = coverage(tested);
  if (before.every((n) => n === 2)) return [...before, 0];
  const one = axis.some((x) =>
    axis.some((y) => coverage([...tested, [x, y]]).every((n) => n === 2)),
  );
  assert(one);
  return [...before, 1];
}
function staticNat(text) {
  const pairs = [...text.matchAll(/([\d.]+)↔([\d.]+)/g)].map((m) => m.slice(1));
  const [, src, dst] = text.match(/源为 ([\d.]+)，目的为 ([\d.]+)/);
  const match = pairs.filter(([a, b]) => src === a || dst === b);
  assert.equal(match.length, 1);
  const [[internal, external]] = match;
  assert.equal(text.includes("内网发出"), src === internal);
  return src === internal ? ["源", external, dst] : ["目的", src, internal];
}

for (const [key, solve] of Object.entries({
  testPartitions,
  decisionCoverage,
  staticNat,
})) {
  test(key + "：从题面独立验算示范与变式，并逐格注错", () => {
    const l = compilerLesson(key, transferUnits);
    const all = [l.example, ...l.questions];
    assert(all.length >= 12);
    assert.equal(new Set(all.map(questionKey)).size, all.length);
    for (const q of all) {
      const values = solve(q.prompt).map(String);
      assert.deepEqual(q.answers, values);
      assert.deepEqual(grade(q, values), []);
      for (const [i, field] of q.fields.entries()) {
        const wrong = values.with(i, "错");
        const errors = grade(q, wrong);
        assert.deepEqual(
          errors.map((e) => e.name),
          [field],
        );
        assert.equal(errors[0].help, q.steps[i]);
      }
    }
  });
  test(key + "：真实入口诊断、订正、再做新题", () => {
    const p = { text: cues[key], id: 0, file: "demo", on: true, loc: "页1" };
    for (let i = 0; i < 3; i++) {
      const l = { ...local(p), index: 0 };
      assert.equal(l.method, key);
      const c = { pages: [p], active: 0, lessons: { 0: l }, history: [] };
      startQuestion(c, l);
      const q = current(l);
      const answers = solve(q.prompt).map(String);
      submit(c, l, { answers: answers.with(i, "错误"), confidence: 4 });
      assert.equal(l.result.diagnosis.focus, i);
      assert(l.result.diagnosis.probe);
      revisitError(l);
      assert.equal(pathway(l, p).checks[0].index, i);
      startQuestion(c, l);
      submit(c, l, { answers, confidence: 4 });
      assert(!c.history.at(-1).independent);
      startQuestion(c, l, true);
      assert.notEqual(current(l).prompt, q.prompt);
      submit(c, l, {
        answers: solve(current(l).prompt).map(String),
        confidence: 4,
      });
      assert(c.history.at(-1).independent);
    }
  });
}
