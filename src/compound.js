import { hash } from "./questions.js";
import { evaluate } from "./verify-task.js";
import { gap } from "./tutor.js";

// Reduce closed integer expressions in postorder. Each label references
// earlier steps, not their values, so the student must derive them.
function solve(expr) {
  if (expr.length > 80 || !/^[-+*/()\d]+$/.test(expr)) return;
  const tokens = expr.match(/\d+|./g),
    steps = [];
  let i = 0;
  function parse(min) {
    let a;
    const token = tokens[i++];
    if (token === "(") {
      a = parse(0);
      if (tokens[i++] !== ")") return;
    } else if (/^(?:0|[1-9]\d{0,4})$/.test(token))
      a = { n: BigInt(token), d: 1n, tree: token, label: token };
    while (a && steps.length < 6) {
      const op = tokens[i],
        prec = ["+", "-"].includes(op) ? 1 : ["*", "/"].includes(op) ? 2 : 0;
      if (prec <= min) break;
      i++;
      const b = parse(prec);
      if (!b || steps.length >= 6) return;
      let n =
        op === "*"
          ? a.n * b.n
          : op === "/"
            ? a.n * b.d
            : a.n * b.d + (op === "+" ? 1n : -1n) * a.d * b.n;
      let d = op === "/" ? a.d * b.n : a.d * b.d;
      if (!d) return;
      if (d < 0n) {
        d = -d;
        n = -n;
      }
      let x = n < 0n ? -n : n,
        y = d;
      while (y) [x, y] = [y, x % y];
      n /= x;
      d /= x;
      if (String(n).replace("-", "").length > 12 || String(d).length > 12)
        return;
      const children = [a.tree, b.tree];
      const tree =
        op === "+" || op === "*"
          ? {
              op,
              args: children
                .flatMap((t) => (t.op === op ? t.args : [t]))
                .sort((x, y) =>
                  JSON.stringify(x).localeCompare(JSON.stringify(y)),
                ),
            }
          : { op, args: children };
      steps.push({
        signature: JSON.stringify(tree),
        label: a.label + " " + op + " " + b.label,
        answer: String(n) + (d === 1n ? "" : "/" + d),
      });
      a = { n, d, tree, label: "第" + steps.length + "步结果" };
    }
    return a;
  }
  if (parse(0) && i === tokens.length && steps.length >= 2) return steps;
}
export function compound(text, old = []) {
  if (old.length >= 10) return;
  const seen = new Set(old.map((q) => q.key));
  for (const evidence of text.split(/[。；\n]/).map((x) => x.trim())) {
    const m = evidence.match(
      /^(?:计算|求值)\s*[:：]?\s*([-+×*÷/−()\d \t]+?)(?:=\s*(.+))?$/,
    );
    if (!m || /\d\s+\d/.test(m[1])) continue;
    const expr = m[1]
      .replace(/\s/g, "")
      .replaceAll("×", "*")
      .replaceAll("÷", "/")
      .replaceAll("−", "-");
    const base = solve(expr);
    if (
      !base ||
      (m[2] &&
        !/^[?？]$/.test(m[2]) &&
        !evaluate({ kind: "arithmetic", answer: base.at(-1).answer }, m[2])
          .match)
    )
      continue;
    for (let j = 1; j <= 10; j++) {
      const changed = expr.replace(/\d+/, (x) => String(Number(x) + j)),
        steps = solve(changed);
      if (!steps || steps.at(-1).answer === base.at(-1).answer) continue;
      const question =
        "改变首个数后，逐步计算 " +
        changed +
        " 。按栏填整数、小数或分数。也可按实际计算顺序逐行填“步骤号:值”，独立步骤可互换，引用前须先算出。";
      const key = hash(question);
      if (!seen.has(key))
        return {
          kind: "compound",
          numeric: true,
          expression: changed,
          question,
          key,
          evidence,
          fields: steps.map((x) => x.label),
          answers: steps.map((x) => x.answer),
        };
    }
  }
  const used = old
    .flatMap((q) => q.answers ?? [q.answer])
    .map((answer) => ({ answer }));
  const answers = [],
    lines = [];
  for (let i = 0; i < 12 && answers.length < 3; i++) {
    const q = gap(text, used);
    if (!q) break;
    used.push(q);
    if (
      /^(?:用|在|的).|[中时的]$/u.test(q.answer) &&
      /^\p{Script=Han}{2}$/u.test(q.answer)
    )
      continue;
    if (answers.some((x) => x.includes(q.answer) || q.answer.includes(x)))
      continue;
    answers.push(q.answer);
    if (!lines.includes(q.evidence)) lines.push(q.evidence);
  }
  if (answers.length < 2) return;
  const evidence = lines.join("；");
  let masked = evidence;
  for (const [i, x] of answers.entries())
    masked = masked.replaceAll(x, "【" + (i + 1) + "】");
  if (
    answers.some((x) => masked.includes(x)) ||
    masked.replace(/【\d】|\s/g, "").length < 5
  )
    return;
  const question = "原文回忆，按编号逐字补全（同号同词）：" + masked;
  const key = hash(question);
  if (!seen.has(key))
    return {
      kind: "compound",
      question,
      key,
      evidence,
      fields: answers.map((x, i) => "空" + (i + 1) + " · " + x.length + "字"),
      answers,
    };
}
export function gradeParts(q, values, formula) {
  if (
    !Array.isArray(values) ||
    values.length !== q.answers.length ||
    values.some((x) => typeof x !== "string" || !x.trim() || x.length > 120)
  )
    throw Error("请按顺序填完各项，每项最多120字");
  if (formula !== undefined && formula !== "") {
    if (
      !q.expression ||
      typeof formula !== "string" ||
      formula.length > 100 ||
      /\d\s+\d/.test(formula)
    )
      throw Error("请检查改写算式");
    const steps = solve(
      formula.replace(/\s/g, "").replaceAll("×", "*").replaceAll("÷", "/"),
    );
    if (
      !steps ||
      steps.at(-1).signature !== solve(q.expression).at(-1).signature
    )
      throw Error(
        "只支持加法或乘法的交换、结合，保留所有操作数。未提交，请检查改写。",
      );
    q = {
      ...q,
      fields: steps.map((x) => x.label),
      answers: steps.map((x) => x.answer),
    };
  }
  const result = gradeCore(q, values);
  const earned = result.parts.filter((x) => x.match).length;
  return { ...result, formula, earned, total: result.parts.length };
}
function gradeCore(q, values) {
  if (q.extract) return gradeExtract(q, values);
  if (q.numeric)
    return gradeRoute(
      q,
      values.some((x) => /[:：]/.test(x))
        ? values
        : values.map((x, i) => i + 1 + ":" + x),
    );
  const parts = q.answers.map((answer, i) => ({
    ...evaluate({ kind: "gap", answer }, values[i]),
    answer,
    label: q.fields[i],
  }));
  return {
    value: values.join("；"),
    match: parts.every((x) => x.match),
    parts,
    reason: "仅核对原文字面，不判定推理能力",
  };
}

