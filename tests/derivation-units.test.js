import test from "node:test";
import assert from "node:assert/strict";
import { derivationSkill } from "../src/derivation-units.js";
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
  derivation: "给定文法的最左推导与最右推导，写出句型",
  syntaxFrontier: "文法与句型的分析树",
  ambiguity: "如何用分析树证明文法二义性",
};

test("推导识别需形式语言语境，不替代抽象树和消歧改写", () => {
  for (const [key, text] of Object.entries(cues)) {
    assert.equal(derivationSkill(text), key);
    assert.equal(derivationSkill("不考" + text), null);
  }
  assert.equal(derivationSkill("最左归约与最右归约"), "derivation");
  for (const t of [
    "公式推导",
    "自然语言二义性",
    "改写二义文法 if E then else",
    "抽象语法树与属性文法",
    "判断文法类型",
  ])
    assert.equal(derivationSkill(t), null, t);
});

// Reversing every production and sentential form converts rightmost rewriting
// to leftmost rewriting. Read the rules solely from the student's prompt.
function derivation(text) {
  const invert = (s) =>
    text.includes("按最右") ? [...s].reverse().join("") : s;
  const table = Object.fromEntries(
    [...text.matchAll(/([A-Z])→([a-zA-Zε]+)/g)].map((m) => [
      m[1],
      invert(m[2].replace("ε", "")),
    ]),
  );
  const path = [table.S];
  while (/[A-Z]/.test(path.at(-1))) {
    assert(path.length < 5);
    path.push(path.at(-1).replace(/[A-Z]/, (s) => table[s]));
  }
  assert.equal(path.length, 4);
  if (text.includes("逆序")) {
    assert.equal(text.match(/最终句子 ([a-z]+)/)[1], invert(path.at(-1)));
    path.reverse();
  }
  return path.slice(1).map(invert);
}

// Bottom-up recognition tests every split, *including* invalid positions.
// A candidate only contributes if both subintervals derive E independently.
function ambiguity(text) {
  const s = text.match(/句子：([x+*()]+)/)[1];
  const chart = new Map();
  let roots = 0;
  for (let n = 1; n <= s.length; n++) {
    for (let i = 0; i + n <= s.length; i++) {
      const t = s.slice(i, i + n);
      let count = Number(t === "x");
      if (t[0] === "(" && t.at(-1) === ")")
        count += chart.get(t.slice(1, -1)) || 0;
      for (let j = 1; j < n - 1; j++) {
        if (!"+*".includes(t[j])) continue;
        const pairs = chart.get(t.slice(0, j)) * chart.get(t.slice(j + 1));
        if (n === s.length && pairs) roots++;
        count += pairs;
      }
      chart.set(t, count);
    }
  }
  const count = chart.get(s);
  assert(count > 0);
  return [String(roots), String(count), count > 1 ? "能" : "不能"];
}

function syntaxFrontier(text) {
  const code = [...text.match(/分析树：([^。]+)/)[1]];
  function node() {
    const symbol = code.shift();
    assert(symbol && /^[a-zA-Zε]$/.test(symbol));
    if (code[0] !== "[") return [symbol];
    code.shift();
    const children = [];
    while (code[0] !== "]") children.push(...node());
    code.shift();
    return children;
  }
  const leaves = node();
  assert.equal(code.length, 0);
  const form = leaves.join("").replaceAll("ε", "");
  return [String(leaves.length), form, /^[a-z]+$/.test(form) ? "是" : "否"];
}

for (const [key, solve] of Object.entries({
  derivation,
  ambiguity,
  syntaxFrontier,
})) {
  test(key + "：从题面独立计算、逐栏核错、诊断与重新练习", () => {
    const page = { id: 0, file: "demo", loc: "页1", text: cues[key], on: true };
    const lesson = local(page);
    assert.equal(lesson.method, key);
    const items = [lesson.example, ...lesson.questions];
    assert(items.length >= 12);
    assert.equal(new Set(items.map(questionKey)).size, items.length);
    for (const q of items) {
      const answers = solve(q.prompt);
      assert.deepEqual(q.answers, answers);
      assert.deepEqual(grade(q, answers), []);
      for (const [i, name] of q.fields.entries()) {
        const errors = grade(q, answers.with(i, "错"));
        assert.deepEqual(
          errors.map((e) => e.name),
          [name],
        );
        assert(errors[0].help);
      }
    }
    for (let i = 0; i < 3; i++) {
      const l = { ...lesson, index: 0 };
      const c = { pages: [page], active: 0, lessons: { 0: l }, history: [] };
      startQuestion(c, l);
      const q = current(l),
        answers = solve(q.prompt);
      submit(c, l, { answers: answers.with(i, "错"), confidence: 4 });
      assert.equal(l.result.diagnosis.focus, i);
      assert(l.result.diagnosis.probe);
      revisitError(l);
      assert.equal(pathway(l, page).checks[0].index, i);
      startQuestion(c, l);
      submit(c, l, { answers, confidence: 4 });
      assert(!c.history.at(-1).independent);
      startQuestion(c, l, true);
      assert.notEqual(current(l).prompt, q.prompt);
      submit(c, l, { answers: solve(current(l).prompt), confidence: 4 });
      assert(c.history.at(-1).independent);
    }
  });
}
test("根切分数量不是分析树数量；没有根运算符也可能多义", () => {
  const results = local({ text: cues.ambiguity }).questions.map((q) =>
    ambiguity(q.prompt),
  );
  assert(results.some(([root, count]) => root === "0" && Number(count) > 1));
  assert(results.some(([root, count]) => root === "1" && Number(count) > 1));
  assert(results.some(([, count]) => count === "1"));
  assert(results.some(([, count]) => Number(count) > 3));
});
