import { ask } from "./model.js";
import { matches } from "./questions.js";

// A line number is a reference into the original, not a model-written quote.
export function passages(text) {
  return text
    .split(/[。；！？\n]/u)
    .map((s) => s.trim())
    .filter(
      (s) =>
        s.length >= 6 &&
        !/^\d+[.、]\s*\p{L}{1,7}$/u.test(s) &&
        !/^\d+(?:\.\d+)+/.test(s) &&
        !/(?:\p{L}\s+){4}/u.test(s) &&
        !/^·?\d+·?$/.test(s),
    )
    .slice(0, 36);
}
export async function inferMethod(text, blocked) {
  const lines = passages(text);
  if (!lines.length) throw Error("缺少可核对的正文");
  const names = [
    "family",
    "cue",
    "given",
    "goal",
    "principle",
    "first",
    "next",
    "verify",
    "exception",
    "probe",
  ];
  const schema = {
    type: "object",
    properties: Object.fromEntries(names.map((n) => [n, { type: "string" }])),
    required: names,
    additionalProperties: false,
  };
  const stages = ["given", "principle", "first", "next", "verify"];
  for (const name of stages) {
    schema.properties[name + "Ref"] = { type: "string" };
  }
  schema.required = Object.keys(schema.properties);
  const result = await ask(
    "从编号材料归纳一种可迁移的解题方法。不要解原题。区分材料明确任务和可推测的练习。没有现成题目时从概念、实验原理或操作序列设计一项可检查的学习任务。family写具体题型，cue只填最有力的原文编号数字，从0开始。given写已知事实，goal写要交付的结果，principle用初学者听得懂的话解释为什么，first和next各写一个有先后关系的具体操作，verify写独立验算方法，exception写不能直接套用的边界，probe换一个条件追问。保留符号，资料缺失就说明，不能虚构原卷、成绩或参数。每项限80字。各Ref填对应步骤的原文编号，不可沿用无关编号，找不到填空字符串。优先逐字摘录关键动作。",
    JSON.stringify(lines.map((原文, 编号) => ({ 编号, 原文 }))),
    schema,
    900,
    true,
  );
  if (result?.verify === "")
    result.verify = "材料未提供可复核的验算方法，请先取得解析。";
  if (result?.exception === "")
    result.exception = "模型未给出适用边界，条件改变时请先核对前提。";
  if (
    names.some(
      (n) =>
        typeof result?.[n] !== "string" ||
        !result[n].trim() ||
        result[n].length > 320 ||
        matches(result[n]).length,
    ) ||
    blocked(JSON.stringify(result))
  )
    throw Error("方法卡不完整或命中隔离内容");
  const cue = result.cue.trim();
  if (!/^\d+$/.test(cue) || !lines[Number(cue)])
    throw Error("未定位方法依据，请重新归纳");
  const card = Object.fromEntries(names.map((n) => [n, result[n].trim()]));
  card.cue = lines[Number(cue)];
  if (card.first === card.next || card.verify === card.next)
    throw Error("步骤重复，需重新归纳");
  return traceMethod(guardRelations(card, text), text, result);
}
// A paraphrase may swap the two ends of a directed relationship.
// Withhold the unsupported step rather than guessing entity aliases.
export function guardRelations(card, text = "") {
  const result = { ...card };
  // A question alone establishes the requested output, not how to derive it.
  if (
    /简答题|选择题|填空题|证明题|计算题|问答题/.test(text) &&
    !/解析[:：]|解题步骤|解答[:：]/.test(text)
  ) {
    return {
      ...card,
      given: card.cue,
      principle: "只有题干，缺少推导依据。请对照教材或教师解析。",
      first: "在原句中圈出任务动词和已有条件。",
      next: "按要求列出每项交付物：" + card.goal,
      verify: "逐条回看原句，检查是否漏项；不据此判断解法正确。",
      exception: "题干不足以验证具体算法。",
      probe: "还缺哪些定义或例题才能独立完成？",
    };
  }
  for (const field of [
    "principle",
    "first",
    "next",
    "given",
    "verify",
    "exception",
  ]) {
    const claim = result[field];
    if (
      /调用|依赖于|属于|大于|小于|包含|决定了|导致|推导出/.test(claim) &&
      !card.cue.includes(claim.replace(/[。！]$/, ""))
    ) {
      result[field] =
        "关系方向待核对：请在上面原句标出主体、关系和对象，再用箭头复述。";
    }
  }
  if (
    [result.first, result.next, result.principle, result.given].some((s) =>
      s.startsWith("关系方向待核对"),
    )
  ) {
    if (!/调用|依赖于|属于|大于|小于|包含|决定了|导致|推导出/.test(card.cue)) {
      result.verify = "材料没有明确给出该方向，请先找出直接依据。";
      result.exception = "不能从概念共现推断方向或因果。";
      return result;
    }
    result.family = "关系方向辨析";
    result.goal = "从原句还原有向关系，标明起点、动作和终点。";
    result.verify =
      "把图中的箭头读成一句话，逐字对照原句，检查主客体有没有互换。";
    result.probe = "如果把箭头反过来，原句中的哪个动作会变得不成立？";
  }
  if (!text.includes(result.exception))
    result.exception = "无逐字边界依据，请先检查题设前提是否改变。";
  return result;
}
export function traceMethod(card, text, refs = {}) {
  const lines = passages(text);
  const trace = {};
  for (const name of ["given", "principle", "first", "next", "verify"]) {
    const claim = card[name].replace(/[。！]$/u, "");
    const grams = [
      ...new Set(
        Array.from(claim.matchAll(/(?=([\p{L}\d]{2}))/gu), (m) => m[1]),
      ),
    ];
    const ref = String(refs[name + "Ref"] ?? "").split(/[,，、\s]+/);
    const hits = lines
      .map((quote, i) => {
        const exact = claim.length >= 5 && quote === claim;
        const common = grams.filter((g) => quote.includes(g)).length;
        return {
          quote,
          i,
          exact,
          common,
          rank: exact ? 10000 : common + (ref.includes(String(i)) ? 0.5 : 0),
        };
      })
      .sort((a, b) => b.rank - a.rank);
    const best = hits[0];
    if (
      !best ||
      (!best.exact &&
        (best.common < 2 ||
          best.common < grams.length * 0.25 ||
          /材料未提供可复核|关系方向待核对|只有题干|在原句中圈出|逐条回看|按要求列出/.test(
            claim,
          )))
    ) {
      trace[name] = { status: "无充分依据，待复核" };
      continue;
    }
    trace[name] = {
      status: best.exact ? "原句摘录" : "相关线索，未证实",
      quote: best.quote,
      offset: text.indexOf(best.quote),
      line: best.i + 1,
    };
  }
  return { ...card, trace };
}
