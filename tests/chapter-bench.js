import { readFileSync } from "node:fs";
import { rebuild } from "../src/intake.js";

// Local snapshots only. Avoid publishing paths or excerpts in test logs.
const read = (path) => JSON.parse(readFileSync(path, "utf8"));
if (process.argv.length !== 5)
  throw Error(
    "用法：node tests/chapter-bench.js 课程快照.json 原待定数组.json 标注数组.json",
  );
const [course, original, labels] = process.argv.slice(2).map(read);
rebuild(course);
const baseline = new Map();
for (const p of original) {
  const current = course.pages[p.id];
  if (
    p.ch != null ||
    !current ||
    baseline.has(p.id) ||
    ["file", "loc", "text", "partIndex"].some((k) => current[k] !== p[k])
  )
    throw Error("基线错位或重复，请重新定位标注");
  baseline.set(p.id, current);
}
const seen = new Set();
const errors = [];
const suggestions = { total: 0, correct: 0, unknown: 0, errors: [] };
let known = 0,
  unknown = 0,
  predicted = 0,
  correct = 0,
  forced = 0;
for (const { id, ch } of labels) {
  if (
    !baseline.has(id) ||
    seen.has(id) ||
    !(ch === null || (Number.isInteger(ch) && ch > 0 && ch <= 999))
  )
    throw Error("标注 ID 重复、不在基线或章号无效");
  seen.add(id);
  const p = baseline.get(id);
  if (ch === null) unknown++;
  else known++;
  if (p.ch == null) {
    const hint = p.chapterSuggestion?.[0] || p.chapterHint?.[0];
    if (hint) {
      suggestions.total++;
      if (ch === null) suggestions.unknown++;
      if (hint.ch === ch) suggestions.correct++;
      else suggestions.errors.push(id);
    }
    continue;
  }
  if (!p.chapterAuto) throw Error("混入非自动校准结果");
  predicted++;
  if (p.ch === ch) correct++;
  else {
    if (ch === null) forced++;
    errors.push(id);
  }
}
const all = [...baseline.values()];
const pass =
  known >= 30 &&
  unknown >= 10 &&
  correct >= 15 &&
  forced === 0 &&
  correct / predicted >= 0.95;
console.log(
  JSON.stringify({
    baseline: all.length,
    auto: all.filter((p) => p.chapterAuto).length,
    pending: all.filter((p) => p.ch == null).length,
    known,
    unknown,
    predicted,
    correct,
    forced,
    errors,
    suggestions,
    pass,
  }),
);
if (!pass) process.exitCode = 1;
