import { compileIsolation } from "./papers.js";
import { roleOf } from "./topics.js";
import { pendingReview } from "./scope.js";
import { templateMethods } from "./methods.js";
import { template } from "./learn.js";
import { questionKey, reservedKeys } from "./questions.js";

// Reuse the existing keys, including its whitespace-insensitive whole-prompt
// match (a prompt may be broken across pages or individual OCR lines).
const catalogue = Object.keys(templateMethods).flatMap((method) => {
  const lesson = template(method);
  return [lesson.example, ...lesson.questions].map((q) => [
    questionKey(q),
    q.prompt,
    JSON.stringify(q),
  ]);
});

function reserveTemplates(groups, scan, seen, exposed) {
  const keys = new Set();
  for (const group of groups) {
    const sources = group.map((f) => ({ ...f, hold: true }));
    for (const key of reservedKeys(sources)) {
      keys.add(key);
      if (seen.has(key)) exposed.add(group);
    }
  }
  if (groups.length)
    for (const [key, prompt, full] of catalogue) {
      // A worked solution or a labeled answer may match even when the prompt
      // does not. Keep both checks, including attribution to all affected papers.
      const hits = seen.has(key) ? exposed : undefined;
      const stem = scan(prompt, hits);
      if (scan(full, hits) || stem) keys.add(key);
    }
  return [...keys].sort();
}

// Match e.g. “2025 年期末 A 卷参考答案” to “2025期末试卷A”. Generic
// “试卷”/“答案” alone do not identify a pair. Do not join two papers by name.
function paperName(f) {
  return f.name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/, "")
    .replace(/[\s_\-（）()【】]/g, "")
    .replace(/(\d{4})年/g, "$1")
    .replace(
      /参考答案|标准答案|答案|题解|解答|解析|试卷|真题|题目|试题|卷/g,
      "",
    );
}

const isAnswer = (f) => roleOf(f) === "答案" || /解析|解答/.test(f.name);

// Keep attachment edges from duplicate rows: a previously imported image may
// have no packetId on its original record. Never use a bare page number as an id.
function components(files) {
  const buckets = new Map();
  const links = new Map();
  const answerNames = Map.groupBy(files.filter(isAnswer), paperName);
  for (const f of files) {
    const keys = [`file:${f.id}`];
    if (f.hold && !isAnswer(f)) {
      const name = paperName(f);
      if (name)
        for (const answer of answerNames.get(name) || [])
          keys.push(`file:${answer.id}`);
    }
    if (f.bundle) keys.push(`bundle:${f.bundle}`);
    if (f.paperId) keys.push(`paper:${f.paperId}`);
    if (f.packetId) keys.push(`file:${f.packetId}`);
    if (f.duplicateOf) keys.push(`file:${f.duplicateOf}`);
    for (const r of [...f.results, ...(f.originalResults || [])])
      for (const v of [r, ...(r.revisions || [])])
        for (const id of v.question?.images || []) keys.push("file:" + id);
    for (const key of keys) {
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(f);
    }
    links.set(f, keys);
  }
  const groups = [];
  for (const f of files) {
    if (!links.has(f)) continue;
    const group = new Set([f]);
    for (const member of group) {
      for (const key of links.get(member)) {
        for (const linked of buckets.get(key) || []) group.add(linked);
        buckets.delete(key);
      }
      links.delete(member);
    }
    groups.push([...group]);
  }
  return groups;
}

function unreliable(f) {
  if (f.duplicate) return false;
  return (
    f.failed ||
    !f.results.length ||
    !!f.images ||
    !!f.packet?.images?.length ||
    /^(?:jpg|jpeg|png|webp)$/i.test(f.kind || f.name.split(".").at(-1)) ||
    [...f.results, ...(f.originalResults || [])].some(
      (r) =>
        !r.text?.trim() ||
        pendingReview(r) ||
        r.ocr ||
        r.question?.images?.length ||
        r.question?.missing?.length,
    )
  );
}

function scanGroup(group, scan) {
  const hits = new Set();
  for (const f of group) {
    if (f.packet?.text) scan(f.packet.text, hits);
    for (const rows of [f.results, f.originalResults || []]) {
      scan(rows.map((r) => r.text).join("\n"), hits);
      for (const r of rows) {
        if (r.question) scan(JSON.stringify(r.question), hits);
        for (const old of r.revisions || []) {
          scan(old.text, hits);
          if (old.question) scan(JSON.stringify(old.question), hits);
        }
      }
    }
  }
  return hits;
}

