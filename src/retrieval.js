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

// Keep boundaries between Latin words. Spaces inserted inside Chinese slide
// text should not break a search, but "in" must never match "inductor".
const normalize = (s) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .trim()
    .replace(/\s+/gu, " ")
    .replace(/(?<=\p{Script=Han}) | (?=\p{Script=Han})/gu, "");
const latin = (s) => /[a-z0-9_]/.test(s);
function contains(text, term) {
  for (let i = text.indexOf(term); i >= 0; i = text.indexOf(term, i + 1)) {
    if (
      (!latin(term[0]) || !i || !latin(text[i - 1])) &&
      (!latin(term.at(-1)) ||
        i + term.length === text.length ||
        !latin(text[i + term.length]))
    )
      return true;
  }
  return false;
}
const commonWords = new Set(
  "a an the where how what why which when this these is are was be does do on at in of for to with from by and or into about explain can as it that 有什 么是 怎样 哪些 介绍 需要 关系 中的 是什 能否".split(
    " ",
  ),
);
function indexTerms(s) {
  const result = new Set();
  // A PDF may separate the initial letter of a hyphenated adjective. Match
  // that form as a phrase without manufacturing a literal or an acronym.
  const phraseText = s
    .replace(/\b([a-z]) ([a-z]{3,}) *- *(?=[a-z]{2,}\b)/g, "$1$2 ")
    .replace(/([a-z]) *- *(?=[a-z])/g, "$1 ");
  for (const word of tokens(s)) {
    if (commonWords.has(word)) continue;
    result.add(word);
    if (/^[a-z]{4,}s$/.test(word) && !/(ss|us|is)$/.test(word))
      result.add(word.slice(0, -1));
  }
  // Preserve the association between adjacent English terms. Bag-of-words
  // matches on "types" or "main" alone otherwise outrank the requested topic.
  for (const m of phraseText.matchAll(
    /(?:^|[^a-z0-9_])([a-z][a-z0-9_]{1,30})(?= +([a-z][a-z0-9_]{1,30})(?![a-z0-9_]))/g,
  )) {
    if (!commonWords.has(m[1]) && !commonWords.has(m[2]))
      result.add(m[1] + " " + m[2]);
  }
  return result;
}

// Versioned lexical index: no embedding uploads. Rebuild after any course edit.
let cache;
// Expand a match only to contiguous source text. Never skip over an answer
// marker, a blank paragraph, or a sentence hidden by the reserve filter.
const sensitive =
  /参考答案|正确答案|我的答案|得分|标准答案|答案解析|(?:^|\n)答案[:：]/;
function answerLine(text) {
  return sensitive.test(text.normalize("NFKC").replace(/[ \t\u3000]/g, ""));
}
function completeQuote(text, start, quote, blocked, terms, needle) {
  const end = start + quote.length;
  const stop = /[。；！？]/u;
  const left = (from, limit) => {
    while (from > 0 && from > limit && !stop.test(text[from - 1])) from--;
    return from;
  };
  const right = (from, limit) => {
    while (from < text.length && from < limit && !stop.test(text[from])) from++;
    return from;
  };
  const safe = (s) =>
    !answerLine(s) &&
    !blocked(s) &&
    !s
      .split(/[\r\n。；！？]/u)
      .some((line) => line.trim() && blocked(line.trim()));
  // Share the budget between the heading and the following explanation.
  // Spend unused space on the other side without losing the actual match.
  let a = left(start, start - Math.floor((240 - quote.length) / 2)),
    b = right(end, a + 240);
  a = left(a, b - 240);
  const wrapped = text.slice(a, b);
  if (/\n\s*\n/.test(wrapped) || !safe(wrapped))
    return { value: quote, offset: 0 };
  // On lecture slides, a heading or a short statement can be separated from
  // its definition by punctuation. Only include complementary nearby text.
  const evidence = normalize(wrapped);
  const covered = new Set(indexTerms(evidence));
  const options = [];
  if (a > 1 && /[。；]/.test(text[a - 1]))
    options.push([left(a - 1, b - 240), b]);
  if (b < text.length - 1 && /[。；]/.test(text[b]))
    options.push([a, right(b + 1, a + 240)]);
  const neighbors = [];
  for (const [from, to] of options) {
    const extra = text.slice(from < a ? from : b, from < a ? a : to);
    const next = normalize(extra);
    if (
      !next ||
      /\n\s*\n/.test(text.slice(from, to)) ||
      !safe(text.slice(from, to))
    )
      continue;
    const words = indexTerms(next);
    const gain = [...terms].filter(
      (t) => !covered.has(t) && words.has(t),
    ).length;
    const continuity = /^(?:这|因此|所以|其中|即|二是|由此|从而|故|可见)/.test(
      from < a ? evidence : next,
    );
    // A preceding glossary definition can explain a term that the matching
    // sentence merely mentions. Prefer it over unrelated slide text.
    const definition = extra.split(/\r?\n/).some((line) => {
      const head = normalize(line).match(
        /^([\p{Script=Han}a-z0-9_]{2,16}):/u,
      )?.[1];
      return head && contains(needle, head) && contains(evidence, head);
    });
    if (
      gain ||
      definition ||
      continuity ||
      extra.startsWith("；") ||
      extra.endsWith("；")
    )
      neighbors.push({ from, to, gain: gain + (definition ? 4 : 0) });
  }
  for (const { from, to } of neighbors.sort((x, y) => y.gain - x.gain)) {
    const lo = Math.min(a, from),
      hi = Math.max(b, to);
    if (hi - lo <= 240 && safe(text.slice(lo, hi))) {
      a = lo;
      b = hi;
    }
  }
  const raw = text.slice(a, b);
  return {
    value: raw.trim(),
    offset: start - a - (raw.length - raw.trimStart().length),
  };
}

