import { grade } from "./learn.js";
import { isolation } from "./papers.js";
import { availableLesson, hash, questionKey, teachingLesson } from "./questions.js";
import { pendingReview } from "./scope.js";
import { exclusions } from "./teacher.js";
import { revision, roleOf, topicInfo } from "./topics.js";

const day = 86400000;
const metric = () => ({ passed: 0, total: 0, rate: null });
function count(m, passed) {
  m.total++;
  if (passed) m.passed++;
  m.rate = m.passed / m.total;
}

export const questionVersion = q => hash(q.prompt, q.fields, q.kind, q.answers, q.steps);

// Whitelist decisions made by the local generators. A different prompt hash,
// number, point value, variable name or arithmetic result is not a transfer.
function condition(method, prompt) {
  if (method === "first" || method === "ll") {
    if (/S → A [a-z]，/.test(prompt)) return "可空符号在串首";
    if (/S → [a-z] A，/.test(prompt)) return "可空符号在串尾";
  }
  if (method === "nfa") {
    const branches = prompt.match(/—a→/g)?.length;
    if (branches === 1 || branches === 2) return `读 a 有 ${branches} 个落点`;
  }
  if (method === "cacheMapping") {
    const match = prompt.match(/共 (\d+) 行。.*固定的 (\d+) 个候选行/);
    if (match) return match[2] === "1" ? "唯一候选行" : match[1] === match[2] ? "任意行" : "组内多行";
  }
  if (method === "cacheRole") {
    const addresses = prompt.match(/字节地址 (\d+) .*访问地址 (\d+)/);
    if (addresses) return addresses[1] === addresses[2] ? "重访同址" : "访问相邻地址";
  }
}

function isIndependent(a) {
  return a?.independent === true && [3, 4].includes(a.confidence) &&
    a.helpLevel === 0 && !a.manual && !a.hintUsed && !a.reviewed && !a.solution &&
    !a.promptSeen && !a.answerSeen && !a.repeat && a.unseenAtStart === true;
}

function passed(a) {
  return isIndependent(a) && a.errors?.length === 0;
}

export function evidenceFor(a, prev, earlier = []) {
  const base = passed(prev) && prev.topic === a.topic && prev.method === a.method &&
    prev.simulated === a.simulated && a.started >= prev.at && prev.key !== a.key &&
    a.unseenAtStart && !a.repeat && a.verified && a.method !== "recall";
  const from = base && condition(a.method, prev.prompt);
  const to = base && condition(a.method, a.prompt);
  const familiar = to && earlier.some(x => x.method === a.method && x.prompt && condition(x.method, x.prompt) === to);
  const change = from && to && !familiar && from !== to ? `${from} → ${to}` : null;
  const retest = !!base && a.started >= prev.at + day;
  const result = (state, action) => ({ state, action, change, retest,
    baseline: base ? prev.attemptId : null });
  if (!a.verified) return result("证据不足", "先核对评分依据和资料版本。");
  if (a.method === "recall") return result("原文回忆", "仅检查原文记忆，应用能力仍需完整新题验证。");
  if (a.errors.length) {
    if (retest && a.independent) return result("隔日失误，疑似遗忘", "重新补习首个错步，再从完整新题开始验证。");
    if (a.confidence >= 3) return result("高自信答错，疑似误解", "先做错因小测，核对适用条件，再独立换题。");
    return result("需补习", "先定位第一个错步，再补习并换题。");
  }
  if (a.repeat) return result(a.reviewed ? "订正" : "重练", "原题不计独立通过，请换一道完整新题。");
  if (a.helpLevel || a.hintUsed || a.reviewed || a.solution || a.manual)
    return result("受助答对", "收起提示和解析，独立完成另一道新题。");
  if (!a.unseenAtStart || a.promptSeen || a.answerSeen)
    return result("已曝光或证据不足", "请用未接触过的题目重新验证。");
  if (a.confidence === 1) return result("猜对", "先说明选用方法的理由，再换题排除猜测。");
  if (a.confidence === 2) return result("低把握答对", "上次虽答对但不确定，先独立换一题验证，不必重学整节。");
  if (!passed(a)) return result("证据不足", "请在提交新题前记录把握，以便区分猜测与独立完成。");
  if (retest) return result("复测通过", "本次间隔验证通过，继续下一考点。");
  return result(change ? "迁移通过" : "新题独立通过", "待复测：至少 24 小时后再打开一道新题。");
}

function currentRecord(record) {
  return record && !record.stale && !record.invalidated && !record.needsReview &&
    !record.pendingReview && record.valid !== false;
}

