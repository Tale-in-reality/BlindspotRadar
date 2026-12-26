import { grade } from "./learn.js";
import { availableLesson, hash, matches } from "./questions.js";
import { methods } from "./methods.js";
import { sourceRef, questionKey, topicInfo, revision } from "./topics.js";

export function materialFor(p, c) {
  const lesson = availableLesson(c, p);
  if (lesson && !p.unverified) return lesson;
  return {
    concept: "原文阅读",
    intro: p.unverified
      ? "请先到资料中心逐页核对 OCR 或疑似乱码，确认后才能练习。"
      : "这段资料暂时没有可核验的练习。请阅读原文，试着复述要点。",
    points: [p.text],
    questions: [],
    source: "仅阅读",
  };
}
export function current(l) {
  return l?.questions?.length
    ? l.questions[l.index % l.questions.length]
    : null;
}
export function startQuestion(c, l, advance = false) {
  if (!l?.questions.length) throw Error("本段没有可核验的练习");
  if (advance) {
    l.index++;
    delete l.session;
    delete l.result;
  }
  if (!l.session) {
    const seen = new Set([
      ...(c.seen || []),
      ...c.history.map((a) => a.key || questionKey(a)),
    ]);
    const first = l.index;
    for (let n = 0; n < l.questions.length; n++) {
      l.index = (first + n) % l.questions.length;
      if (!seen.has(questionKey(current(l)))) break;
      if (n === l.questions.length - 1) l.index = first % l.questions.length;
    }
    const key = questionKey(current(l));
    l.session = {
      key,
      repeat: seen.has(key),
      started: Date.now(),
      helpLevel: 0,
      draft: [],
    };
    seen.add(key);
    c.seen = [...seen];
  }
  l.stage = "practice";
}
export function recordExposure(c, text) {
  for (const { key, solution } of matches(text)) {
    c.exposures ??= {};
    c.exposures[key] = Math.max(c.exposures[key] || 0, solution ? 2 : 1);
  }
}
function exposure(c, session) {
  const seen = c.exposures?.[session.key];
  return {
    promptSeen: !!seen,
    answerSeen:
      seen === 2 ||
      !!session.solution ||
      c.history.some(
        (a) =>
          (a.key || questionKey(a)) === session.key && a.correct?.length > 0,
      ),
  };
}
export function saveDraft(l, b) {
  if (l?.stage !== "practice" || !l.session) throw Error("请先进入练习");
  const s = l.session;
  if (b.key && b.key !== s.key) throw Error("当前题目已变化，请刷新");
  const draft = b.draft ?? s.draft;
  if (
    !Array.isArray(draft) ||
    draft.length > current(l).fields.length ||
    draft.some((x) => typeof x !== "string" || x.length > 300)
  )
    throw Error("草稿无效");
  if (b.confidence !== undefined)
    s.confidence = [1, 2, 3, 4].includes(b.confidence) ? b.confidence : null;
  s.firstAnswers ??= Array(current(l).fields.length).fill("");
  s.edits ??= [];
  for (const [i, value] of draft.entries()) {
    if (value.trim() && !s.firstAnswers[i]) s.firstAnswers[i] = value;
    if ((s.draft[i] || "") !== value) {
      if (s.edits.length < 300)
        s.edits.push({ field: i, value, at: Date.now() });
      else s.editsTruncated = true;
    }
  }
  s.draft = [...draft];
}
export function requestHelp(l, b) {
  saveDraft(l, b);
  const s = l.session;
  if (b.action === "hint") s.hintUsed = true;
  if (b.action === "review") s.reviewed = true;
  if (b.action === "solution") s.solution = true;
  s.helpLevel = Math.max(
    s.helpLevel,
    { hint: 1, review: 2, solution: 3 }[b.action],
  );
}
export function practiceView(c, l) {
  const q = current(l);
  const topic = c.plan && topicInfo(c, c.pages[c.active]).id;
  const { repeat, draft, helpLevel, key } = l.session;
  return {
    id: c.id,
    name: c.name,
    active: c.active,
    version: c.version,
    practicing: true,
    lesson: {
      stage: "practice",
      index: l.index,
      question: { prompt: q.prompt, fields: q.fields },
      started: l.session.started,
      planned: c.plan?.tasks.some(
        (t) => t.topic === topic && t.ready <= Date.now(),
      ),
      key,
      ...exposure(c, l.session),
      repeat,
      helpLevel,
      draft,
      confidence: l.session.confidence,
      solution: l.session.solution
        ? { answers: q.answers, steps: q.steps }
        : undefined,
      hint:
        l.session.hintUsed || helpLevel === 1
          ? methods[l.method]?.[3] ||
            "先回忆原文中对这个词的定义。若看过原文，再换一道题独立验证。"
          : null,
    },
  };
}
export function submit(c, l, b, now = Date.now()) {
  if (l?.stage !== "practice" || !l.session) throw Error("请勿重复提交");
  const q = current(l),
    p = c.pages[c.active],
    { key, repeat, helpLevel, started } = l.session;
  if (b.key && b.key !== key) throw Error("当前题目已变化，请刷新");
  const errors = grade(q, b.answers);
  saveDraft(l, { ...b, draft: b.answers });
  const {
    confidence = null,
    firstAnswers,
    edits,
    editsTruncated,
    hintUsed,
    reviewed,
    solution,
  } = l.session;
  const { promptSeen, answerSeen } = exposure(c, l.session);
  const source = sourceRef(p);
  const topic = topicInfo(c, p).id;
  const independent =
    !repeat &&
    !promptSeen &&
    !answerSeen &&
    !helpLevel &&
    confidence !== 1 &&
    !c.history.some((a) => a.key === key);
  const verified = !!l.method && !p.unverified;
  const valid = new Set(
    c.pages.filter((x) => x.on && topicInfo(c, x).id === topic).map(revision),
  );
  const prev = c.history.findLast(
    (a) =>
      a.verified &&
      !c.reserved?.includes(a.key) &&
      a.method === l.method &&
      valid.has(a.source?.revision),
  );
  const delayed = !!(
    prev &&
    prev.independent &&
    !prev.errors.length &&
    prev.confidence !== 1 &&
    now - prev.at >= 86400000 &&
    independent
  );
  l.result = {
    errors,
    answers: b.answers,
    correct: q.answers,
    steps: q.steps,
    independent,
    helpLevel,
    promptSeen,
    answerSeen,
    hintUsed: !!hintUsed || helpLevel === 1,
    reviewed: !!reviewed,
    solution: !!solution,
    confidence,
    repeat,
    delayed,
    verified,
  };
  c.history.push({
    ...l.result,
    id: c.active,
    topic,
    source,
    key,
    firstAnswers,
    edits,
    editsTruncated,
    questionVersion: hash(q.prompt, q.fields, q.kind, q.answers, q.steps),
    graderVersion: 1,
    title: l.concept,
    prompt: q.prompt,
    at: now,
    elapsed: Math.max(0, now - started),
    method: l.method,
  });
  l.stage = "result";
  delete l.session;
  return topic;
}
// Keep legacy attempts as snapshots. Old model keys must never be scored again.
export function upgrade(c) {
  if (!c) return c;
  if (c.studySchema >= 3) return c;
  if (c.studySchema === 2) {
    // Old templates may now be inapplicable or target a different skill.
    for (const [id, l] of Object.entries(c.lessons)) {
      const p = c.pages[id];
      if (!p) continue;
      const replacement = materialFor(p, c);
      if (l.method !== replacement.method)
        c.lessons[id] = { ...replacement, index: 0, stage: "lesson" };
    }
    return c;
  }
  const files = new Map(
    c.files.filter((f) => !f.duplicate).map((f) => [f.id, f]),
  );
  for (const p of c.pages) {
    const f = files.get(p.file);
    if (!f) continue;
    p.partIndex ??= Math.max(
      0,
      f.results.findIndex((x) => x.loc === p.loc),
    );
    const row = f.results[p.partIndex];
    p.unverified ??= !row?.checked && (!!row?.ocr || /�|□{2,}/.test(p.text));
  }
  for (const [i, l] of Object.entries(c.lessons)) {
    const p = c.pages[i];
    if (!p) {
      delete c.lessons[i];
      continue;
    }
    const replacement = materialFor(p, c);
    if (
      l.source?.startsWith("AI") ||
      !l.questions?.length ||
      p.unverified ||
      replacement.questions.length !== l.questions.length ||
      l.questions.some((q, j) => q.prompt !== replacement.questions[j]?.prompt)
    ) {
      c.lessons[i] = { ...replacement, index: 0, stage: "lesson" };
      continue;
    }
    l.method = replacement.method;
    l.questions = replacement.questions;
    if (l.stage === "practice") {
      startQuestion(c, l);
      l.session.helpLevel = 2;
    }
  }
  for (const a of c.history) if (!a.source) a.verified = false;
  c.studySchema = 2;
  return c;
}