function queryIntent(needle) {
  const definition = /定义|含义|什么意思|什么是|是指|叫什么|依据什么|概念/.test(
    needle,
  );
  const list = /分类|哪些|哪几|分为|种类|类型|几种/.test(needle);
  const codes = [
    ...needle.matchAll(/(?<![a-z0-9_])[a-z][a-z0-9_]{1,9}(?![a-z0-9_])/g),
  ]
    .map((m) => m[0])
    .filter((s) => !commonWords.has(s));
  const filenames = [
    ...needle.matchAll(
      /(?<![a-z0-9_])[a-z][a-z0-9_-]{1,40}\.[a-z]{1,6}(?![a-z0-9_])/g,
    ),
  ].map((m) => m[0]);
  return (text, n) => {
    const defined = text.match(/^([\p{Script=Han}a-z0-9_]{2,16}):/u)?.[1];
    let boost =
      defined && needle.startsWith(defined) && contains(needle, defined)
        ? 6
        : 0;
    if (filenames.some((name) => contains(text, name))) boost += 36;
    if (n >= 2 || (n === 1 && codes.some((code) => contains(text, code)))) {
      if (
        definition &&
        /指的是|是指|称为|指[的在]|定义为|(?:是|即)通过|叫做|是由|是将/.test(
          text,
        )
      )
        boost += 8;
      if (list && /分为|分成|主要有|包括|可分|种类|类型|一是/.test(text))
        boost += 7;
      if (codes.length && codes.some((code) => contains(text, code)))
        boost += 3;
    }
    return boost;
  };
}

