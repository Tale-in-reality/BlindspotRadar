// Only flag observable differences. This is not a general fact checker.
const compact = (s) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}%]+/gu, "");
const grams = (s, n) => {
  const out = new Set();
  for (let i = 0; i <= s.length - n; i++) out.add(s.slice(i, i + n));
  return out;
};
function overlap(a, b) {
  let n = 0;
  for (const k of a) if (b.has(k)) n++;
  return n;
}

export function likelyCopy(a, b) {
  const x = compact(a),
    y = compact(b);
  if (!x || !y) return false;
  if (x === y || x.includes(y) || y.includes(x)) return true;
  const left = grams(x, 6),
    right = grams(y, 6);
  const common = overlap(left, right);
  return common >= 16 && common >= 0.75 * Math.min(left.size, right.size);
}

// Only compare clauses about similar things. Retain signs, decimal points,
// dates and units before punctuation normalization.
const numbers =
  /[+-]?\d+(?:\.\d+)*(?:%|℃|°c|小时|分钟|秒|天|年|月|日|元|分|次|个|伏|安|[kmg]?(?:hz|v|a|w|s|b))?/gi;
const negative =
  /不允许|不能|不可以|禁止|不得|不支持|无需|不需要|不具备|不具有|不会|不是|不可|不应|不再|没有|无效|不包括|不适用|不等于|不属于|\b(?:never|not|cannot|without|no)\b/gi;
function clauses(text) {
  return text
    .split(/[\n。！？；;!?]+|\. +/u)
    .map((s) => s.trim())
    .filter((s) => s.length >= 6)
    .map((quote) => {
      const s = quote.normalize("NFKC").toLowerCase();
      const values = s.match(numbers) || [];
      const negated = !!s.match(negative);
      const skeleton = compact(s.replace(numbers, "").replace(negative, ""));
      return { quote, values, negated, keys: grams(skeleton, 2) };
    });
}
export function disagreement(inputs) {
  const lists = inputs.map((x) => clauses(x.passage));
  for (const [i, lines] of lists.entries())
    for (let j = i + 1; j < lists.length; j++) {
      for (const a of lines)
        for (const b of lists[j]) {
          const common = overlap(a.keys, b.keys);
          if (common < 3 || common < 0.52 * Math.min(a.keys.size, b.keys.size))
            continue;
          const numeric =
            a.values.length &&
            b.values.length &&
            a.values.join("|") !== b.values.join("|");
          if (!numeric && a.negated === b.negated) continue;
          return {
            reason: numeric ? "数值、单位或日期不同" : "肯定和否定表述不同",
            quotes: [
              { site: inputs[i].site, text: a.quote },
              { site: inputs[j].site, text: b.quote },
            ],
          };
        }
    }
}

export function sourceTime(date) {
  if (typeof date !== "string") return NaN;
  // Calendar-only publication dates use Beijing midnight. Reject ambiguous
  // or rolled-over dates rather than letting Date.parse silently fix them.
  const m = date.match(
    /^(\d{4}-\d{2}-\d{2})(?:[T ](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,9})?)?(Z|[+-](?:0\d|1[0-4]):[0-5]\d)?)?$/,
  );
  if (!m) return NaN;
  const day = Date.parse(m[1] + "T00:00:00Z");
  if (
    !Number.isFinite(day) ||
    new Date(day).toISOString().slice(0, 10) !== m[1]
  )
    return NaN;
  return Date.parse(
    date.replace(" ", "T") +
      (date.length === 10 ? "T00:00:00" : "") +
      (m[2] ? "" : "+08:00"),
  );
}
