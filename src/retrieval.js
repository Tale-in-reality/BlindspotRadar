import { hash, revision, roleOf } from "./topics.js";
import { source } from "./reader.js";
import { matches } from "./questions.js";

function tokens(s) {
  return new Set(
    Array.from(
      s
        .toLowerCase()
        .matchAll(/(?=(\p{Script=Han}{2}))|([a-z][a-z0-9_]{1,30})/gu),
      (m) => m[1] || m[2],
    ).filter(
      (x) =>
        !/^(以下|下列|问题|什么|进行|根据|一个|简答|答题|正确|选择|分析|使用|可以|过程|如何|方法|主要|实现|其中|计算|作用|试题|判断|设计|步骤)$/.test(
          x,
        ),
    ),
  );
}
function eligible(c, p, blocked) {
  return (
    source(c, p, blocked) &&
    !matches(p.text).length &&
    !["作业", "试卷", "答案"].includes(
      roleOf(c.files.find((f) => !f.duplicate && f.id === p.file)),
    )
  );
}
// Store pointers, not retrieved text. Re-check visibility on every read.
export function lookup(c, p, blocked, card) {
  const lines = [],
    freq = new Map(),
    query = tokens(p.text.slice(0, 600));
  const stages = ["principle", "first", "next", "verify"].map((k) => [
    k,
    tokens(card?.[k] || ""),
  ]);
  const seen = new Set();
  for (const page of c.pages) {
    if (page === p || !eligible(c, page, blocked)) continue;
    const text = page.text.slice(0, 12000);
    for (const [quote] of text.matchAll(/[^。；！？\r\n]{8,240}/gu)) {
      const s = quote.trim();
      if (
        s.length < 8 ||
        p.text.includes(s) ||
        seen.has(s) ||
        /参考答案|正确答案|我的答案|得分|单选题|简答题/.test(s)
      )
        continue;
      const shared = [...tokens(s)].filter((t) => query.has(t));
      if (!shared.length || /[（(]\s{2,}[）)]|_{3,}/.test(s)) continue;
      seen.add(s);
      for (const t of shared) freq.set(t, (freq.get(t) || 0) + 1);
      lines.push({ page, s, shared });
    }
  }
  const ranked = [];
  for (const { page, s, shared } of lines) {
    const signals = shared.filter(
      (x) => x.length >= 3 || /\p{Script=Han}/u.test(x),
    );
    if (signals.length < 2 && !signals.some((x) => x.length >= 3)) continue;
    const stage = stages
      .map(([key, set]) => [key, shared.filter((t) => set.has(t)).length])
      .sort((a, b) => b[1] - a[1])[0];
    const score =
      (signals.reduce(
        (n, x) => n + Math.log(1 + lines.length / freq.get(x)),
        0,
      ) *
        (1 + Math.min(stage[1], 3) * 0.15) *
        (/解析|推导|定义|例如|首先|是指|解法|原理/.test(s) ? 1.25 : 1)) /
      Math.sqrt(1 + s.length / 100);
    ranked.push({ score, page, s, stage: stage[1] >= 2 ? stage[0] : "topic" });
  }
  const refs = [],
    files = new Set(),
    pages = new Set();
  ranked.sort((a, b) => b.score - a.score);
  for (const diversify of [true, false])
    for (const { page, s, stage, score } of ranked) {
      if (refs.length === 5) return refs;
      if (
        pages.has(page.id) ||
        score < ranked[0].score * 0.38 ||
        (diversify && files.has(page.file))
      )
        continue;
      pages.add(page.id);
      files.add(page.file);
      refs.push({
        key: revision(page),
        stage,
        start: page.text.indexOf(s),
        length: s.length,
      });
    }
  return refs;
}
export function resolve(
  c,
  refs,
  blocked,
  index = new Map(c.pages.map((p) => [revision(p), p])),
) {
  const found = [];

  for (const r of refs) {
    const page = index.get(r.key);
    if (!page || !eligible(c, page, blocked)) continue;
    const quote = page.text.slice(r.start, r.start + r.length);
    if (!blocked(quote)) found.push({ id: page.id, quote, stage: r.stage });
  }
  return found;
}

