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
      a = { n: BigInt(token), d: 1n, label: token };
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
      steps.push({
        label: a.label + " " + op + " " + b.label,
        answer: String(n) + (d === 1n ? "" : "/" + d),
      });
      a = { n, d, label: "第" + steps.length + "步结果" };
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
        " 。填写整数、有限小数或分数，最后一步为最终结果。";
      const key = hash(question);
      if (!seen.has(key))
        return {
          kind: "compound",
          numeric: true,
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
export function gradeParts(q, values) {
  if (
    !Array.isArray(values) ||
    values.length !== q.answers.length ||
    values.some((x) => typeof x !== "string" || !x.trim() || x.length > 120)
  )
    throw Error("请按顺序填完各项，每项最多120字");
  const parts = q.answers.map((answer, i) => ({
    ...evaluate({ kind: q.numeric ? "arithmetic" : "gap", answer }, values[i]),
    answer,
    label: q.fields[i],
  }));
  return {
    value: values.join("；"),
    match: parts.every((x) => x.match),
    parts,
    reason: q.numeric
      ? "逐步精确验算，不以终值代替过程"
      : "仅核对原文字面，不判定推理能力",
  };
}
