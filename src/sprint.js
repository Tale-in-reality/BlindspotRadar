import { mockHistory } from './exam-report.js';
import { coaching } from './coaching.js';
import { methods } from './methods.js';
import { isolation } from './papers.js';
import { grade } from './learn.js';
import { eligible, evidenceFor } from './outcomes.js';
import { availableLesson, matches } from './questions.js';
import { pendingReview } from './scope.js';
import { revision, roleOf, topicInfo } from './topics.js';

function current(record) {
  return record && !record.stale && !record.invalidated && !record.needsReview &&
    !record.pendingReview && record.valid !== false;
}

function evidence(c, blocked) {
  const byRevision = new Map(), seen = new Set();
  for (const a of c.history || []) {
    if (!current(a) || !a.source?.revision || !a.key || a.verified !== true ||
        !Array.isArray(a.errors) || !Number.isSafeInteger(a.at) || a.at < 0 ||
        !a.attemptId || seen.has(a.attemptId) || a.simulated !== false ||
        c.reserved?.includes(a.key) || blocked(JSON.stringify(a))) continue;
    seen.add(a.attemptId);
    const key = a.source.revision;
    if (!byRevision.has(key)) byRevision.set(key, []);
    byRevision.get(key).push(a);
  }
  return byRevision;
}

function matchesVersion(c, a, p) {
  const q = eligible(c, a, p, Date.now());
  if (!q) return false;
  const errors = grade(q, a.answers);
  return errors.every((e, i) => e.name === a.errors[i]?.name);
}

function independent(a) {
  return a?.independent && [3, 4].includes(a.confidence) && !a.manual && !a.helpLevel &&
    !a.hintUsed && !a.reviewed && !a.solution && !a.answerSeen && !a.promptSeen && !a.repeat;
}

function summarize({ card, attempts }) {
  attempts.sort((a, b) => a.at - b.at);
  const last = attempts.at(-1), before = attempts.at(-2);
  const retest = last?.delayed && independent(last) && evidenceFor(last, before).retest;
  const state = retest ? (last.errors.length ? '易忘 · 复测未通过' : '已复测') :
    last?.errors.length ? '需补习 · 未复测' : last && !independent(last) ? '待独立换题 · 未复测' : '未复测';
  const errors = attempts.filter(a => a.errors.length);
  const steps = new Map();
  for (const a of errors) for (const e of a.errors)
    steps.set(e.name, (steps.get(e.name) || 0) + 1);
  const high = errors.filter(a => a.confidence >= 3).length;
  return { ...card, attempts: attempts.length, wrong: errors.length, high,
    lastError: errors.at(-1)?.at, state,
    mistakes: [...steps].sort((a,b) => b[1]-a[1]).slice(0, 3).map(([step, n]) => `${step} × ${n}`) };
}

function material(p, method, lesson, role) {
  const local = coaching[method];
  const points = method ? lesson.points : [];
  // Quote complete, short declarative lines only; do not turn exercises into facts.
  const lines = ['教材', '课件', '其他'].includes(role) ? p.text.split(/\r?\n/)
    .map(s => s.trim()).filter(s => s.length <= 160 && !/[?？]|答案|例题|解析|练习|待核|错误|判断题|求解|选项|<\/?[a-z][^>]*>|https?:\/\//i.test(s)) : [];
  const first = methods[method]?.[3];
  return {
    emphasis: /重点|必考|必须掌握|核心/.test(p.text),
    definition: lines.find(s => /是指|指的是|称为|定义[为：:]|指一种/.test(s)) || local?.terms,
    formula: lines.find(s => /[=＝]|公式[：:]/.test(s)) || points.find(s => /[=＝]|等于|除以|乘以/.test(s)),
    contrast: lines.find(s => /区别|对比|不同于|易混/.test(s)) || local?.check,
    use: local?.use || points.at(-1), first,
    steps: local?.steps || points.filter(s => s !== first && s !== points.at(-1)),
    template: !!method,
  };
}

function collect(c, blocked) {
  const history = evidence(c, blocked);
  const files = new Map(c.files.filter(f => current(f) && !f.failed && !f.duplicate &&
    !f.hold && !f.overlap && roleOf(f) !== '答案').map(f => [f.id, f]));
  const cards = new Map();
  for (const p of c.pages) {
    const file = files.get(p.file);
    if (!file || !p.on || !current(p) || p.unverified || !p.text?.trim() ||
        !Number.isInteger(p.id) || blocked(p.text)) continue;
    const row = file.results?.[p.partIndex];
    if (row && (!current(row) || pendingReview(row))) continue;
    if (c.reserved?.length && matches(p.text).some(q => c.reserved.includes(q.key))) continue;
    // Never export filenames, free-form labels, model drafts or question/answer text.
    const { name, method, id } = topicInfo({}, p);
    const attempts = history.get(revision(p)) || [];
    const lesson = (method || attempts.length) ? availableLesson(c, p) : null;
    const role = roleOf(file);
    if (method ? !lesson : !['教材', '课件', '其他'].includes(role)) continue;
    const card = {
      title: name,
      source: `${role} #${p.id + 1}` + (Number.isInteger(p.page) ? ` · 第 ${p.page} 页` : ''),
      ...material(p, method, lesson, role),
    };
    if (blocked(JSON.stringify(card))) continue;
    const valid = attempts.filter(a => matchesVersion(c, a, p));
    if (!cards.has(id)) cards.set(id, { card, attempts: [] });
    const entry = cards.get(id);
    if (valid.length) entry.card = card;
    entry.attempts.push(...valid);
  }
  return [...cards.values()].map(summarize).filter(x => !blocked(JSON.stringify(x)))
    .sort((a,b) => Number(a.state === '已复测') - Number(b.state === '已复测') ||
      b.high-a.high || b.wrong-a.wrong || (b.lastError || 0)-(a.lastError || 0) ||
      Number(b.emphasis)-Number(a.emphasis) || Number(b.template)-Number(a.template));
}

export function sprint(c, blocked = isolation(c.files)) {
  if (c.lab || c.lessons?.[c.active]?.stage === 'practice') return;
  const cards = c.groups?.length ? collect(c, blocked) : [];
  let limits;
  if (c.exam) {
    const { exam, daily, start, end, budget } = c.exam;
    limits = { exam, daily, start, end, budget,
      spent: (c.completed || []).filter(x => Number.isFinite(x.at) && x.minutes > 0)
        .map(({ at, minutes }) => ({ at, minutes })) };
  }
  const record = c.groups?.length && c.mockLog?.length ? mockHistory(c)[0] : null;
  let latest;
  if (record) {
    const { at, mode, review, points, losses } = record;
    const summary = { at, mode, review: !!review, points, losses };
    if (!blocked(JSON.stringify(summary))) latest = summary;
  }
  return { cards, personal: !!latest || cards.some(x => x.attempts), limits, latest };
}
