import { createHash } from "node:crypto";
import { local, recallLesson, template } from "./learn.js";
import { supplementSkill } from "./supplement-units.js";
import { detect, templateMethods } from "./methods.js";

export const hash = (...parts) =>
  createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 24);
const normalize = (text) => text.normalize("NFKC").replace(/\s/g, "");
export const questionKey = (q) => hash(normalize(q.prompt));

const pools = new Map();
const catalogue = Object.keys(templateMethods).flatMap((method) => {
  const lesson = template(method);
  pools.set(method, [lesson.example, ...lesson.questions].map(questionKey));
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
  // Generated tasks do not belong to the finite template catalogue. Match
  // their complete normalized stems even across page breaks, without storing
  // course content in a process-wide index.
  for (const m of body.matchAll(/(?:理想直流电路,|物体沿直线同向运动,)[^。]{1,220}。(?:[^。]{1,220}。){1,2}?按栏中单位填数,也可带等值单位或填分数;中间不舍入,非整除保留至少四位有效数字。/gu)) {
    found.push({key: hash(m[0]), start: m.index, end: m.index + m[0].length});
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

// Never change a skill as the learner spends questions. When isolation alone
// removes the entire usable pool, a separate operation supported by this very
// passage can be taught and credited under its own name and version.
export function practiceMethod(c, p) {
  const primary = detect(p.text);
  if (!c?.reserved?.length || p.unverified || !['ambiguity','syntaxFrontier'].includes(primary)) return primary;
  const hasPair = method => pools.get(method).filter(key => !c.reserved.includes(key)).length >= 2;
  if (hasPair(primary)) return primary;
  const alternate = supplementSkill(p.text);
  return ['treeWitness','handleStep'].includes(alternate) && hasPair(alternate) ? alternate : primary;
}

export function availableLesson(c, p) {
  const lesson = local(p, practiceMethod(c, p));
  if (!lesson || !c?.reserved?.length) return lesson;
  const allowed = (q) => !c.reserved.includes(questionKey(q));
  lesson.questions = lesson.questions.filter(allowed);
  if (!allowed(lesson.example)) lesson.example = lesson.questions.shift();
  return lesson.questions.length ? lesson : null;
}

// Only the classroom and reader may fall back to a source-text exercise.
// Keep this out of planning, scoring and mock exam inventories.
export function teachingLesson(c, p, blocked) {
  if (p.unverified) return null;
  let lesson = availableLesson(c, p);
  if (!lesson && c?.reserved?.length) lesson = recallLesson(p);
  if (!lesson) return null;
  if (lesson.method === "recall") {
    if (blocked(p.text) || matches(p.text).length) return null;
    const safe = [lesson.example, ...lesson.questions].filter(q =>
      !c?.reserved?.includes(questionKey(q)) && !blocked(JSON.stringify(q)));
    if (safe.length < 2) return null;
    [lesson.example, ...lesson.questions] = safe;
  }
  return blocked(JSON.stringify(lesson)) ? null : lesson;
}
