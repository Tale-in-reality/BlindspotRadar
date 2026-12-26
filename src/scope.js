const digit = "零一二三四五六七八九";
function num(s) {
  if (/^\d+$/.test(s)) return Number(s);
  const [a, b] = s.split("十");
  return b === undefined
    ? digit.indexOf(a)
    : (digit.indexOf(a) || 1) * 10 + digit.indexOf(b);
}
const n = "[0-9一二三四五六七八九十]+";
export function rules(input) {
  const inc = new Set(),
    exc = new Set(),
    terms = [];
  for (let part of input.normalize("NFKC").split(/[，,;；。\n]/)) {
    const neg = /不考|除外|排除|去掉|不含/.test(part);
    let rest = part.replace(
      /不考|除外|排除|去掉|不含|第|章|节|范围|只考|包含|[:：\s]/g,
      "",
    );
    let ids = [];
    rest = rest
      .replace(
        new RegExp("(" + n + ")(?:[-~—至到–](" + n + "))?", "g"),
        (_, a, b) => {
          let from = num(a),
            to = num(b || a);
          if (from > to || to > 999) throw Error("章节范围有误：" + part);
          for (let i = from; i <= to; i++) ids.push(i);
          return "";
        },
      )
      .replace(/[和及、与+]/g, "");
    if (neg && rest) terms.push({ ids, word: rest });
    else for (let id of ids) (neg ? exc : inc).add(id);
  }
  return { inc, exc, terms };
}
export function chapters(files, input) {
  let { inc, exc, terms } = rules(input),
    list = [];
  for (const f of files) {
    const match =
      f.name.match(new RegExp("第\\s*(" + n + ")\\s*章")) ||
      f.name.match(
        /(?:chapter|lecture|ch\.?)[ _-]*(\d{1,3})|^(\d{1,2})[ ._-]+/i,
      );
    let ch = match ? num(match[1] || match[2]) : null;
    for (let [partIndex, { loc, text, page }] of f.results.entries()) {
      for (let block of text.split(
        new RegExp("(?:^|\\n)(?=\\s*第\\s*" + n + "\\s*章)"),
      )) {
        if (!block.trim()) continue;
        const head = block.match(new RegExp("^\\s*第\\s*(" + n + ")\\s*章"));
        if (head && !match) ch = num(head[1]);
        const en = block.match(
          /^\s*(?:(?:chapter|lecture|ch\.?)[ _-]*(\d{1,3})|第(\d+)讲)/i,
        );
        if (!match && en) ch = Number(en[1] || en[2]);
        if (f.chapter) ch = Number(f.chapter);
        for (let i = 0; i < block.length; i += 1600) {
          let raw = block.slice(i, i + 1600).trim();
          if (!raw) continue;
          let hit = terms.find(
            (t) =>
              (!t.ids.length || t.ids.includes(ch)) &&
              raw.toLowerCase().includes(t.word.toLowerCase()),
          );
          let reason = hit
            ? "含排除词「" + hit.word + "」"
            : exc.has(ch)
              ? "明确排除"
              : inc.size && ch == null
                ? "章号未知，请确认"
                : inc.size && !inc.has(ch)
                  ? "范围外"
                  : "纳入";
          let prev = list.at(-1);
          if (
            prev &&
            prev.file === f.id &&
            prev.ch === ch &&
            prev.reason === reason &&
            prev.text.length + raw.length < 950 &&
            /^(段|非空段落)/.test(loc) &&
            !head
          ) {
            prev.text += "\n" + raw;
            prev.end = loc;
            continue;
          }
          list.push({
            id: list.length,
            file: f.id,
            name: f.name,
            partIndex,
            page,
            loc,
            text: raw,
            ch,
            reason,
            on: reason === "纳入",
          });
        }
      }
    }
  }
  return list;
}