// Versioned lexical index: no embedding uploads. Rebuild after any course edit.
let cache;
export function searchCourse(c, query, blocked) {
  if (
    typeof query !== "string" ||
    query.trim().length < 2 ||
    query.length > 160
  )
    throw Error("请输入 2–160 字的课程知识点");
  const clean = (s) => s.normalize("NFKC").toLowerCase().replace(/\s/g, "");
  const visible = c.pages.filter((page) => eligible(c, page, blocked));
  const key = hash(
    c.id,
    c.version,
    visible.map((p) => [p.id, revision(p)]),
  );
  if (!c.id || c.version === undefined || !cache || cache.key !== key) {
    const rows = [],
      postings = new Map();
    const aliases = new Map();
    const link = (a, b) => {
      if (!aliases.has(a)) aliases.set(a, new Set());
      aliases.get(a).add(b);
    };
    let size = 0;
    for (const page of visible) {
      for (const [quote] of page.text
        .slice(0, 12000)
        .matchAll(/[^。；！？\n\r]{4,240}/gu)) {
        if (size >= 3000000 || rows.length >= 40000) break;
        if (/参考答案|正确答案|我的答案|得分/.test(quote)) continue;
        const norm = clean(quote);
        for (const m of norm.matchAll(
          /([\p{Script=Han}]{2,14}|[a-z][a-z0-9-]{1,18})(?:简称为?|又称为?|或称为?|也称为?|别名[:：]?|\()([a-z][a-z0-9-]{1,18}|[\p{Script=Han}]{2,12})(?=\)|[，,。；]|$)/gu,
        )) {
          link(m[1], m[2]);
          link(m[2], m[1]);
        }
        size += quote.length;
        const id = rows.length;
        rows.push({ id: page.id, quote, norm });
        for (const term of tokens(norm)) {
          if (!postings.has(term)) postings.set(term, []);
          postings.get(term).push(id);
        }
      }
    }
    cache = {
      key,
      rows,
      postings,
      aliases,
      truncated: size >= 3000000 || rows.length >= 40000,
    };
  }
  const { rows, postings, truncated } = cache;
  const scores = new Map(),
    needle = clean(query);
  const expanded = new Set();
  for (const [name, variants] of cache.aliases) {
    if (variants.size === 1 && needle.includes(name) && expanded.size < 6)
      expanded.add([...variants][0]);
  }
  // Sparse term vectors: add cosine similarity and only expand explicit aliases.
  const terms = tokens([needle, ...expanded].join(" "));
  const norms = new Map();
  for (const term of terms) {
    const hits = postings.get(term) || [];
    for (const id of hits) {
      norms.set(id, (norms.get(id) || 0) + 1);
      scores.set(
        id,
        (scores.get(id) || 0) + Math.log(1 + rows.length / hits.length),
      );
    }
  }
  const seen = new Set(),
    hits = [];
  for (const [id, row] of rows.entries()) {
    const exact = row.norm.includes(needle);
    const alias = [...expanded].find((x) => row.norm.includes(x));
    if (!exact && !alias && !scores.has(id)) continue;
    const cosine =
      (norms.get(id) || 0) /
      Math.sqrt(Math.max(1, terms.size * tokens(row.norm).size));
    if (seen.has(row.norm)) continue;
    seen.add(row.norm);
    hits.push({
      id: row.id,
      quote: row.quote,
      exact,
      alias,
      score:
        (exact ? 10000 : alias ? 1000 : 0) +
        cosine * 8 +
        (scores.get(id) || 0) / Math.sqrt(1 + row.norm.length / 100),
    });
  }
  return {
    count: rows.length,
    truncated,
    hits: hits.sort((a, b) => b.score - a.score).slice(0, 8),
  };
}
