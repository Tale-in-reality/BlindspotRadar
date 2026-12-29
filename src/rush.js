import { revision } from "./topics.js";
import { pathway } from "./pathway.js";
import { foundation } from "./coaching.js";
import { hash } from "./questions.js";

// An entry probe diagnoses a missing prerequisite; it never consumes an
// independent question or contributes to mastery or exam scores.
const binary = {
  index: -1,
  question: "按字节编址，区分 256 个字节位置至少需要多少位地址？",
  choices: ["8 位", "256 位", "16 位"],
  answer: 0,
  why: "1 位有 2 种状态，2 位有 4 种。每多一位，位置数翻倍。2⁸ = 256，所以只需要 8 位。",
};
function lessonCheck(c, blocked) {
  const l = c.lessons[c.active],
    p = c.pages[c.active];
  if (
    !p?.on ||
    p.unverified ||
    !c.groups?.length ||
    l?.stage !== "lesson" ||
    l.session ||
    l.remedy ||
    l.guided ||
    !c.exam?.level
  )
    return;
  const path = pathway(l, p, blocked);
  if (!path?.checks?.length) return;
  const checks = [...path.checks];
  if (l.method === "cache" && !blocked(JSON.stringify(binary)))
    checks.unshift(binary);
  const version = hash(revision(p), l.method, checks);
  const state =
    l.entryCheck?.version === version ? l.entryCheck : { version, misses: 0 };
  const last = checks.find((x) => x.index === state.last);
  const check = checks[state.misses % checks.length];
  const card = foundation(l.method, blocked, l.example);
  const lesson =
    state.misses > 1
      ? path.counterexample || path.deep
      : path.contrast || card?.terms;
  const view = {
    passed: !!state.passed,
    misses: state.misses,
    before: path.prerequisite || path.need,
    ...(last ? { explanation: last.why } : {}),
    ...(state.passed
      ? {}
      : {
          index: check.index,
          question: check.question,
          choices: check.choices,
          support: state.misses
            ? lesson
            : c.exam.level === "zero"
              ? card?.terms
              : undefined,
        }),
  };
  if (!blocked(JSON.stringify(view))) return { view, check, state };
}
export function warmup(c, blocked) {
  return lessonCheck(c, blocked)?.view;
}
export function checkWarmup(c, b, blocked) {
  const step = lessonCheck(c, blocked);
  if (
    !step ||
    step.state.passed ||
    step.check.index !== b.index ||
    !Number.isInteger(b.choice) ||
    b.choice < 0 ||
    b.choice >= step.check.choices.length
  )
    throw Error("当前自检已变化，请重新打开这一节");
  const passed = step.check.answer === b.choice;
  c.lessons[c.active].entryCheck = {
    ...step.state,
    last: b.index,
    passed,
    misses: step.state.misses + Number(!passed),
  };
}
