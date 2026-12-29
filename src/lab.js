import { exclusions } from './teacher.js';
import { practiceGaps } from "./outcomes.js";
import { assembleSimulation, simulationVersion } from "./simulation.js";
import { applyHoldout } from "./holdout.js";
import { matchesRepair, archiveExam, pendingRepairs, recordRepair, paperMarks, reopen, reviewItem } from "./exam-report.js";
import { grade } from "./learn.js";
import { anchorText, gap } from "./tutor.js";
import { source } from "./reader.js";
import { isolation } from "./papers.js";
import { roleOf, revision } from "./topics.js";
import { pendingReview } from "./scope.js";
import { studyCopy } from "./homework.js";
import { availableLesson, hash, matches } from "./questions.js";
import { pool, repairTargets } from "./lab-pool.js";
import { evaluate } from "./verify-task.js";
import { assess } from "./teachback.js";

function take(c, items) {
  c.seen = [...new Set([...(c.seen || []), ...items.map((x) => x.key)])];
  return items;
}
export function mockPapers(c) {
  return c.files
    .filter(
      (f) =>
        f.hold &&
        !f.failed &&
        !f.duplicate &&
        roleOf(f) === "试卷" &&
        f.results.length &&
        f.results.every((r) => !pendingReview(r)),
    )
    .map((f) => ({ id: f.id, name: f.name, review: !!(f.exposed || f.blindUnsafe || c.examPapers?.includes(f.id)) }));
}
function held(c, id) {
  if (!mockPapers(c).some((f) => f.id === id))
    throw Error("请先在资料中心预留一份已核对的试卷");
  const f = c.files.find((x) => x.id === id && !x.duplicate);
  const raw = studyCopy(f)
    .results.map((r) => r.text)
    .join("\n")
    .normalize("NFKC");
  if (
    /参考答案|标准答案|正确答案|答案解析|我的答案|(?:答案|解析|解答)\s*[:：]|https?:\/\//.test(
      raw,
    )
  )
    throw Error("检测到答案或外链，请使用纯题面试卷");
  const parts = raw
    .split(/(?=^\s*[一二三四五六七八九十]+[、.])/mu)
    .map((x) => x.trim())
    .filter((x) => /^[一二三四五六七八九十]+[、.]/u.test(x));
  const sections = parts.length ? parts : [raw.trim()];
  if (
    sections.length > 25 ||
    sections.some((s) => s.length < 6 || s.length > 16000)
  )
    throw Error("试卷题面不完整或过长，请核对分段");
  const marks = paperMarks(raw, sections);
  return sections.map((prompt, i) => ({
    max: marks[i],
    prompt,
    fields: ["本大题作答（请注明小题号）"],
    manual: true,
    key: hash(prompt),
  }));
}
function choose(c, count, blocked, weak, now) {
  const holes = weak ? [...pendingRepairs(c, blocked), ...practiceGaps(c, now, blocked)] : [];
  if (weak && !holes.length) throw Error("暂无待验证的漏洞，请先完成模考或练习");
  const rows = [],
    keys = new Set(),
    skills = new Set();
  const ordered = [
    ...new Set([
      ...(c.plan?.tasks || []).filter((t) => !t.rest).map((t) => t.page),
      ...c.pages.map((p) => p.id),
    ]),
  ];
  const omitted = exclusions(c);
  for (const id of ordered) {
    if (omitted.pages.has(id)) continue;
    const targets = holes.filter(h => h.page === id);
    if (weak && !targets.length) continue;
    const items = pool(c, c.pages[id], blocked);
    for (const q of items) {
      if (omitted.skills.has(q.skill)) continue;
      const target = weak && targets.find(h => matchesRepair(q, h) && (!h.fields ||
        (q.fields.length === h.fields.length && h.fields.every((f,i) => f === q.fields[i]))));
      if (weak && !target) continue;
      if (keys.has(q.key)) continue;
      keys.add(q.key);
      rows.push(weak ? { ...q, weakReason: target.reason || "模考失分" } : q);
      skills.add(q.skill);
    }
    if (skills.size >= count) break;
  }
  const first = new Map();
  for (const q of rows) if (!first.has(q.skill)) first.set(q.skill, q);
  const rest = rows.filter((q) => first.get(q.skill) !== q);
  return [...first.values(), ...rest].slice(0, count);
}
function score(q, answers) {
  const errors = [];
  if (!q.manual) {
    for (let i = 0; i < answers.length; i++) {
      const value = answers[i].trim(),
        expected = q.answers[i];
      const correct =
        value &&
        !(q.kind === "set" && /^\{\s*\}$/.test(value.normalize("NFKC"))) &&
        (q.structured
          ? !grade(q.fullTask ?? q, (q.fullTask ?? q).answers.with(q.fieldIndex ?? i, value)).length
          : q.rule
          ? evaluate(q.rule, value).match
          : /^-?\d{1,12}(?:\.\d{1,10})?$/.test(expected) &&
              q.kind !== "set" &&
              q.kind !== "grammar"
            ? evaluate(
                { kind: "arithmetic", answer: expected },
                value.normalize("NFKC"),
              ).match
            : !grade(
                q,
                q.answers.map((x, j) => (i === j ? value : x)),
              ).some((e) => e.name === q.fields[i]));
      if (!correct)
        errors.push({
          at: i,
          name: q.fields[i],
          help: q.steps?.[i] || "重新列出条件，核对计算。",
        });
    }
  }
  return {
    answers,
    errors,
    blank: answers.every((v) => !v.trim()),
    ok: q.manual ? null : errors.length === 0,
  };
}
function validDraft(items, answers) {
  if (
    !Array.isArray(answers) ||
    answers.length !== items.length ||
    items.some(
      (q, i) =>
        !Array.isArray(answers[i]) ||
        answers[i].length !== q.fields.length ||
        answers[i].some(
          (x) => typeof x !== "string" || x.length > (q.manual ? 4000 : 300),
        ),
    )
  )
    throw Error("答案字段不匹配或过长");
  return answers;
}
export function labView(c, now = Date.now()) {
  const l = c.lab;
  const result = l.phase === "report";
  const exam = l.phase === "exam";
  const lab = {
    mode: l.mode,
    target: l.target,
    challenge: l.challenge,
    phase: l.phase,
    page: l.page,
    until: l.until,
    now,
    draft: l.draft,
    ended: l.ended,
    expired: l.expired,
    attempts: l.attempts || 0,
  };
  if (l.phase === "read" || l.phase === "repair")
    Object.assign(lab, { text: l.text, lesson: l.lesson, tip: l.tip });
  if (l.phase === "check") lab.question = l.check.question;
  if (l.phase === "feedback")
    Object.assign(lab, {
      feedback: l.feedback,
      reply: l.reply,
      canSolve: pool(c, c.pages[l.page], isolation(c.files)).length > 0,
    });
  if (exam || l.phase === "solve")
    lab.items = l.items.map(({ prompt, fields, manual, max, section, number, type, level }) => ({
      ...(l.mode === "simulation" ? { max, section, number, type, level } : {}),
      prompt,
      fields,
      manual,
    }));
  if (result)
    Object.assign(lab, {
      items: l.items,
      results: l.results,
      points: l.points, gap: l.gap, archived: !!l.id,
      mode: l.mode,
      review: l.review,
      elapsed: l.ended - l.started,
    });
  if (result && l.mode === "paper" && l.id) lab.targets = repairTargets(c);
  return { id: c.id, name: c.name, version: c.version, lab };
}
function finish(c, now) {
  const l = c.lab;
  l.results = l.items.map((q, i) => score(q, l.draft[i]));
  l.phase = "report";
  l.ended = Math.min(now, l.until || now);
  l.expired = !!l.until && now >= l.until;
  if (l.mode === "paper") applyHoldout(c);
  if (l.until) archiveExam(c);
  else if (l.origin) recordRepair(c);
}
export async function runLab(c, b, now = Date.now()) {
  const l = c.lab;
  if (!l) {
    if (c.lessons[c.active]?.stage === "practice")
      throw Error("请先完成当前练习");
    if (b.op === "report") return reopen(c,b.index);
    const blocked = isolation(c.files);
    if (b.op === "repair") {
      const hole = pendingRepairs(c, blocked).find(x => x.page === b.page && (!b.id || x.id === b.id && x.index === b.index));
      if (!hole) throw Error("补习任务已变化，请刷新计划");
      return startRepair(c, hole, now);
    }
    if (b.op === "begin") {
      const p = Number.isInteger(b.id) && c.pages[b.id],
        text = source(c, p, blocked);
      if (!text || matches(p.text).length)
        throw Error("请选择已确认且不含保留题的正文");
      const check = gap(text);
      if (!check) throw Error("本段没有可核验的入门自检，请换一段");
      const lesson = availableLesson(c, p);
      const book = c.tutorials?.[revision(p)]?.book;
      const intro =
        book && !blocked(JSON.stringify(book))
          ? anchorText(text, book).beginner
          : null;
      c.lab = {
        phase: "read",
        mode: "lesson",
        page: p.id,
        text,
        check,
        lesson:
          lesson?.intro ||
          (intro && "AI 补充（请核对原文）：" + intro) ||
          "先找对象、成立条件和处理步骤，再想一想哪些条件变化会让结论失效。",
        attempts: 0,
      };
      return;
    }
    if (b.op === "exam") {
      const simulation = Object.hasOwn(b, "simulation");
      const flags = ["simulation", "weak", "paper"].filter(k => Object.hasOwn(b,k));
      if (flags.length > 1 || flags.some(k => k === "weak" ? typeof b[k] !== "boolean" :
          typeof b[k] !== "string" || !b[k].trim())) throw Error("卷种或卷源无效，请只选择一种");
      if (
        !Number.isInteger(b.minutes) ||
        b.minutes < 1 ||
        b.minutes > 180 ||
        (!simulation && (!Number.isInteger(b.count) || b.count < 1 || b.count > 10))
      )
        throw Error("限时 1–180 分钟，题量 1–10");
      const items = simulation ? assembleSimulation(c, b.simulation) : b.paper ? held(c, b.paper) : choose(c, b.count, blocked, b.weak === true, now);
      if (!items.length)
        throw Error(b.weak ? "这些漏洞暂无匹配的未见题，请补充同类题源。" : "没有未见且可验算的题，请补充资料或预留真题");
      const seen =
        !!mockPapers(c).find((f) => f.id === b.paper)?.review ||
        items.some((q) => c.seen?.includes(q.key));
      if (b.paper && !c.examPapers?.includes(b.paper)) (c.examPapers ??= []).push(b.paper);
      c.lab = {
        paper: b.paper,
        phase: "exam",
        ...(simulation ? { simulation: b.simulation, simulationVersion } : {}),
        mode: simulation ? "simulation" : b.paper ? "paper" : b.weak === true ? "weak" : "mock",
        review: seen,
        items: take(c, items),
        draft: items.map((q) => q.fields.map(() => "")),
        started: now,
        until: now + b.minutes * 60000,
      };
      return;
    }
    throw Error("课堂或考试未开始");
  }
  if (l.phase === "exam" && now >= l.until) {
    finish(c, now);
    return;
  }
  if (b.op === "leave" && l.phase !== "exam") {
    delete c.lab;
    return;
  }
  if (["read", "repair"].includes(l.phase) && b.op === "hide") {
    l.phase = "check";
    return;
  }
  if (l.phase === "check" && b.op === "check") {
    if (typeof b.value !== "string" || !b.value.trim() || b.value.length > 120)
      throw Error("请先尝试填写关键词");
    l.attempts++;
    if (l.check.answer === b.value.trim()) l.phase = "retell";
    else {
      l.phase = "repair";
      l.tip = "回到这句话，找出被遮住的词：" + l.check.evidence;
      const other = gap(l.text, [l.check]);
      if (other) l.check = other;
    }
    return;
  }
  if (l.phase === "retell" && b.op === "retell") {
    if (
      typeof b.value !== "string" ||
      b.value.trim().length < 8 ||
      b.value.length > 800
    )
      throw Error("请用 8–800 字复述原理与条件");
    const blocked = isolation(c.files);
    if (blocked(b.value) || matches(b.value).length)
      throw Error("请勿在复述中带入保留题");
    l.feedback =
      b.ai === true
        ? await assess(l.text, b.value, blocked, l.challenge)
        : {
            quote: l.check.evidence,
            probe:
              "改变一个条件后结论还成立吗？回看原句，自查有没有遗漏条件与关键步骤。",
          };
    l.reply = b.value;
    l.phase = "feedback";
    return;
  }
  if (l.phase === "feedback" && b.op === "again") {
    l.phase = "retell";
    l.challenge = l.feedback.probe;
    return;
  }
  if (l.phase === "report" && ["paper", "simulation"].includes(l.mode) && ["grade","undoGrade","mark"].includes(b.op))
    return reviewItem(c,b);
  if (
    (l.phase === "feedback" || (l.phase === "report" && l.mode !== "paper")) &&
    b.op === "solve"
  ) {
    const index = l.phase === "report" ? b.index : 0;
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      (l.phase === "report" && !l.items[index])
    )
      throw Error("题目不存在");
    const prev = l.items?.[index],
      page = prev?.page ?? l.page;
    const oldError = l.results?.[index]?.errors[0];
    const ref = l.origin || (l.id && { id: l.id, index });
    const hole = ref && pendingRepairs(c).find(x => x.id === ref.id && x.index === ref.index);
    if (hole) return startRepair(c, hole, now);
    return startSolve(c, page, prev, oldError, now);
  }
  if (
    ["solve", "exam"].includes(l.phase) &&
    ["save", "submit"].includes(b.op)
  ) {
    l.draft = validDraft(l.items, b.answers);
    if (b.op === "submit") finish(c, now);
    return;
  }
  throw Error("步骤已变化，请刷新");
}

