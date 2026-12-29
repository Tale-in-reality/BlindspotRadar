import { eligible, evidenceFor, questionVersion } from "./outcomes.js";
import { diagnose, pathway } from "./pathway.js";
import { grade } from "./learn.js";
import { teachingLesson, hash, matches } from "./questions.js";
import { isolation } from "./papers.js";
import { cardFor, foundation, guidance } from "./coaching.js";
import { sourceRef, questionKey, topicInfo, revision } from "./topics.js";

export function materialFor(p, c) {
  const lesson = teachingLesson(c, p, isolation(c?.files || []));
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
// The reader only presents availability. Select again on the server at start,
// before changing the current lesson, the attempt or the exposure ledger.
function readerChoice(c, p, blocked) {
  if (!p?.on || p.unverified || !c.groups?.length) return;
  const material = teachingLesson(c, p, blocked);
  if (!material?.questions.length || blocked(JSON.stringify(material.example))) return;
  const saved = c.lessons[p.id];
  if (saved && (saved.method !== material.method ||
      saved.questions.length !== material.questions.length ||
      saved.questions.some((q,i) => questionVersion(q) !== questionVersion(material.questions[i])))) return;
  const lesson = saved ?? {...material, index: 0, stage: "lesson"};
  if (lesson.session) return {kind: "resume"};
  if (material.method === "recall") return {kind: "recall"};
  const fresh = unseenKeys(c, material);
  const index = material.questions.findIndex(q => !q.unverified &&
    fresh.has(questionKey(q)) && !blocked(JSON.stringify(q)));
  return {kind: index < 0 ? "review" : "fresh", lesson, index};
}
export function readerPracticeKind(c, p, blocked) {
  return readerChoice(c, p, blocked)?.kind;
}
export function startReaderPractice(c, p, blocked) {
  if (Object.values(c.lessons).some(l => l.session || l.stage === "practice"))
    throw Error("请先完成进行中的练习");
  const choice = readerChoice(c, p, blocked);
  if (choice?.kind !== "fresh") throw Error("本段暂无可用的未见题，请刷新教材");
  const {lesson, index} = choice;
  c.lessons[p.id] = lesson;
  c.active = p.id;
  lesson.index = index;
  delete lesson.result;
  startQuestion(c, lesson);
  c.first ??= Date.now();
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
    // A generated variant may already have been shown as another page's
    // worked example. Fixed templates retain their explicit review/swap flow.
    const fresh = advance || current(l)?.structured ? unseenKeys(c, l) : null;
    const first = l.index;
    for (let n = 0; n < l.questions.length; n++) {
      l.index = (first + n) % l.questions.length;
      const candidate = questionKey(current(l));
      if (fresh?.size ? fresh.has(candidate) : !seen.has(candidate)) break;
      if (n === l.questions.length - 1) l.index = first % l.questions.length;
    }
    const key = questionKey(current(l));
    // The train action selects the new lesson before it updates c.active.
    const id = Object.keys(c.lessons || {}).find(id => c.lessons[id] === l) ?? c.active;
    l.session = {
      key,
      questionVersion: questionVersion(current(l)),
      sourceRevision: c.pages?.[id] && revision(c.pages[id]),
      repeat: seen.has(key),
      unseenAtStart: !seen.has(key) && !c.exposures?.[key],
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
export function revisitError(l, blocked = () => false) {
  if (l?.stage !== "result" || !l.result.errors.length)
    throw Error("请从错题进入补习");
  const q = current(l);
  const mistake = l.result.errors[0];
  const card = foundation(l.method,blocked,q);
  const focus = {
    spool: mistake.name.includes("等待") ? 1 : 2,
    first: mistake.name.startsWith("FOLLOW") ? 2 : 1,
    ll: mistake.answer === "ε" ? 2 : mistake.answer === "×" ? 0 : 1,
    nfa: mistake.name.includes("初始 ε") ? 0 : 1,
  }[l.method];
  const d = l.result.diagnosis;
  l.remedy = {
    focus: d?.focus,
    advice: d?.advice,
    alternate: d?.repeated ? pathway(l,{text:""},blocked)?.contrast || "把每一步的输入和输出分两列，找出第一次偏离参考值的位置。" : undefined,
    field: mistake.name,
    rule: card?.steps[focus ?? d?.focus] || l.points[0] || l.intro,
    check: [mistake.help,card?.check].filter(Boolean).join(" "),
  };
  for (const k of ["advice","alternate","rule","check"]) {
    if (l.remedy[k] && blocked(l.remedy[k])) delete l.remedy[k];
  }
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
  if (b.action === "hint") {
    s.hintUsed = true;
    s.hintStep = Math.min(cardFor(l.method, current(l)) ? 5 : 1, (s.hintStep || 0) + 1);
    s.hintsHidden = false;
  }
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
      recall: l.method === "recall",
      index: l.index,
      question: { prompt: q.prompt, fields: q.fields },
      started: l.session.started,
      coached: !!l.session.coached,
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
export function submit(c, l, b, clock) {
  // Only offline simulations supply a clock. In production, opening the question
  // (not leaving a draft open until tomorrow) starts the retention check.
  const now = clock ?? Date.now();
  if (l?.stage !== "practice" || !l.session) throw Error("请勿重复提交");
  const q = current(l),
    p = c.pages[c.active],
    { key, repeat, helpLevel, started } = l.session;
  if (!p?.on || p.unverified || c.reserved?.includes(key) || key !== questionKey(q) ||
      (b.key && b.key !== key) ||
      (l.session.questionVersion && l.session.questionVersion !== questionVersion(q)) ||
      (l.session.sourceRevision && l.session.sourceRevision !== revision(p)))
    throw Error("当前题目或资料已变化，请刷新并核对范围");
  const errors = grade(q, b.answers);
  // Display and repair dependent fields in the order they are computed.
  // Leave the stored field/answer layout untouched for existing drafts.
  if (l.method === "cache") errors.reverse();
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
  const topic = topicInfo(c, p).id;
  const verified = !!l.method && !p.unverified && !c.reserved?.includes(key);
  const independent = verified && l.method !== "recall" && l.session.unseenAtStart === true &&
    !repeat && !promptSeen && !answerSeen &&
    helpLevel === 0 && !hintUsed && !reviewed && !solution && !l.session.manual &&
    [3, 4].includes(confidence) &&
    !c.history.some((a) => (a.key || questionKey(a)) === key);
  const prev = c.history.findLast(a => a.topic === topic && a.method === l.method);
  const page = prev && c.pages.find(x => x.file === prev.source?.file && revision(x) === prev.source.revision);
  const baseline = prev && eligible(c, prev, page, now, clock !== undefined) ? prev : null;
  const opened = clock ?? started;
  l.result = {
    started: opened,
    unseenAtStart: l.session.unseenAtStart === true,
    simulated: clock !== undefined,
    errors,
    answers: b.answers,
    correct: q.answers,
    steps: q.steps,
    independent,
    helpLevel,
    promptSeen,
    answerSeen,
    coached: !!l.session.coached,
    hintUsed: !!hintUsed || helpLevel === 1,
    hintStep: l.session.hintStep || (hintUsed || helpLevel === 1 ? 1 : 0),
    reviewed: !!reviewed,
    manual: !!l.session.manual,
    solution: !!solution,
    confidence,
    repeat,
    verified,
  };
  l.result.evidence = evidenceFor(
    { ...l.result, key, topic, method: l.method, prompt: q.prompt, at: now }, baseline, c.history,
  );
  l.result.delayed = independent && l.result.evidence.retest;
  if (l.result.hintStep) {
    // Don't copy example answers into history; that source may later be reserved.
    l.result.hintsUsed = guidance(c,l,q).slice(0,l.result.hintStep)
      .map(({title,text})=>title==="同类例题" ? {title} : {title,text});
  }
  l.result.attemptId = hash(source.revision, key, now, c.history.length);
  l.result.diagnosis = diagnose(l,prev,isolation(c.files || []));
  c.history.push({
    ...l.result,
    id: c.active,
    topic,
    source,
    key,
    firstAnswers,
    edits,
    editsTruncated,
    questionVersion: questionVersion(q),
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