// A separately bundled version can identify another answer sheet. Index only
// those answers, not every paragraph of a lecture containing a copied stem.
function addLinkedAnswers(groups, reserved) {
  const entries = reserved.flatMap((group) => group.map((f) => [f, group]));
  const scan = compileIsolation(entries);
  const extra = [];
  const linked = new Map();
  const groupOf = new Map();
  for (const group of groups) for (const f of group) groupOf.set(f, group);
  const byName = Map.groupBy([...groupOf.keys()].filter(isAnswer), paperName);
  for (const group of groups) {
    if (group.some((f) => f.hold)) continue;
    const answers = new Set(group.filter(isAnswer));
    for (const f of group) {
      if (isAnswer(f) || roleOf(f) !== "试卷") continue;
      const name = paperName(f);
      if (name) for (const a of byName.get(name) || []) answers.add(a);
    }
    if (!answers.size) continue;
    for (const owner of scanGroup(group, scan)) {
      for (const answer of answers) {
        // Propagate to the entire original, including blank or image-only
        // keys which cannot produce a lexical match against their own text.
        const source = groupOf.get(answer);
        if (!linked.has(source)) linked.set(source, new Set());
        linked.get(source).add(owner);
        answer.holdoutSource = true;
        extra.push([answer, owner]);
      }
    }
  }
  return {
    scan: extra.length ? compileIsolation([...entries, ...extra]) : scan,
    linked,
  };
}

// Run before replacing the previous pages. A file could be read in the library
// even before confirming a scope; absence of a lesson is not proof of blindness.
export function applyHoldout(c) {
  const prior = new Set((c.pages || []).map((p) => p.file));
  for (const f of c.files) {
    delete f.overlap;
    delete f.holdoutSource;
    if (prior.has(f.id)) f.wasAvailable = true;
  }
  if (!c.files.some((f) => f.hold)) {
    for (const f of c.files)
      if (!f.failed && !f.duplicate) f.wasAvailable = true;
    c.reserved = [];
    return () => false;
  }
  const groups = components(c.files);
  const reserved = groups.filter((group) => group.some((f) => f.hold));
  const { scan, linked } = addLinkedAnswers(groups, reserved);
  const exposed = new Set();
  const taken = new Set(c.examPapers || []);
  const seen = new Set([...(c.seen || []), ...Object.keys(c.exposures || {})]);
  for (const entry of c.history || []) {
    if (entry.key) seen.add(entry.key);
    if (entry.source?.file) prior.add(entry.source.file);
  }
  c.reserved = reserveTemplates(reserved, scan, seen, exposed);
  if (reserved.length) {
    for (const value of [
      c.pages,
      c.groups,
      c.overview,
      c.lessons,
      c.reader,
      c.mockLog,
      c.tutorials,
      c.methodComparison,
      c.history,
      c.clips,
    ])
      if (value) scan(JSON.stringify(value), exposed);
    // Cached partial summaries feed the next synthesis request. Invalidate
    // only affected sections so unrelated long-course work can still resume.
    for (const [key, notes] of Object.entries(c.readNotes || {}))
      if (scan(JSON.stringify(notes), exposed)) delete c.readNotes[key];
  }
  for (const group of groups) {
    const held = group.some((f) => f.hold);
    const available = group.some(
      (f) => f.wasAvailable || f.exposed || prior.has(f.id) || taken.has(f.id),
    );
    const hits =
      reserved.length && (!held || available)
        ? scanGroup(group, scan)
        : new Set();
    for (const owner of linked.get(group) || []) {
      hits.add(owner);
      if (group.some(unreliable))
        for (const f of owner) if (f.hold) f.blindUnsafe = true;
    }
    if (held && available) exposed.add(group);
    if (available) for (const owner of hits) exposed.add(owner);
    const unsafe = held && group.some(unreliable);
    for (const f of group) {
      if (f.hold) {
        if (unsafe) f.blindUnsafe = true;
      } else if (held || hits.size) {
        f.overlap = true;
        if (held) f.holdoutSource = true;
      } else if (!f.failed && !f.duplicate) f.wasAvailable = true;
    }
  }
  for (const group of exposed)
    for (const f of group) if (f.hold) f.exposed = true;
  return (text) => scan(text);
}