function startRepair(c, hole, now) {
  startSolve(c, hole.page, hole, hole.full || hole.whole ? null : { name: hole.field }, now, hole);
}
function startSolve(c, page, prev, oldError, now, origin) {
    const candidates = pool(c, c.pages[page], isolation(c.files)).filter(
      (q) => (!prev || q.skill === prev.skill) && (!origin || matchesRepair(q, origin)),
    );
    let q =
      candidates.find((x) => oldError && x.fields.includes(oldError.name)) ||
      candidates[0];
    if (!q)
      throw Error(
        "此处暂无可验算的新题。复述不代表掌握，请补充题目或切换资料。",
      );
    let target = origin?.whole ? "复核未定位具体错步，请独立完成整道新题。" : origin?.full ? "错步已通过，请独立完成整道新题。" : undefined;
    if (oldError) {
      const at = q.fields.indexOf(oldError.name);
      if (at >= 0 && q.fields.length > 1) {
        target =
          "上次失分：" +
          oldError.name +
          "。本轮只填这个步骤；通过后再做完整新题。";
        q = {
          ...q,
          ...(q.structured ? {fullTask:q, fieldIndex:at} : {}),
          fields: [q.fields[at]],
          answers: [q.answers[at]],
          steps: [q.steps[at]],
          partial: true,
        };
      } else target = "上次失分：" + oldError.name + "。换一组条件重新推导。";
    }
    c.lab = {
      phase: "solve",
      origin,
      target,
      mode: "lesson",
      page,
      items: take(c, [q]),
      started: now,
      draft: [q.fields.map(() => "")],
    };
    return;
  }
