import { lookup, resolve } from "./retrieval.js";
import { extractTask, compound, gradeParts } from "./compound.js";
import { inferMethod, traceMethod } from "./induction.js";
import { verifiedTask, evaluate } from "./verify-task.js";
import { revision } from "./topics.js";
import { isolation } from "./papers.js";
import { hash, matches } from "./questions.js";
import {
  anchorText,
  compareMethods,
  explain,
  textbook,
  variation,
} from "./tutor.js";

import { source, writeSection } from "./reader.js";
// Keep generated supplements separate from local grading keys and mastery.
export function tutorView(c, blocked) {
  if (!c.tutorials) return [];
  const result = [];
  let index;
  for (const p of c.pages) {
    const unit = c.tutorials[revision(p)];
    if (!unit || !source(c, p, blocked) || blocked(JSON.stringify(unit)))
      continue;
    const exercises = unit.exercises.map((q) =>
      q.submission
        ? q
        : {
            key: q.key,
            kind: q.kind,
            question: q.question,
            warning: q.warning,
            ...(q.expression ? { expression: q.expression } : {}),
            ...(q.fields ? { fields: q.fields } : {}),
          },
    );
    const book = unit.book?.derived ? anchorText(p.text, unit.book) : unit.book;
    const methodCard =
      unit.methodCard && !unit.methodCard.trace
        ? traceMethod(unit.methodCard, p.text.slice(0, 1600))
        : unit.methodCard;
    result.push({
      id: p.id,
      ...unit,
      refs: unit.refs
        ? resolve(
            c,
            unit.refs,
            blocked,
            (index ??= new Map(c.pages.map((p) => [revision(p), p]))),
          )
        : undefined,
      methodCard,
      guide: recommend(unit.exercises),
      book,
      exercises,
    });
  }
  return result;
}
export function comparisonView(c, blocked) {
  const info = c.methodComparison;
  if (!info || blocked(JSON.stringify(info))) return;
  const ids = info.sources.map((key) =>
    c.pages.findIndex((p) => revision(p) === key && source(c, p, blocked)),
  );
  if (ids.includes(-1)) return;
  return { ids, ...info.report };
}
function checkOutput(output, blocked) {
  if (
    blocked(JSON.stringify(output)) ||
    Object.values(output).some(
      (x) => typeof x === "string" && matches(x).length,
    )
  )
    throw Error("生成内容与保留题或本地题库重复，请重新生成");
}
export async function teach(c, b) {
  const p = c.pages[b.id],
    blocked = isolation(c.files);
  if (
    b.action === "writeSection" &&
    c.groups.length &&
    c.lessons[c.active]?.stage !== "practice"
  )
    return writeSection(c, b.key, blocked, b.deep === true);
  const text = source(c, p, blocked);
  if (
    !Number.isInteger(b.id) ||
    !text ||
    c.lessons[c.active]?.stage === "practice"
  )
    throw Error("请先确认范围、核对文字并完成进行中的练习");
  if (b.action === "compareMethods") {
    if (
      !Array.isArray(b.ids) ||
      b.ids.length < 2 ||
      b.ids.length > 3 ||
      new Set(b.ids).size !== b.ids.length ||
      b.ids.some((x) => !Number.isInteger(x))
    )
      throw Error("请选择不同的 2–3 段");
    const pages = b.ids.map((x) => c.pages[x]);
    const texts = pages.map((x) => source(c, x, blocked));
    if (texts.some((x) => !x)) throw Error("有未校对或不可用的片段");
    const report = await compareMethods(texts);
    checkOutput(report, blocked);
    c.methodComparison = { report, sources: pages.map(revision) };
    return;
  }
  const id = revision(p);
  const all = (c.tutorials ??= {});
  if (!all[id] && Object.keys(all).length >= 100)
    throw Error("本课已达 100 节上限");
  const unit = structuredClone(all[id] || { replies: [], exercises: [] });
  const last = unit.exercises.at(-1);
  let output;
  if (b.action === "retrieve") {
    unit.refs = lookup(c, p, blocked, unit.methodCard);
  } else if (b.action === "followTask") {
    if (!last?.submission || unit.exercises.length >= 10)
      throw Error("请先提交当前题或切换学习段落");
    const wrong = last.submission.parts?.findIndex((x) => !x.match) ?? -1;
    const target =
      wrong >= 0 && !last.numeric
        ? (last.targets || last.answers)?.[wrong]
        : null;
    const focus = () => {
      if (!target) return;
      const line = text
        .split(/[。！？；\n]/u)
        .find(
          (x) =>
            x.includes(target) &&
            x.length >= target.length + 6 &&
            x.length <= 280,
        );
      if (!line) return;
      const question =
        "错项复测 · 按原文补全同一词：" + line.replaceAll(target, "【空缺】");
      return {
        kind: "gap",
        key: hash(question),
        question,
        answer: target,
        evidence: line,
        explanation: "对照上次出错的原句复述，再尝试独立新题。",
      };
    };
    const tasks =
      last.submission.match || last.numeric
        ? [compound, extractTask]
        : [focus, extractTask, compound];
    for (const make of tasks) {
      const candidate = make(text, unit.exercises);
      if (candidate && !unit.exercises.some((x) => x.key === candidate.key)) {
        output = candidate;
        unit.exercises.push(output);
        break;
      }
    }
    if (!output) throw Error("本段无新练习，已保留作答与讲解，请切换资料。");
  } else if (b.action === "inferMethod") {
    delete unit.refs;
    output = unit.methodCard = await inferMethod(text, blocked);
  } else if (b.action === "textbook") {
    output = unit.book = await textbook(text);
  } else if (b.action === "explain") {
    if (blocked(JSON.stringify(unit)))
      throw Error("旧讲解含隔离内容，请重新选段");
    const guide = recommend(unit.exercises);
    output = await explain(
      text,
      b.mode === "adaptive" ? guide.mode : b.mode,
      b.doubt,
      {
        focus: b.mode === "adaptive" ? guide.reason : undefined,
        prior: unit.replies.at(-1)?.check,
        method:
          unit.methodCard?.trace?.principle?.status === "原句摘录"
            ? unit.methodCard.principle
            : undefined,
      },
    );
    unit.replies = unit.replies.slice(-2).concat(output);
  } else if (b.action === "compound" || b.action === "extractTask") {
    if (last && !last.submission) throw Error("请先提交当前变式");
    output = (b.action === "extractTask" ? extractTask : compound)(
      text,
      unit.exercises,
    );
    if (!output) throw Error("没有新的多步算式或足够的原文词组");
    unit.exercises.push(output);
  } else if (b.action === "verifiedTask") {
    if (last && !last.submission) throw Error("请先提交当前变式");
    output = verifiedTask(text, unit.exercises);
    if (!output) throw Error("没有新的可演算题");
    unit.exercises.push(output);
  } else if (b.action === "variation") {
    if (last && !last.submission) throw Error("请先提交当前变式");
    output = await variation(text, unit.exercises);
    unit.exercises.push(output);
  } else if (b.action === "checkVariation") {
    if (
      !last ||
      last.key !== b.key ||
      last.submission ||
      (last.kind !== "compound" &&
        (typeof b.answer !== "string" ||
          !b.answer.trim() ||
          b.answer.length > 120))
    )
      throw Error("题目已变化或已提交，请核对当前作答");
    last.submission =
      last.kind === "compound"
        ? gradeParts(last, b.answers, b.formula)
        : evaluate(last, b.answer);
  } else throw Error("未知教学操作");
  if (output) checkOutput(output, blocked);
  all[id] = unit;
}
export function recommend(exercises) {
  const done = exercises.filter((q) => q.submission);
  const last = done.at(-1);
  if (!last)
    return { mode: "simple", reason: "还没有作答，先用类比解释基础概念。" };
  if (last.submission.match)
    return {
      mode: "contrast",
      reason:
        "本次自测吻合，换条件给一个反例，再提出迁移问题，不预设已经掌握。",
    };
  const parts = last.submission.parts;
  const index = parts?.findIndex((x) => !x.match) ?? -1;
  const focus =
    index >= 0
      ? "第" + (index + 1) + "项（" + parts[index].label + "）未吻合。"
      : "自测未吻合。";
  if (done.at(-2)?.submission.match === false || index <= 0)
    return {
      mode: "prerequisite",
      reason: focus + "先补前置概念，用更小的例子重讲。",
    };
  return {
    mode: "deep",
    reason: focus + "从前一项过渡到这里，解释依据和检查方法。",
  };
}
