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
export function parseItems(rows) {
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
    if (f.failed || f.duplicate || f.hold || roleOf(f) !== "试卷") continue;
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
    papers.set(key, record);
  }
  return [...papers.values()];
}

// Use the same paper and question numbering as the map. Never copy the stem
// into the handbook. A composite question may have several independent skills.
export function methodSources(papers) {
  const index = new Map();
  for (const [paperIndex, paper] of papers.entries()) {
    for (const [questionIndex, q] of paper.questions.entries()) {
      for (const method of q.methods) {
        const children = q.children.filter(child=>child.methods.includes(method));
        const refs = children.length ? children.flatMap(child=>child.refs) : q.refs;
        const parts = children.map(child=>"（"+child.number+"）").join("、");
        const label = [
          "卷 "+(paperIndex+1),
          paper.year ? paper.year+" 年" : "",
          q.section && /^[一二三四五六七八九十]+$/.test(q.section) ? "第 "+q.section+" 部分" : "",
          (q.number ? "第 "+q.number+" 题" : "题号待核对 · 顺序 "+(questionIndex+1))+parts,
        ].filter(Boolean).join(" · ");
        if(!index.has(method))index.set(method,[]);
        index.get(method).push({paperIndex,questionIndex,label,pages:[...new Set(refs.map(r=>r.page))]});
      }
    }
  }
  return index;
}

// Match distinctive complete stems/answers. Never block an unrelated page solely
// because it shares a short choice, a numeric result or a chapter heading.
export function isolation(files) {
  const needles = new Set();
  for (const f of files) {
    if (!f.hold || f.failed || f.duplicate) continue;
    for (const row of f.results) {
      for (const raw of row.text.split(/\r?\n/)) {
        const line = raw.normalize("NFKC").trim().replace(chapter, "");
        if (!line || heading.test(line)) continue;
        const numbered = number.test(line) || sub.test(line);
        const bare = line
          .replace(number, "")
          .replace(sub, "")
          .replace(points, "")
          .trim()
          .replace(
            /^(?:参考答案|正确答案|标准答案|答案|解析|解答|题目|原题)\s*:\s*/,
            "",
          );
        const token = norm(bare).replace(/[。？！?!]+$/, "");
        if (
          token.length >=
          (numbered || roleOf(f) === "答案" || /[:_]/.test(line) ? 6 : 14)
        )
          needles.add(token);
      }
    }
  }
  // Bucket by prefix to avoid comparing every item against every source.
  const prefixes = Map.groupBy([...needles], (x) => x.slice(0, 4));
  return (text) => {
    if (!prefixes.size || !text) return false;
    const value = norm(text);
    for (let i = 0; i <= value.length - 6; i++) {
      const candidates = prefixes.get(value.slice(i, i + 4));
      if (candidates?.some((s) => value.startsWith(s, i))) return true;
    }
    return false;
  };
}
