import { paperStructure } from "./paper-structure.js";
import { hash } from "./questions.js";
import { detect } from "./methods.js";
import { roleOf } from "./topics.js";

const norm = (s) => s.normalize("NFKC").replace(/\s/g, "");
const number =
  /^(?:第\s*(\d{1,3})\s*题\s*[.、:：]?|(\d{1,3})\s*(?:[、)）:：]|[.．](?!\d)))\s*/;
const sub = /^[（(]\s*(\d{1,3})\s*[）)]\s*/;
const points = /[（(【[]\s*(?:共|本题)?\s*(\d+(?:\.\d+)?)\s*分\s*[）)】\]]/;
const type =
  /单项选择题|多项选择题|选择题|单选题|多选题|计算题|综合题|证明题|填空题|简答题|判断题|分析题|论述题|设计题|名词解释/;
const heading =
  /^(?:[一二三四五六七八九十]+[、.．]\s*)?(单项选择题|多项选择题|选择题|单选题|多选题|计算题|综合题|证明题|填空题|简答题|判断题|分析题|论述题|设计题|名词解释)(?:\s*[（(].*)?$/;
const chapter = /^第\s*[\d一二三四五六七八九十]+\s*章\s*/;

function item(no, kind = null) {
  return {
    number: no,
    type: kind,
    points: null,
    stem: "",
    children: [],
    refs: [],
  };
}
function cite(q, row) {
  const ref = {
    file: row.file,
    loc: row.loc,
    page: row.id,
    part: row.partIndex,
  };
  if (
    !q.refs.length ||
    q.refs.at(-1).page !== ref.page ||
    q.refs.at(-1).loc !== ref.loc
  )
    q.refs.push(ref);
}
function finish(q) {
  q.children.forEach(finish);
  if (
    q.points === null &&
    q.children.length &&
    q.children.every((s) => s.points !== null)
  )
    q.points = q.children.reduce((sum, s) => sum + s.points, 0);
  q.methods = [
    ...new Set(
      [detect(q.stem), ...q.children.flatMap((s) => s.methods)].filter(Boolean),
    ),
  ];
  q.incomplete =
    !q.number ||
    q.points === null ||
    !q.type ||
    (!q.stem && !q.children.length);
}
// For uniform sections the heading is evidence only after reconciliation.
// Keep the existing loose parser for fragments and individually scored subparts.
export function parseItems(rows) {
  const parsed = paperStructure(rows);
  const slots = parsed.uniform ? parsed.unreconciled : parsed.slots;
  if (!slots?.length) {
    if (rows.some(r => /https?:\/\//i.test(r.text)) &&
        !rows.some(r => r.text.split(/\r?\n/).some(l => number.test(l.trim())))) return [];
    return parseFragments(rows);
  }
  return slots.map(slot => {
    const fragments = slot.lines.map(({row,text}) => ({...row, text}));
    const [q] = parseFragments(fragments);
    const parent = q || item(String(slot.number));
    parent.section = slot.section;
    parent.type = slot.type;
    parent.number = String(slot.number);
    parent.points = parsed.unreconciled ? null : slot.max;
    for (const child of parent.children) {
      child.type ??= slot.type;
      if (parsed.unreconciled) child.points = null;
    }
    finish(parent);
    return parent;
  });
}
function parseFragments(rows) {
  const items = [];
  let parent,
    child,
    section = null,
    kind = null;
  for (const row of rows) {
    for (const raw of row.text.split(/\r?\n/)) {
      let line = raw.trim().normalize("NFKC").replace(chapter, "");
      if (!line) continue;
      const title = line.match(heading);
      if (title) {
        section =
          line.split(/[、.]/).length > 1 ? line.split(/[、.]/)[0] : null;
        kind = title[1];
        parent = child = null;
        continue;
      }
      if (/^(?:19|20)\d{2}.*(?:考试|试卷|样卷|真题)/.test(line)) continue;
      const n = line.match(number);
      if (n || !parent) {
        parent = item(n?.[1] || n?.[2] || null, kind);
        parent.section = section;
        items.push(parent);
        child = null;
        if (n) line = line.slice(n[0].length);
      }
      const s = line.match(sub);
      if (s) {
        child = item(s[1], parent.type);
        parent.children.push(child);
        line = line.slice(s[0].length);
      }
      const target = child || parent;
      const score = line.match(points);
      if (score) {
        target.points ??= Number(score[1]);
        line = line.replace(points, "").trim();
      }
      target.type = line.match(type)?.[0] || target.type;
      target.stem += (target.stem && line ? "\n" : "") + line;
      cite(parent, row);
      if (child) cite(child, row);
    }
  }
  items.forEach(finish);
  return items;
}

// Bundle joins take precedence over file names. Equal text joins duplicate copies.
export function indexPapers(files) {
  const papers = files.filter(
    (f) => !f.failed && !f.duplicate && roleOf(f) === "试卷",
  );
  const groups = new Map(),
    parent = new Map();
  function root(id) {
    let current = id;
    while (parent.has(current)) current = parent.get(current);
    if (current !== id) parent.set(id, current);
    return current;
  }
  for (const f of files) delete f.paperId;
  for (const f of papers) {
    const keys = [hash("paper", norm(f.results.map((r) => r.text).join("\n")))];
    if (f.bundle) keys.push(hash("bundle", f.bundle));
    for (const key of keys) {
      const match = groups.get(key);
      if (match && root(match) !== root(f.id))
        parent.set(root(f.id), root(match));
      groups.set(key, f.id);
    }
  }
  for (const f of papers) f.paperId = root(f.id);
}

export function paperEvidence(c) {
  if (!c.groups?.length) return [];
  const papers = new Map(),
    seen = new Set();
  const pages = Map.groupBy(
    c.pages.filter((p) => p.on && !p.unverified),
    (p) => p.file,
  );
  for (const f of c.files) {
    if (f.failed || f.duplicate || f.hold || f.holdoutSource || f.overlap || roleOf(f) !== "试卷")
      continue;
    const rows = pages.get(f.id);
    if (!rows?.length) continue;
    const key = f.paperId || f.bundle || f.id;
    const signature = hash(key, norm(rows.map((p) => p.text).join("\n")));
    if (seen.has(signature)) continue;
    seen.add(signature);
    const year = (f.name + "\n" + rows[0].text.slice(0, 120)).match(
      /(?<!\d)((?:19|20)\d{2})(?!\d)/,
    )?.[1];
    const record = papers.get(key) || {
      id: key,
      name: f.bundle || f.name,
      year: year ? Number(year) : null,
      questions: [],
      knownPoints: 0,
      unknownPoints: 0,
    };
    for (const q of parseItems(rows)) {
      record.questions.push(q);
      if (q.points === null) record.unknownPoints++;
      else record.knownPoints += q.points;
    }
    if (record.questions.length) papers.set(key, record);
  }
  return [...papers.values()];
}

// The owner is the reserved component, not the matching lecture. Attribute
// exposure only to the papers whose material actually matched.
const compact = (s) =>
  norm(s)
    .toLowerCase()
    .replace(/[\p{Cf}，,。;；:?!、"“”‘’]/gu, "");
function* grams(s) {
  for (let i = 0; i <= s.length - 3; i++) yield s.slice(i, i + 3);
}

const answerLabel =
  /(?:参考答案|正确答案|标准答案|答案|解答|解析|答|"answers?")\s*(?:[:=]|为|是)\s*[\["]*/i;
const shortValue = /^([^\s"，,。;；!?、】\]]{1,5})(?=$|[\s"，,。;；!?、】\]])/;
function* answerParts(text, answerFile = false) {
  for (const line of text
    .normalize("NFKC")
    .split(
      /\r?\n|\\n|;|[,、\s](?=第\s*\d+\s*题|\d{1,3}[、):]|\d{1,3}\.(?!\d))/,
    )) {
    const n = line.trim().match(number);
    const label = line.match(answerLabel);
    if (!n && !label && !answerFile) continue;
    const tail = (
      label
        ? line.slice(label.index + label[0].length)
        : line.trim().replace(number, "")
    )
      .replace(points, "")
      .trim();
    const value = tail.match(shortValue)?.[1];
    if (
      !label &&
      value &&
      tail
        .slice(value.length)
        .trim()
        .replace(/[。.!?]$/, "")
    )
      continue;
    if (value)
      yield {
        no: n?.[1] || n?.[2],
        value: value.toLowerCase(),
        labeled: !!label,
      };
  }
}

const questionStart =
  /^(?:第\s*[一二三四五六七八九十百\d]+\s*题|\d{1,3}\s*[、):]|\d{1,3}\.(?!\d))/;

// Keep both the original OCR rows and the reassembled file. A numbered stem
// may stop mid-word on one page and continue through the next several rows.
function* reservedTexts(f) {
  for (const rows of [f.results || [], f.originalResults || []]) {
    if (rows.length > 1) yield rows.map((r) => r.text).join("\n");
    for (const row of rows) {
      for (const v of [row, ...(row.revisions || [])]) {
        if (v.text) yield v.text;
        const q = v.question;
        if (q?.stem) yield "题目：" + q.stem;
        if (q?.answer) yield "答案：" + q.answer;
        if (q?.comment) yield "解析：" + q.comment;
      }
    }
  }
  if (f.packet?.text) yield f.packet.text;
}

function* questionVariants(text) {
  yield* questionLines(text);
  // Keep the unsplit form too: a decimal or an enumerated calculation step
  // need not be a new question.
  const dense = text.replace(
    /(?<=[。！？；;?! \t])(?=第\s*\d{1,3}\s*题|\d{1,3}\s*(?:[、)）]|[.．](?!\d)))/g,
    "\n",
  );
  if (dense !== text) yield* questionLines(dense);
}

function* questionLines(text) {
  // An OCR line wrap can leave only a generic instruction on the final line.
  // Reassemble the numbered question before indexing, not each such suffix.
  let pending = "";
  for (const raw of text.normalize("NFKC").split(/\r?\n/)) {
    const line = raw.trim().replace(chapter, "");
    if (
      !line ||
      heading.test(line) ||
      questionStart.test(line) ||
      sub.test(line) ||
      answerLabel.test(line)
    ) {
      if (pending) yield pending;
      pending = "";
    }
    if (!line || heading.test(line)) continue;
    if (pending || questionStart.test(line)) pending += line;
    else yield line;
  }
  if (pending) yield pending;
}

export function compileIsolation(entries) {
  const exact = new Map(),
    fuzzy = new Map(),
    short = new Map();
  function add(map, key, value) {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(value);
  }
  for (const [f, owner] of entries) {
    if (f.failed || f.duplicate) continue;
    const tokens = new Set();
    const answerFile = roleOf(f) === "答案" || /解析|解答/.test(f.name);
    for (const version of reservedTexts(f)) {
      for (const { no, value, labeled } of answerParts(version, answerFile))
        if (answerFile || labeled) add(short, value, { owner, no });
      for (const line of questionVariants(version)) {
        const numbered = questionStart.test(line) || sub.test(line);
        const bare = line
          .replace(number, "")
          .replace(questionStart, "")
          .replace(sub, "")
          .replace(points, "")
          .trim()
          .replace(
            /^(?:参考答案|正确答案|标准答案|答案|解析|解答|题目|原题)\s*:\s*/,
            "",
          );
        const token = compact(bare);
        if (
          numbered &&
          token.length >= 3 &&
          token.length < 6 &&
          !answerFile &&
          /[\p{Script=Han}]/u.test(token)
        ) {
          const n = line.match(number);
          if (n) add(short, token, { owner, no: n[1] || n[2], stem: true });
        }
        if (
          token.length >= (numbered || answerFile || /[:_]/.test(line) ? 6 : 14)
        )
          tokens.add(token);
      }
    }
    for (const token of tokens) {
      add(exact, token.slice(0, 4), { token, owner });
      // Distinct trigrams tolerate local edits and clause reordering. Keep
      // numerically different variants of the same exercise usable.
      if (token.length < 11 || token.length > 512) continue;
      const parts = new Set(grams(token));
      if (parts.size < 9) continue;
      const item = {
        owner,
        required: Math.ceil(parts.size * 0.63),
        length: token.length,
        numbers: token.match(/\d+/g) || [],
        // The instructions may be identical while the given production,
        // equation or assignment is different. Require its symbol sequence.
        formulas:
          token.match(
            /[a-zα-ω][a-zα-ω\d'()+*/-]*(?:→|=|->)[a-zα-ω\d'()+*/|→=-]+/g,
          ) || [],
      };
      for (const part of parts) add(fuzzy, part, item);
    }
  }
  return (text, hits) => {
    if (!text || (!exact.size && !short.size)) return false;
    let found = false;
    if (short.size) {
      for (const { no, value, labeled } of answerParts(text)) {
        for (const item of short.get(value) || []) {
          if (no && item.no && no !== item.no) continue;
          if (item.stem && labeled) continue;
          if (!labeled && (!no || !item.no)) continue;
          if (!hits) return true;
          hits.add(item.owner);
          found = true;
        }
      }
    }
    if (!exact.size) return found;
    const value = compact(text);
    const counts = new Map();
    for (let i = 0; i <= value.length - 3; i++) {
      for (const { token, owner } of exact.get(value.slice(i, i + 4)) || []) {
        if (!value.startsWith(token, i)) continue;
        if (!hits) return true;
        hits.add(owner);
        found = true;
      }
      const part = value.slice(i, i + 3);
      for (const item of fuzzy.get(part) || []) {
        if (hits?.has(item.owner)) continue;
        if (!counts.has(item)) counts.set(item, new Map());
        const seen = counts.get(item);
        seen.delete(part);
        seen.set(part, i);
        const start = i - item.length * 1.5;
        for (const [key, pos] of seen) {
          if (pos >= start) break;
          seen.delete(key);
        }
        if (seen.size < item.required) continue;
        const window = value.slice(Math.max(0, start), i + 3);
        if (item.formulas.some((formula) => !window.includes(formula)))
          continue;
        if (item.numbers.length) {
          const nums = window.match(/\d+/g) || [];
          let next = 0;
          for (const n of item.numbers) {
            next = nums.indexOf(n, next) + 1;
            if (!next) break;
          }
          if (!next) continue;
        }
        if (!hits) return true;
        hits.add(item.owner);
        found = true;
      }
    }
    return found;
  };
}

export function isolation(files) {
  const scan = compileIsolation(
    files.filter((f) => f.hold || f.holdoutSource).map((f) => [f, f]),
  );
  return (text) => scan(text);
}
