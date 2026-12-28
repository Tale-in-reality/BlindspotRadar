import { grade } from "./learn.js";
import { anchorText, gap } from "./tutor.js";
import { source } from "./reader.js";
import { isolation } from "./papers.js";
import { roleOf, revision } from "./topics.js";
import { pendingReview } from "./scope.js";
import { studyCopy } from "./homework.js";
import { availableLesson, hash, matches, questionKey } from "./questions.js";
import { unseenKeys } from "./training.js";
import { verifiedTask, evaluate } from "./verify-task.js";
import { assess } from "./teachback.js";

function pool(c, p, blocked) {
  const text = source(c, p, blocked);
  if (!text || matches(p.text).length) return [];
  const lesson = availableLesson(c, p),
    out = [];
  if (lesson?.method && lesson.method !== "recall") {
    const fresh = unseenKeys(c, lesson);
    for (const q of lesson.questions) {
      const key = questionKey(q);
      if (fresh.has(key) && !q.unverified && !blocked(JSON.stringify(q)))
        out.push({ ...q, key, page: p.id, skill: lesson.method });
    }
  }
  const old = [...(c.tutorials?.[revision(p)]?.exercises || [])];
  const direct = verifiedTask(text)?.kind === "production";
  for (let n = 0; n < 10; n++) {
    const rule =
      verifiedTask(text, old) ||
      (direct &&
        verifiedTask(
          "消除直接左递归\nA→A" + String.fromCharCode(97 + n) + "|Abc|d",
          old,
        ));
    if (!rule) break;
    old.push(rule);
    if (
      !(c.seen || []).includes(rule.key) &&
      !matches(rule.question).length &&
      !blocked(JSON.stringify(rule))
    )
      out.push({
        key: rule.key,
        page: p.id,
        skill: rule.kind,
        rule,
        prompt: rule.question,
        fields: [
          rule.kind === "production"
            ? "辅助符号的全部右部"
            : "整数、分数或有限小数",
        ],
        answers: [rule.answer],
        steps: [rule.explanation],
      });
  }
  return out;
}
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
    .map((f) => ({ id: f.id, name: f.name }));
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
  return sections.map((prompt) => ({
    prompt,
    fields: ["本大题作答（请注明小题号）"],
    manual: true,
    key: hash(prompt),
  }));
}
function choose(c, count, blocked) {
  const rows = [],
    keys = new Set(),
    skills = new Set();
  const ordered = [
    ...new Set([
      ...(c.plan?.tasks || []).filter((t) => !t.rest).map((t) => t.page),
      ...c.pages.map((p) => p.id),
    ]),
  ];
  for (const id of ordered) {
    const items = pool(c, c.pages[id], blocked);
    for (const q of items) {
      if (keys.has(q.key)) continue;
      keys.add(q.key);
      rows.push(q);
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
        (q.rule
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
    lab.items = l.items.map(({ prompt, fields, manual }) => ({
      prompt,
      fields,
      manual,
    }));
  if (result)
    Object.assign(lab, {
      items: l.items,
      results: l.results,
      mode: l.mode,
      review: l.review,
      elapsed: l.ended - l.started,
    });
  return { id: c.id, name: c.name, version: c.version, lab };
}
function finish(c, now) {
  const l = c.lab;
  l.results = l.items.map((q, i) => score(q, l.draft[i]));
  l.phase = "report";
  l.ended = Math.min(now, l.until || now);
  l.expired = !!l.until && now >= l.until;
  if (l.mode === "mock" || l.mode === "paper") {
    const auto = l.results.filter((x) => x.ok !== null);
    c.mockLog = [
      {
        at: l.ended,
        total: l.items.length,
        auto: auto.length,
        passed: auto.filter((x) => x.ok).length,
        blank: l.results.filter((x) => x.blank).length,
        expired: l.expired,
        losses: [
          ...new Set(l.results.flatMap((r) => r.errors.map((e) => e.name))),
        ].slice(0, 10),
      },
      ...(c.mockLog || []).slice(0, 9),
    ];
  }
}
export async function runLab(c, b, now = Date.now()) {
  const l = c.lab;
  if (!l) {
    if (c.lessons[c.active]?.stage === "practice")
      throw Error("请先完成当前练习");
    const blocked = isolation(c.files);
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
      if (
        !Number.isInteger(b.minutes) ||
        b.minutes < 1 ||
        b.minutes > 180 ||
        !Number.isInteger(b.count) ||
        b.count < 1 ||
        b.count > 10
      )
        throw Error("限时 1–180 分钟，题量 1–10");
      const items = b.paper ? held(c, b.paper) : choose(c, b.count, blocked);
      if (!items.length)
        throw Error("没有未见且可验算的题，请补充资料或预留真题");
      const seen =
        !!c.files.find((f) => f.id === b.paper)?.exposed ||
        items.some((q) => c.seen?.includes(q.key));
      c.lab = {
        phase: "exam",
        mode: b.paper ? "paper" : "mock",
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
  if (l.phase === "report" && l.mode === "paper" && b.op === "mark") {
    if (
      !Number.isInteger(b.index) ||
      !l.results[b.index] ||
      typeof b.value !== "string" ||
      !b.value.trim() ||
      b.value.length > 300
    )
      throw Error("请注明要复核的条件、步骤或遗漏，最多300字");
    l.results[b.index].note = b.value.trim();
    const log = c.mockLog[0];
    log.notes = l.results.filter((r) => r.note).length;
    return;
  }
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
    const candidates = pool(c, c.pages[page], isolation(c.files)).filter(
      (q) => !prev || q.skill === prev.skill,
    );
    let q =
      candidates.find((x) => oldError && x.fields.includes(oldError.name)) ||
      candidates[0];
    if (!q)
      throw Error(
        "此处暂无可验算的新题。复述不代表掌握，请补充题目或切换资料。",
      );
    let target;
    if (oldError) {
      const at = q.fields.indexOf(oldError.name);
      if (at >= 0 && q.fields.length > 1) {
        target =
          "上次失分：" +
          oldError.name +
          "。本轮只填这个步骤；通过后再做完整新题。";
        q = {
          ...q,
          fields: [q.fields[at]],
          answers: [q.answers[at]],
          steps: [q.steps[at]],
          partial: true,
        };
      } else target = "上次失分：" + oldError.name + "。换一组条件重新推导。";
    }
    c.lab = {
      phase: "solve",
      target,
      mode: "lesson",
      page,
      items: take(c, [q]),
      started: now,
      draft: [q.fields.map(() => "")],
    };
    return;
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
