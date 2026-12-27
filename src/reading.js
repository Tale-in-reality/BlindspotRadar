import { roleOf } from "./topics.js";
import { matches } from "./questions.js";
import { isolation } from "./papers.js";

// Only explicit definitions are evidence. A bare "$" or "λ" is not a convention.
const token = String.raw`(?:[A-Za-zΑ-ω$#ϵ∅][A-Za-z0-9_₀-₉]{0,15}|[\u4e00-\u9fff]{2,12}?)`;
const pattern = new RegExp(
  "^\\s*(?:本章|本文|本课)?(?:我们)?(?:约定|规定|使用|采用|用|设|令)?\\s*[「“‘【]?(" +
    token +
    ")[」”’】]?\\s*(?:表示|代表|定义为|是指|指的是|意为|记作|记为|指|是|[：:])\\s*(.{1,100})$",
  "u",
);
const reverse = /(?:记作|记为)/;
const canonical = new Map([
  ["空串", "ε"],
  ["空字", "ε"],
  ["空字符串", "ε"],
  ["空符号串", "ε"],
  ["输入结束", "#"],
  ["结束符", "#"],
  ["输入结束标志", "#"],
  ["输入结束符", "#"],
  ["输入结束标记", "#"],
]);
const normalize = (s) =>
  s.replace(/[「」“”‘’（）【】\s]/g, "").normalize("NFKC");
const short = new RegExp("^" + token + "$", "u");
export function definitions(text) {
  const pairs = [];
  for (let raw of text.split(/[，,。；;\n！!]/u)) {
    const line = raw
      .replace(/^\s*(?:第[0-9一二三四五六七八九十]+[章节]|\d+[.、])\s*/, "")
      .trim();
    if (
      /[?？]|不能|不是|不表示|不代表|是否|不可|例如|下列|答案|作答|解析|请选择|不记作|不记为/.test(
        line,
      )
    )
      continue;
    const m = line.match(pattern);
    if (!m) continue;
    let [, term, meaning] = m;
    meaning = meaning.trim();
    if (reverse.test(line.slice(0, line.length - m[2].length))) {
      const symbol = normalize(meaning);
      if (!short.test(symbol)) continue;
      [term, meaning] = [symbol, term];
    }
    if (
      !meaning ||
      term === meaning ||
      /^(?:这里|这个|它们|如果|因此|我们|题目|选项|例题|老师|注意|以下|定义|结论|本章|其中|问题|练习|重点|公式)$/.test(
        term,
      )
    )
      continue;
    if (
      meaning.startsWith("否") ||
      /^(?:由于|而且|如果|若有|虽然|如何|请问|是否|求出|已知)/.test(term)
    )
      continue;
    pairs.push({ term, meaning, quote: line });
  }
  return pairs;
}
function location(f, p, quote) {
  let part = p.partIndex;
  if (p.end && Number.isInteger(part)) {
    for (let i = part; i < f.results.length; i++) {
      if (f.results[i].text.includes(quote))
        return { part: i, loc: f.results[i].loc };
      if (f.results[i].loc === p.end) break;
    }
  }
  return { part, loc: p.loc };
}
function mentions(text, term) {
  return /^[a-zA-Z]/.test(term)
    ? new RegExp("(?<![a-zA-Z0-9_])" + term + "(?![a-zA-Z0-9_])").test(text)
    : text.includes(term);
}
export function readingNotes(c, p, method) {
  if (!p?.on || p.unverified || !c.groups.length) return [];
  const blocked = isolation(c.files);
  const files = new Map(
    c.files
      .filter(
        (f) =>
          !f.failed &&
          !f.duplicate &&
          !f.hold &&
          !f.overlap &&
          ["课件", "教材", "其他"].includes(roleOf(f)),
      )
      .map((f) => [f.id, f]),
  );
  const relevant = new Set(
    ["ll", "first", "firstDefinition", "nfa"].includes(method) ? ["ε"] : [],
  );
  if (["ll", "first"].includes(method)) relevant.add("#");
  const terms = new Map();
  for (const row of c.pages) {
    const f = files.get(row.file);
    if (
      !f ||
      !row.on ||
      row.unverified ||
      row.ch !== p.ch ||
      (!p.ch && p.file !== row.file) ||
      (row.file !== p.file && roleOf(f) === "其他") ||
      blocked(row.text) ||
      matches(row.text).length
    )
      continue;
    for (const d of definitions(row.text)) {
      const key = normalize(d.term);
      if (!terms.has(key)) terms.set(key, []);
      const local = canonical.get(normalize(d.meaning));
      terms
        .get(key)
        .push({
          ...d,
          local,
          role: roleOf(f),
          id: row.id,
          ...location(f, row, d.quote),
        });
    }
  }
  const notes = [];
  for (const [key, refs] of terms) {
    const direct = refs.some((r) => r.id === p.id);
    if (
      !direct &&
      !mentions(p.text, key) &&
      !refs.some((r) => relevant.has(r.local))
    )
      continue;
    const order = (r) =>
      (r.role === "课件" ? 0 : r.role === "教材" ? 2 : 4) +
      (r.id === p.id ? 0 : 1);
    refs.sort((a, b) => order(a) - order(b));
    const conflict =
      new Set(refs.map((r) => r.local || normalize(r.meaning))).size > 1;
    const distinct = new Map();
    for (const r of refs) {
      const meaning = r.local || normalize(r.meaning);
      if (!distinct.has(meaning)) distinct.set(meaning, r);
    }
    notes.push({
      term: refs[0].term,
      conflict,
      direct,
      refs: [...new Set([...distinct.values(), ...refs])].slice(0, 10),
      total: refs.length,
    });
  }
  return notes
    .sort(
      (a, b) =>
        Number(b.conflict) - Number(a.conflict) ||
        Number(b.direct) - Number(a.direct),
    )
    .slice(0, 12);
}