// Scope for the two exam-facing views. Do not remove excluded pages from the
// course map, or feed this filter back into teacher signature verification.
export function evidencePages(c, blocked) {
  const pages = new Map();
  if (!c.groups?.length) return pages;
  const omitted = exclusions(c).pages;
  const files = new Map(c.files.filter(f => currentRecord(f) && !f.hold && !f.holdoutSource &&
    !f.failed && !f.duplicate && !f.overlap && roleOf(f) !== "答案").map(f => [f.id, f]));
  for (const p of c.pages) {
    const f = files.get(p.file);
    if (!f || !p.on || p.unverified || !currentRecord(p) || omitted.has(p.id) ||
        !p.text?.trim() || blocked(p.text)) continue;
    const row = f.results?.[p.partIndex];
    if (row && (!currentRecord(row) || pendingReview(row))) continue;
    pages.set(revision(p), p);
  }
  return pages;
}

// Recheck recall and corrections against their own local rubric, without
// admitting them to the unseen-question denominator.
function checkedQuestion(c, a, p, now, simulated, practiceFilter) {
  if (!p?.on || p.unverified || a.verified !== true || a.simulated !== simulated || !currentRecord(a) ||
      a.source?.revision !== revision(p) || a.source.file !== p.file || c.reserved?.includes(a.key) ||
      a.graderVersion !== 1 || !a.attemptId || !Number.isFinite(a.started) || a.started < 0 ||
      !Number.isFinite(a.at) || a.started > a.at || a.at > now ||
      a.topic !== topicInfo(c, p).id || !Array.isArray(a.errors) || !Array.isArray(a.answers)) return;
  const lesson = practiceFilter ? teachingLesson(c, p, practiceFilter) : availableLesson(c, p);
  if (!lesson || lesson.method !== a.method) return;
  const q = lesson.questions.find(q => questionKey(q) === a.key);
  if (!q || q.prompt !== a.prompt || questionVersion(q) !== a.questionVersion) return;
  try {
    const errors = grade(q, a.answers);
    if (errors.length === a.errors.length && errors.every((e,i) => e.name === a.errors[i]?.name)) return q;
  } catch {
    // Incomplete archived submissions are not assessable.
  }
}

export function eligible(c, a, p, now, simulated = false) {
  if (a.unseenAtStart !== true || a.repeat || a.method === "recall") return;
  return checkedQuestion(c, a, p, now, simulated);
}

// Replay in submission order, before filtering the topic list: an excluded
// attempt still marks its question seen and interrupts the previous baseline.
export function* reviewHistory(c, pages, now, { blocked = isolation(c.files), includeSimulated = false } = {}) {
  const previous = new Map(), seen = new Set(), submissions = new Set();
  // Simulations replay in the learning flow only. Keep them out of the
  // formal view, including its pending deadlines and transfer history.
  const earlier = [];
  for (const a of c.history || []) {
    if (!includeSimulated && a.simulated === true) continue;
    const key = a.key || (a.prompt && questionKey(a));
    const repeated = seen.has(key);
    seen.add(key);
    const group = `${a.topic}:${a.method}`;
    const prev = previous.get(group);
    previous.delete(group);
    const p = pages.get(a.source?.revision);
    const duplicate = a.attemptId && submissions.has(a.attemptId);
    if (a.attemptId) submissions.add(a.attemptId);
    if ((!includeSimulated && duplicate) || !p || c.reserved?.includes(key) || blocked(JSON.stringify(a))) {
      earlier.push(a);
      yield { group, attempt: a };
      continue;
    }
    // Offline lessons can advance their own clock beyond the scheduling cursor.
    const simulated = includeSimulated && a.simulated === true;
    const question = !repeated && eligible(c, a, p, simulated ? a.at : now, simulated);
    const valid = !!question;
    const independent = valid && isIndependent(a);
    const practice = a.verified === true && Array.isArray(a.errors) &&
      (a.repeat || a.method === "recall" || a.unseenAtStart === false);
    const evidence = valid ? evidenceFor(a, prev, earlier) : practice ? evidenceFor(a) : {
      state: "证据不足", action: "历史记录证据不足，请换一道新题独立验证。",
    };
    earlier.push(a);
    const pass = independent && !a.errors.length;
    if (pass) previous.set(group, a);
    yield { group, attempt: a, valid, independent, pass, evidence, question };
  }
}

// Match the actual task, not just the chapter: solving for current and
// solving for voltage can share the same skill and source page.
export function practiceGaps(c, now, blocked) {
  if (!c.groups?.length || !c.history?.length) return [];
  const files = new Set(c.files.filter(f => !f.hold && !f.overlap && !f.duplicate &&
    !f.failed && !f.holdoutSource && roleOf(f) !== "答案").map(f => f.id));
  const pages = new Map(c.pages.filter(p => files.has(p.file) && p.on && !p.unverified &&
    !blocked(p.text)).map(p => [revision(p), p]));
  const pending = new Map();
  for (const { group, attempt: a, valid, pass, evidence, question } of reviewHistory(c, pages, now, { blocked })) {
    if (!valid || a.promptSeen || a.answerSeen) continue;
    const key = JSON.stringify([group, question.fields]);
    if (pass) {
      pending.delete(key);
      continue;
    }
    const error = a.errors[0];
    const reason = error ? (a.independent && evidence.retest ? "隔日失误" : "练习错题")
      : a.confidence === 1 ? "猜对" : a.confidence === 2 ? "低把握答对" : null;
    if (!reason || (!error && (a.helpLevel !== 0 || a.manual || a.hintUsed || a.reviewed || a.solution))) continue;
    pending.set(key, { page: pages.get(a.source.revision).id, skill: a.method,
      fields: question.fields, field: error?.name ?? question.fields[0], reason });
  }
  return [...pending.values()];
}

