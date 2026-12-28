import { diagnosisStep } from "./diagnosis.js";
import { diagnose, pathway } from "./pathway.js";
import { verifyReflection } from "./reflection.js";
import { grade } from "./learn.js";
import { availableLesson, hash, matches } from "./questions.js";
import { coaching, guidance } from "./coaching.js";
import { chapterAliases, sourceRef, questionKey, topicInfo, revision } from "./topics.js";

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
export function unseenKeys(c, l) {
  const seen = new Set([...(c.seen || []), ...c.history.map(a => a.key || questionKey(a))]);
  return new Set(l.questions.map(questionKey).filter(k => !seen.has(k) && !c.exposures?.[k]));
}
export function startQuestion(c, l, advance = false) {
  if (!l?.questions.length) throw Error("本段没有可核验的练习");
  delete l.remedy;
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
    const fresh = advance ? unseenKeys(c,l) : null;
    const first = l.index;
    for (let n = 0; n < l.questions.length; n++) {
      l.index = (first + n) % l.questions.length;
      const candidate = questionKey(current(l));
      if (fresh?.size ? fresh.has(candidate) : !seen.has(candidate)) break;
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

// Keep the submitted attempt immutable. Corrections are a separate, assisted
// session on the same question, followed by the normal unseen-question search.
export function revisitError(l, step = 0) {
  if (l?.stage !== "result" || !l.result.errors.length)
    throw Error("请从错题进入补习");
  const q = current(l);
  const d = step === 0 ? l.result.diagnosis : diagnosisStep(l.result.diagnosis, step);
  const mistake = step === 0 ? l.result.errors[0]
    : l.result.errors[d.errorIndex];
  if (!mistake) throw Error("请从当前错题选择错步");
  const card = coaching[l.method];
  const focus = {
    cache: 2 - (d?.focus ?? 0),
    spool: mistake.name.includes("等待") ? 1 : 2,
    first: mistake.name.startsWith("FOLLOW") ? 2 : 1,
    ll: mistake.answer === "ε" ? 2 : mistake.answer === "×" ? 0 : 1,
    nfa: mistake.name.includes("初始 ε") ? 0 : 1,
  }[l.method];
  l.remedy = {
    focus: d?.focus,
    advice: d?.advice,
    alternate: d?.repeated ? pathway(l,{text:""})?.contrast || "把每一步的输入和输出分两列，找出第一次偏离参考值的位置。" : undefined,
    field: mistake.name,
    rule: card?.steps[focus ?? d?.focus] || (d?.proof && !d.proof.pass ? d.proof.why : mistake.help) || l.points[0] || l.intro,
    check: [card && mistake.help,card?.check].filter(Boolean).join(" ") || "换一组条件，重新核对这一步。",
  };
  l.session = {
    key: questionKey(q),
    repeat: true,
    started: Date.now(),
    reviewed: true,
    helpLevel: 2,
    draft: [...l.result.answers],
    confidence: null,
  };
  l.stage = "lesson";
  l.openedAt ??= Date.now();
  delete l.result;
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
  if (b.reason !== undefined) {
    if (typeof b.reason !== "string" || b.reason.length>300) throw Error("理由限 300 字");
    if(!s.solution) s.reason=b.reason;
  }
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
export function requestHelp(l, b, course = {}) {
  saveDraft(l, b);
  const s = l.session;
  if (b.action === "hint") {
    s.hintUsed = true;
    s.hintStep = Math.min(guidance(course, l, current(l)).length, (s.hintStep || 0) + 1);
    s.hintsHidden = false;
  }
  if (b.action === "review") s.reviewed = true;
  if (b.action === "solution" && !s.solution) {
    s.beforeSolution={confidence:s.confidence??null,reason:s.reason||""};
    s.solution = true;
  }
  s.helpLevel = Math.max(
    s.helpLevel,
    { hint: 1, review: 2, solution: 3 }[b.action],
  );
}
export function practiceView(c, l) {
  const q = current(l);
  const topic = c.plan && topicInfo(c, c.pages[c.active]).id;
  const { repeat, draft, helpLevel, key } = l.session;
  const shown = l.session.hintUsed || helpLevel === 1;
  const hints = shown ? guidance(c, l, q) : [];
  const step = Math.min(l.session.hintStep || 1, hints.length);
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
      canSwap: !l.session.reviewed && !draft.some(v => v.trim()) &&
        (repeat || !!c.exposures?.[key]) && unseenKeys(c,l).size > 0,
      repeat,
      helpLevel,
      draft,
      confidence: l.session.confidence,
      reason: l.session.reason || "",
      solution: l.session.solution
        ? { answers: q.answers, steps: q.steps }
        : undefined,
      hint: hints[step - 1]?.text ?? null,
      hints: hints.slice(0, step),
      nextHint: hints[step]?.title,
      hintsHidden: l.session.hintsHidden,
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
  if (l.method === "nfa") {
    const initial = q.prompt.match(/初态为 (\d+)/)?.[1];
    const closure = errors.find(e => e.name === "初始 ε 闭包");
    if (initial && closure && !closure.given.match(/\d+/g)?.includes(initial)) {
      closure.help = "漏写初态 " + initial + "。闭包允许走零条边，所以先把起点本身写入集合，再沿 ε 边扩展。";
    }
  }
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
  const aliases=chapterAliases(c);
  const topic = topicInfo(c, p, aliases).id;
  const independent =
    !repeat &&
    !promptSeen &&
    !answerSeen &&
    !helpLevel &&
    confidence !== 1 &&
    !c.history.some((a) => a.key === key);
  const verified = !!l.method && !p.unverified;
  const valid = new Set(
    c.pages.filter((x) => x.on && topicInfo(c, x, aliases).id === topic).map(revision),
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
    prev.confidence !== 1 && prev.confidence !== 2 && confidence !== 2 &&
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
    hintStep: l.session.hintStep || (hintUsed || helpLevel === 1 ? 1 : 0),
    reviewed: !!reviewed,
    manual: !!l.session.manual,
    solution: !!solution,
    confidence,
    reasoning:l.session.beforeSolution || {confidence,reason:l.session.reason||""},
    repeat,
    delayed,
    verified,
  };
  if (l.result.hintStep) {
    // Don't copy example answers into history; that source may later be reserved.
    l.result.hintsUsed = guidance(c,l,q).slice(0,l.result.hintStep)
      .map(({title,text})=>title==="同类例题" ? {title} : {title,text});
  }
  l.result.attemptId = hash(source.revision, key, now, c.history.length);
  l.result.diagnosis = diagnose(l,prev);
  verifyReflection(c,{...l.result,source,key,at:now,method:l.method});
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
