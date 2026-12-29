import { mockHistory } from './exam-report.js';
import { cardFor } from './coaching.js';
import { methods } from './methods.js';
import { isolation } from './papers.js';
import { eligible, evidencePages, reviewHistory } from './outcomes.js';
import { availableLesson, matches } from './questions.js';
import { emphasized, revision, roleOf, topicInfo } from './topics.js';

function evidence(c, pages, blocked) {
  const byRevision = new Map(), seen = new Set(), now = Date.now();
  for (const { attempt: a, valid, evidence, independent } of reviewHistory(c, pages, now, { blocked })) {
    if (!evidence || !Number.isSafeInteger(a.at) || !a.attemptId || seen.has(a.attemptId)) continue;
    // A recurring, verifiable error still matters on another source page.
    // A repeated success, however, cannot establish a new pass or retest.
    const key = a.source.revision;
    if (!valid && !(a.errors?.length && eligible(c, a, pages.get(key), now))) continue;
    seen.add(a.attemptId);
    if (!byRevision.has(key)) byRevision.set(key, []);
    byRevision.get(key).push({ at: a.at, errors: a.errors, confidence: a.confidence,
      independent, retest: independent && evidence.retest, state: evidence.state });
  }
  return byRevision;
}

function summarize({ card, attempts }) {
  attempts.sort((a, b) => a.at - b.at);
  const last = attempts.at(-1);
  const state = last?.retest ? (last.errors.length ? '易忘 · 复测未通过' : '已复测') :
    last?.errors.length ? '需补习 · 未复测' : last && !last.independent ? `${last.state} · 待独立换题 · 未复测` : '未复测';
  const errors = attempts.filter(a => a.errors.length);
  const steps = new Map();
  for (const a of errors) for (const e of a.errors)
    steps.set(e.name, (steps.get(e.name) || 0) + 1);
  const high = errors.filter(a => a.confidence >= 3).length;
  const focus = last?.errors[0]?.name;
  const check = focus && ({
    '电流 / A': '电压除以电阻得到电流，再乘回电阻核对原电压。',
    '电压 / V': '电流乘以电阻得到电压，再除以电阻核对原电流。',
    '总电阻 / Ω': '串联电阻相加，总电阻应比任一单独的正电阻大。',
    '总电流 / A': '用电源电压除以总电阻，不要只除以其中一只电阻。',
    'R₂ 分压 / V': '用总电流乘以第二只电阻，再检查两段分压之和。',
  }[focus] || card.contrast || '先单独重写这一步，再对照例题核对条件和单位。');
  return { ...card, attempts: attempts.length, wrong: errors.length, high,
    focus, check, retry: !!last && !last.independent, lastError: errors.at(-1)?.at, state,
    mistakes: [...steps].sort((a,b) => b[1]-a[1]).slice(0, 3).map(([step, n]) => `${step} × ${n}`) };
}

function material(p, method, lesson, role) {
  const local = cardFor(method, lesson?.example);
  const points = method ? lesson.points : [];
  // Quote complete, short declarative lines only; do not turn exercises into facts.
  const lines = ['教材', '课件', '其他'].includes(role) ? p.text.split(/\r?\n/)
    .map(s => s.trim()).filter(s => s.length <= 160 && !/[?？]|答案|例题|解析|练习|待核|错误|判断题|求解|选项|<\/?[a-z][^>]*>|https?:\/\//i.test(s)) : [];
  const first = local?.steps?.[0] || methods[method]?.[3];
  return {
    emphasis: emphasized(p.text),
    definition: lines.find(s => /是指|指的是|称为|定义[为：:]|指一种/.test(s)) || local?.terms,
    formula: lines.find(s => /[=＝]|公式[：:]/.test(s)) || points.find(s => /[=＝]|等于|除以|乘以/.test(s)),
    contrast: lines.find(s => /区别|对比|不同于|易混/.test(s)) || local?.check,
    use: local?.use || points.at(-1), first,
    steps: local?.steps || points.filter(s => s !== first && s !== points.at(-1)),
    template: !!method,
  };
}

function collect(c, blocked) {
  const pages = evidencePages(c, blocked);
  const history = evidence(c, pages, blocked);
  const files = new Map(c.files.map(f => [f.id, f]));
  const cards = new Map();
  for (const p of pages.values()) {
    const file = files.get(p.file);
    if (!Number.isInteger(p.id)) continue;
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
    if (!cards.has(id)) cards.set(id, { card, attempts: [] });
    const entry = cards.get(id);
    if (attempts.length) entry.card = card;
    entry.attempts.push(...attempts);
  }
  return [...cards.values()].map(summarize).filter(x => !blocked(JSON.stringify(x)))
    .sort((a,b) => Number(a.state === '已复测') - Number(b.state === '已复测') ||
      Number(!!b.focus)-Number(!!a.focus) || Number(b.retry)-Number(a.retry) ||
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
