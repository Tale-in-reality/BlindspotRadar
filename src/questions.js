import { createHash } from "node:crypto";
import { local, template } from "./learn.js";
import { methods } from "./methods.js";

export const hash = (...parts) =>
  createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 24);
const normalize = (text) => text.normalize("NFKC").replace(/\s/g, "");
export const questionKey = (q) => hash(normalize(q.prompt));

const catalogue = Object.keys(methods).flatMap((method) => {
  const lesson = template(method);
  return [lesson.example, ...lesson.questions].map((q) => ({
    prompt: normalize(q.prompt),
    key: questionKey(q),
  }));
});

// Match whole prompts, never a shared topic, number or answer alone.
export function matches(text) {
  const body = normalize(text);
  const found = [];
  for (const { prompt, key } of catalogue) {
    for (
      let pos = body.indexOf(prompt);
      pos >= 0;
      pos = body.indexOf(prompt, pos + prompt.length)
    )
      found.push({ key, start: pos, end: pos + prompt.length });
  }
  found.sort((a, b) => a.start - b.start);
  return found.map(({ key, end }, i) => {
    const rest = body.slice(end, found[i + 1]?.start);
    const label = rest.match(
      /(?<!我的|学生)(?:答案|解析|解答|解题步骤):([^。;]+)/,
    );
    return {
      key,
      solution:
        !!label &&
        !/^(?:暂?未公布|未提供|暂无|未显示|未公开|待公布|无$)/.test(label[1]),
    };
  });
}

export function reservedKeys(files) {
  const keys = new Set();
  for (const f of files) {
    if (!f.hold || f.failed || f.duplicate) continue;
    for (const { key } of matches(f.results.map((r) => r.text).join("\n")))
      keys.add(key);
  }
  return [...keys].sort();
}

export function availableLesson(c, p) {
  const lesson = local(p);
  if (!lesson || p.unverified || invalidPool(lesson)) return null;
  if (!c?.reserved?.length) return lesson;
  const allowed = (q) => !c.reserved.includes(questionKey(q));
  lesson.questions = lesson.questions.filter(allowed);
  if (!allowed(lesson.example)) lesson.example = lesson.questions.shift();
  return lesson.questions.length ? lesson : null;
}

// A structural gate, not a claim of mathematical or semantic correctness.
export function invalidPool(lesson) {
  const keys = new Map();
  const validText = (x) => typeof x === "string" && !!x.trim();
  if (!Array.isArray(lesson?.questions) || !lesson.questions.length)
    return "缺少可用练习";
  for (const q of [lesson.example, ...lesson.questions]) {
    if (!validText(q?.prompt) || q.unverified) return "题干为空或尚未校验";
    if (
      !Array.isArray(q.fields) ||
      !q.fields.length ||
      ![q.fields, q.answers, q.steps].every(
        (a) =>
          Array.isArray(a) &&
          a.length === q.fields.length &&
          a.every(validText),
      ) ||
      q.answers.some((x) => x.length > 300)
    )
      return "填空、答案或解题步骤不完整";
    const key = questionKey(q),
      value = JSON.stringify(q.answers);
    if (keys.has(key) && keys.get(key) !== value) return "相同题干对应不同答案";
    keys.set(key, value);
  }
  return null;
}