// A route is a permutation of step identifiers, not a permutation of values.
// A downstream correct value never repairs a missing or incorrect dependency.
function gradeRoute(q, values) {
  const seen = new Set(),
    valid = new Set();
  const parts = values.map((value) => {
    const m = value.trim().match(/^([1-6])\s*[:：]\s*(.+)$/);
    const id = Number(m?.[1]),
      label = q.fields[id - 1];
    if (!label || seen.has(id))
      throw Error("每行填写 步骤号:值，每个步骤恰好出现一次");
    seen.add(id);
    const answer = q.answers[id - 1];
    const check = evaluate({ kind: "arithmetic", answer }, m[2]);
    const missing = [...label.matchAll(/第(\d+)步结果/g)]
      .map((x) => Number(x[1]))
      .filter((x) => !valid.has(x));
    if (!missing.length && check.match) valid.add(id);
    return {
      ...check,
      label: "步骤" + id + " · " + label,
      answer,
      match: valid.has(id),
      reason: missing.length
        ? "请先正确完成步骤 " + missing.join("、")
        : check.reason,
    };
  });
  return {
    parts,
    value: values.join("；"),
    match: valid.size === values.length,
    reason: "逐步核对依赖和精确值，独立步骤允许换序",
  };
}

// The alternatives are bounded by actual source spans, not model judgment.
export function extractTask(text, old = []) {
  if (old.length >= 10) return;
  const used = old
    .flatMap((q) => q.targets || [])
    .map((answer) => ({ answer }));
  const targets = [],
    answers = [];
  for (let i = 0; i < 15 && answers.length < 3; i++) {
    const fresh = text
      .split(/[。；！？\n]/)
      .filter((line) => !targets.some((t) => line.includes(t)))
      .join("\n");
    const g = gap(fresh, used) ?? gap(text, used);
    if (!g) break;
    used.push(g);
    if (
      /^(?:不是|而是|就是|不能|这个|这些|那些|一种|具体|步骤|用词|通过|一般|包括|方法|需要|主要|可以|一个|上述)$/.test(
        g.answer,
      ) ||
      g.evidence.length < g.answer.length + 8 ||
      targets.some((x) => x.includes(g.answer) || g.answer.includes(x))
    )
      continue;
    const at = Math.min(
      Math.max(0, g.evidence.indexOf(g.answer) - 4),
      g.evidence.length - g.answer.length - 8,
    );
    const sample = g.evidence.slice(at, at + g.answer.length + 8).trim();
    if (sample.length < g.answer.length + 6 || answers.includes(sample))
      continue;
    targets.push(g.answer);
    answers.push(sample);
  }
  if (targets.length < 2) return;
  const question =
    "开卷找依据：每栏摘录包含指定词的任一连续原文，除指定词外至少再写6个字符，限同一句，不可重复使用相同摘录。只核对出处，不评定解释。";
  return {
    kind: "compound",
    key: hash(question, targets),
    question,
    extract: true,
    targets,
    answers,
    fields: targets.map((x) => "含「" + x + "」的原句片段"),
    evidence: text,
  };
}
function gradeExtract(q, values) {
  const lines = q.evidence.split(/[。；！？\r\n]/);
  const seen = new Set();
  const parts = values.map((v, i) => {
    const value = v.trim(),
      target = q.targets[i];
    const reason = seen.has(value)
      ? "重复摘录"
      : !value.includes(target)
        ? "缺少指定词"
        : value.length < target.length + 6
          ? "上下文过短"
          : !lines.some((s) => s.includes(value))
            ? "未找到连续原句"
            : "原文定位成功";
    const match = reason === "原文定位成功";
    if (match) seen.add(value);
    return { value, label: q.fields[i], match, answer: q.answers[i], reason };
  });
  return {
    parts,
    value: values.join("；"),
    match: parts.every((x) => x.match),
    reason: "按指定词与上下文定位，展示的是一种可行摘录",
  };
}