export function searchCourse(c, query, blocked) {
  if (
    typeof query !== "string" ||
    query.trim().length < 2 ||
    query.length > 160
  )
    throw Error("请输入 2–160 字的课程知识点");
  const clean = normalize;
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
    let size = 0,
      clipped = false;
    for (const page of visible) {
      if (page.text.length > 12000) clipped = true;
      const content = page.text.slice(0, 12000);
      let suppressedUntil = 0;
      for (const match of content.matchAll(/[^。；！？\n\r]{1,240}/gu)) {
        const quote = match[0];
        if (size >= 3000000 || rows.length >= 40000) break;
        if (match.index < suppressedUntil) continue;
        if (answerLine(quote)) {
          // A PDF line break after an answer label does not end its text.
          const tail = content.slice(match.index + quote.length);
          const boundary = tail.search(/[。；！？]|\n\s*\n/);
          suppressedUntil =
            boundary < 0
              ? content.length
              : match.index + quote.length + boundary;
          continue;
        }
        if (quote.length < 4 || blocked(quote)) continue;
        const norm = clean(quote);
        if (norm.length < 2) continue;
        for (const m of norm.matchAll(
          /([\p{Script=Han}]{2,14}|(?<![a-z0-9-])[a-z][a-z0-9-]{1,18}) *(?:简称为?|又称为?|或称为?|也称为?|别名[:：]?|\() *([a-z][a-z0-9-]{1,18}|[\p{Script=Han}]{2,12})(?=\)|[，,。；]|$)/gu,
        )) {
          // Parentheses after an entire phrase often translate the phrase,
          // not the last word. Do not import coordinations as a single alias.
          if (
            commonWords.has(m[1]) ||
            commonWords.has(m[2]) ||
            /[和与及或]/.test(m[1]) ||
            (m[0].includes("(") && /[a-z] $/.test(norm.slice(0, m.index)))
          )
            continue;
          link(m[1], m[2]);
          link(m[2], m[1]);
        }
        size += quote.length;
        const id = rows.length;
        const terms = indexTerms(norm);
        rows.push({
          id: page.id,
          quote,
          norm,
          size: terms.size,
          start: match.index,
        });
        for (const term of terms) {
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
      truncated: clipped || size >= 3000000 || rows.length >= 40000,
    };
  }
  const { rows, postings, truncated } = cache;
  const scores = new Map(),
    needle = clean(query);
  const expanded = new Set();
  for (const [name, variants] of cache.aliases) {
    const [other] = variants;
    if (
      variants.size === 1 &&
      cache.aliases.get(other)?.size === 1 &&
      contains(needle, name) &&
      expanded.size < 6
    )
      expanded.add(other);
  }
  // Sparse term vectors: add cosine similarity and only expand explicit aliases.
  const terms = indexTerms(needle);
  const intent = queryIntent(needle);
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
  const hits = [];
  const variants = [...expanded];
  for (const [id, row] of rows.entries()) {
    const exact = contains(row.norm, needle);
    const alias = variants.find((x) => contains(row.norm, x));
    if (!exact && !alias && !scores.has(id)) continue;
    const cosine =
      (norms.get(id) || 0) / Math.sqrt(Math.max(1, terms.size * row.size));

    hits.push({
      id: row.id,
      quote: row.quote,
      start: row.start,
      exact,
      alias,
      score:
        (exact ? 10000 : alias ? (terms.size <= 3 ? 12 : 3) : 0) +
        intent(row.norm, norms.get(id) || 0) +
        cosine * 8 +
        (scores.get(id) || 0) / Math.sqrt(1 + row.norm.length / 100),
    });
  }
  // A single slide can contain several complementary short lines. Reward
  // distinct matched terms on that page, never repeated copies of one word.
  const support = new Map();
  for (const term of terms) {
    const ids = new Set((postings.get(term) || []).map((i) => rows[i].id));
    if (!ids.size) continue;
    const weight = Math.log(1 + visible.length / ids.size);
    for (const id of ids) support.set(id, (support.get(id) || 0) + weight);
  }
  for (const hit of hits) hit.score += (support.get(hit.id) || 0) * 0.6;
  const texts = new Map(visible.map((p) => [p.id, p.text.slice(0, 12000)]));
  const matchesByLine = new Map();
  const distinct = new Map(),
    pages = new Set();
  hits.sort((a, b) => b.score - a.score);
  const bestRelated = hits.find((h) => !h.exact)?.score ?? 0;
  for (const diversify of [true, false]) {
    for (const hit of hits) {
      if (distinct.size === 8) break;
      if (
        diversify &&
        !hit.exact &&
        (pages.has(hit.id) || hit.score < bestRelated * 0.55)
      )
        continue;
      if (blocked(hit.quote)) continue;
      const { start, ...item } = hit;
      const { value, offset } = completeQuote(
        texts.get(hit.id),
        start,
        hit.quote,
        blocked,
        terms,
        needle,
      );
      item.quote = value;
      const line = clean(item.quote);
      if (distinct.has(line)) continue;
      // Preserve alternative locations for identical evidence without
      // counting reprints as additional independent search results.
      if (item.quote.length >= 8) {
        if (!matchesByLine.has(hit.quote)) matchesByLine.set(hit.quote, []);
        matchesByLine.get(hit.quote).push({ item, delta: offset });
      }
      distinct.set(line, item);
      pages.add(hit.id);
    }
  }
  for (const hit of hits) {
    for (const { item, delta } of matchesByLine.get(hit.quote) || []) {
      if (
        hit.id === item.id ||
        item.also?.includes(hit.id) ||
        item.also?.length >= 4
      )
        continue;
      if (
        hit.start >= delta &&
        texts.get(hit.id).startsWith(item.quote, hit.start - delta)
      ) {
        (item.also ??= []).push(hit.id);
      }
    }
  }
  return {
    count: rows.length,
    truncated,
    hits: [...distinct.values()],
  };
}
