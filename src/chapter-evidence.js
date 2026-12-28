import { createHash } from "node:crypto";
import { studyText } from "./assignment.js";

const compact = (text) =>
  text.normalize("NFKC").toLowerCase().replace(/\s+/gu, "");

// A document can have several representations. Union every known identity
// before counting votes so adding the PDF of a duplicate cannot add a vote.
export function chapterOrigins(files) {
  const parent = new Map();
  function root(x) {
    let current = x;
    while (parent.has(current)) current = parent.get(current);
    if (x !== current) parent.set(x, current);
    return current;
  }
  function join(a, b) {
    const x = root(a),
      y = root(b);
    if (x !== y) parent.set(y, x);
  }
  for (const f of files) {
    if (f.failed || f.duplicate || f.hold || f.overlap) continue;
    for (const id of [f.paperId, f.packetId])
      if (id) join("file:" + id, "file:" + f.id);
    if (f.contentKey) join("content:" + f.contentKey, "file:" + f.id);
    if (f.name) {
      const name = compact(f.name)
        .replace(/\.(?:docx?|pptx?)(?:\.pdf)?$/, "")
        .replace(/\.(?:pdf|txt|md)$/, "")
        .replace(/(?:[-_]*(?:副本|复印件|copy|v\d+(?:\.\d+)*|\(\d+\)))+$/, "");
      if (name) join("name:" + name, "file:" + f.id);
    }
    // File names may change entirely between imports.
    const digest = createHash("sha256");
    let length = 0;
    for (const row of f.results || []) {
      const text = compact(studyText(row) || "");
      length += text.length;
      digest.update(text);
    }
    if (length) join("body:" + digest.digest("hex"), "file:" + f.id);
  }
  return (f) => root("file:" + f.id);
}

function phrases(text) {
  const out = new Set();
  const clean = text
    .normalize("NFKC")
    .toLowerCase()
    .trim()
    .replace(/\s+/gu, " ")
    .replace(/(?<=\p{Script=Han}) | (?=\p{Script=Han})/gu, "");
  for (const [word] of clean.matchAll(
    /[a-z]{5,}|[a-z]{1,4}[\p{Script=Han}]{2,}|[\p{Script=Han}]{4,}/gu,
  )) {
    if (/^[a-z]+$/.test(word)) {
      if (
        !/^(?:chapter|lecture|course|introduction|example|system|answer|exercise)$/.test(
          word,
        )
      )
        out.add(word);
      continue;
    }
    if (/^[a-z][\p{Script=Han}]{2,}/u.test(word)) out.add(word.slice(0, 3));
    const chinese = word.replace(/^[a-z]+/, "");
    for (let i = 0; i + 4 <= chinese.length; i++) {
      for (const size of [4, 6, 8]) {
        if (i + size > chinese.length) break;
        const term = chinese.slice(i, i + size);
        if (
          /^[的了和在由与对将其于为]|[的了和可由与在是为]$|得到$|如图所示|一般形式|进行分析|分析方法|求解过程|计算公式|如下所示|已知条件|下面介绍|主要内容|图中所示|说明如下/.test(
            term,
          )
        )
          continue;
        out.add(term);
      }
    }
  }
  return out;
}

// These suggestions never select a page, set a chapter, or vote for a later
// suggestion. Work only on phrases requested by pending excerpts.
export function suggestByPhrase(pending, known, origin) {
  if (!pending.length || !known.length) return;
  const requested = new Map();
  const candidates = [];
  for (const [page, file] of pending) {
    if (page.chapterHint || /目录|复习范围|试卷|参考答案/.test(page.text))
      continue;
    const terms = phrases(page.text);
    for (const term of terms)
      if (!requested.has(term) && requested.size < 40000)
        requested.set(term, new Map());
    candidates.push({ page, file });
  }
  if (!requested.size) return;
  for (const [p, f] of known) {
    for (const term of phrases(p.text)) {
      const chapters = requested.get(term);
      if (!chapters || chapters.size > 1) continue;
      if (!chapters.has(p.ch)) chapters.set(p.ch, new Map());
      const sources = chapters.get(p.ch);
      if (sources.size < 5 && !sources.has(origin(f)))
        sources.set(origin(f), { file: p.file, part: p.partIndex, loc: p.loc });
    }
  }
  for (const { page, file } of candidates) {
    const terms = phrases(page.text);
    const scores = new Map();
    for (const term of terms) {
      const entries = requested.get(term);
      if (entries?.size !== 1) continue;
      const [[ch, sources]] = entries;
      const refs = [...sources]
        .filter(([id]) => id !== origin(file))
        .map(([, ref]) => ref);
      if (refs.length < 2) continue;
      // Display only the strongest phrase for each chapter. Both linked
      // passages are witnesses for that specific phrase.
      const score = term.length + (/^[a-z]/.test(term) ? 1 : 0);
      if (!scores.has(ch) || scores.get(ch).score < score)
        scores.set(ch, { ch, term, score, refs: refs.slice(0, 2) });
    }
    const choices = [...scores.values()].sort(
      (a, b) => b.score - a.score || a.ch - b.ch,
    );
    if (choices.length)
      page.chapterSuggestion = choices.slice(0, 3).map(({ score, ...s }) => s);
  }
}