export function learningOutcomes(c, now = Date.now()) {
  const first = metric(), transfer = metric(), delayed = metric();
  const blocked = isolation(c.files);
  const pages = evidencePages(c, blocked), latest = new Map();
  const practice = { recall: 0, helped: 0, guessed: 0, unsure: 0, wrong: 0 };
  for (const p of pages.values()) {
    const l = c.lessons?.[p.id];
    if (!currentRecord(l) || !l.method || blocked(l.concept || "")) continue;
    const topic = topicInfo(c, p);
    if (l.method !== topic.method && l.method !== "recall") continue;
    const group = `${topic.id}:${l.method}`;
    if (l.openedAt || !latest.has(group)) latest.set(group, {
      title: l.concept, state: l.openedAt ? "已读，理解待验" : "未接触",
      action: l.method === "recall" ? "先合上讲义复述原文，再找一道有解法可核对的应用题。" :
        "先读例题，合上讲义写出第一步，再独立做一道未见题。",
    });
  }
  const pending = new Map(), practiced = new Map();
  const seen = new Set([...(c.seen || []), ...(c.history || []).map(a => a.key || (a.prompt && questionKey(a)))]);
  let due = 0, waiting = 0;
  for (const { group, attempt: a, valid, pass, evidence, question } of reviewHistory(c, pages, now, { blocked })) {
    pending.delete(group);
    if (!evidence || !currentRecord(a)) continue;
    const p = pages.get(a.source.revision);
    const practiceOnly = !valid && (a.method === "recall" || a.repeat || a.unseenAtStart === false);
    if (practiceOnly && !checkedQuestion(c, a, p, now, false, blocked)) continue;
    const title = topicInfo({}, p).name;
    const entry = { title, ...evidence };
    if (valid && a.errors.length) entry.step = question.fields.find(f => f === a.errors[0].name);
    if (!blocked(JSON.stringify(entry))) {
      latest.set(group, entry);
      if (a.method !== "recall" && (valid || practiceOnly)) practiced.set(group, p);
    }
    if (practiceOnly && a.method === "recall") practice.recall++;
    if (!valid) continue;
    if (a.errors.length) practice.wrong++;
    else if (evidence.state === "受助答对") practice.helped++;
    else if (evidence.state === "猜对") practice.guessed++;
    else if (evidence.state === "低把握答对") practice.unsure++;
    count(first, pass);
    if (evidence.change) count(transfer, pass);
    if (evidence.retest) count(delayed, pass);
    if (pass && !evidence.retest) pending.set(group, a.at + day);
  }
  for (const [group, deadline] of pending) {
    if (now >= deadline) {
      due++;
      const entry = latest.get(group);
      if (entry) {
        entry.due = true;
        entry.action = "复测已到期，合上讲义，换一道同类新题独立做。";
      }
    } else waiting++;
  }
  for (const [group, p] of practiced) {
    const entry = latest.get(group);
    if (entry.state === "复测通过") continue;
    const lesson = availableLesson(c, p);
    if (!lesson?.questions.some(q => !seen.has(questionKey(q)) && !c.exposures?.[questionKey(q)] && !blocked(JSON.stringify(q)))) {
      entry.action = "本节暂无未见题。先对照例题核对第一步，再补充同类新题；重做原题不算复测。";
    }
  }
  const excluded = (c.history?.length || 0) - first.total;
  const results = (c.examResults || []).filter(r => !blocked(JSON.stringify(r)));
  return { first, transfer, delayed, excluded, due, waiting, results, practice, evidence: [...latest.values()] };
}

function points(value) {
  if (!["number", "string"].includes(typeof value) || !/^\d{1,6}(?:\.\d{1,2})?$/.test(String(value)))
    throw Error("请输入有效分数，最多保留两位小数");
  return Number(value);
}
function note(value = "") {
  if (typeof value !== "string" || value.length > 1000) throw Error("失分和遗漏考点各限 1000 字");
  return value.trim();
}
export function recordExamResult(c, b) {
  const losses = note(b.losses), missed = note(b.missed);
  const hasScore = b.score !== undefined && b.score !== "";
  const score = hasScore ? points(b.score) : null;
  const total = hasScore ? points(b.total) : null;
  if (hasScore && (!total || score > total)) throw Error("满分应大于零，成绩不能超过满分");
  if (!hasScore && !losses && !missed) throw Error("请填写成绩、失分情况或遗漏考点");
  if (isolation(c.files)(`${losses}\n${missed}`)) throw Error("请勿在考试记录中填写预留卷内容");
  (c.examResults ??= []).push({ at: Date.now(), score, total, losses, missed });
}
