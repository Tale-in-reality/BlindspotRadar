import { hash } from "./questions.js";

// Only accept closed expressions with two integer operands, never execute input.
function fraction(s) {
  const m = s
    .trim()
    .match(/^([+-]?\d{1,12})(?:(?:\.(\d{1,10}))|(?:\s*\/\s*(\d{1,12})))?$/);
  if (!m) return;
  const den = m[3] ? BigInt(m[3]) : 10n ** BigInt(m[2]?.length || 0);
  if (!den) return;
  return [BigInt(m[1] + (m[2] || "")), den];
}
function normalized(s) {
  return s.replace(/\s+/gu, "").replaceAll("->", "→").replace(/['’]/gu, "′");
}
export function evaluate(q, answer) {
  const value = answer.trim();
  let match = value === q.answer,
    reason = "逐字核对";
  if (q.kind === "arithmetic") {
    const a = fraction(value),
      b = fraction(q.answer);
    match = Boolean(a && b && a[0] * b[1] === a[1] * b[0]);
    reason = a
      ? "分数交叉相乘，精确比较"
      : "需填写整数、有限小数或分数，分母不能为零";
  } else if (q.kind === "production") {
    const parse = (s) => normalized(s).split("|").sort().join("|");
    match = parse(value) === parse(q.answer);
    reason = "按指定辅助符号逐个核对候选式，忽略分支顺序与空格";
  }
  return { value, match, reason };
}
export function verifiedTask(text, old = []) {
  if (old.length >= 10) return;
  const seen = new Set(old.map((x) => x.key));
  for (const raw of text.split(/[\n。；]/)) {
    const evidence = raw.trim();
    const m = evidence.match(
      /^(?:计算|求值)?[:：]?\s*(\d{1,5})\s*([+×*÷/−-])\s*(\d{1,5})\s*(?:=\s*([+-]?\d+(?:[./]\d+)?|[?？]))?$/,
    );
    if (
      !m ||
      (!Number(m[3]) && "÷/".includes(m[2])) ||
      !/计算|求值|=/.test(evidence)
    )
      continue;
    const x = Number(m[1]),
      op = m[2],
      y = Number(m[3]);
    const solve = (a) =>
      String(
        op === "+"
          ? a + y
          : "-−".includes(op)
            ? a - y
            : "×*".includes(op)
              ? a * y
              : a + "/" + y,
      );
    if (
      m[4] &&
      !/[?？]/.test(m[4]) &&
      !evaluate({ kind: "arithmetic", answer: solve(x) }, m[4]).match
    )
      continue;
    for (let i = 1; i <= 10; i++) {
      const question = "只改变第一个数，计算：" + (x + i) + " " + op + " " + y,
        key = hash(question);
      if (!seen.has(key))
        return {
          key,
          kind: "arithmetic",
          question,
          answer: solve(x + i),
          evidence,
          explanation:
            "保持运算符和第二个数不变。除法可写为分数；用逆运算复查。",
        };
    }
  }
  if (!/消除.*左递归/.test(text) || /[′'’]/.test(text)) return;
  for (const raw of text.split("\n")) {
    const m = normalized(raw).match(/^([A-Z])→([a-zA-Z+*/()|-]+)$/);
    if (!m) continue;
    const [, a, rhs] = m,
      parts = rhs.split("|"),
      tail = a + "′";
    const suffix = parts.filter((s) => s.startsWith(a)).map((s) => s.slice(1)),
      base = parts.filter((s) => !s.startsWith(a));
    if (
      !base.length ||
      !suffix.length ||
      parts.some((s) => !s) ||
      suffix.some((s) => !s || s.startsWith(a)) ||
      new Set(parts).size !== parts.length
    )
      continue;
    const question =
      "对 " +
      raw.trim() +
      " 仅消除直接左递归。用 " +
      tail +
      " 为辅助符号，写出 " +
      tail +
      " 的全部右部（用 | 分隔，空串写 ε，不提取公因子）。";
    const key = hash(question);
    if (
      question.length <= 200 &&
      suffix.join("").length + suffix.length * 5 < 110 &&
      !seen.has(key)
    )
      return {
        key,
        kind: "production",
        question,
        answer: [...suffix.map((s) => s + tail), "ε"].join(" | "),
        evidence: raw.trim(),
        explanation:
          "先把非递归分支改成 " +
          a +
          " → " +
          base.map((s) => s + tail).join(" | ") +
          "。递归分支移去开头的 " +
          a +
          "，末尾接 " +
          tail +
          "，另加空串以便停止。",
      };
  }
}
