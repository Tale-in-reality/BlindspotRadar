import { studyText } from "./assignment.js";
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
    sections = new Set(),
    excludedSections = new Set(),
    terms = [];
  for (let part of input.normalize("NFKC").split(/[，,;；。\n]/)) {
    const neg = /不考|除外|排除|去掉|不含/.test(part);
    part = part
      .replace(
        new RegExp(`第?\\s*(${n})\\s*章\\s*第?\\s*(${n})\\s*节`, "g"),
        (_, ch, section) => num(ch) + "." + num(section),
      )
      .replace(
        /(\d+)\.(\d+)(?:\s*[-~—至到–]\s*(\d+)\.(\d+))?/g,
        (_, ch, first, endChapter, last) => {
          const end = Number(last ?? first);
          if (
            (endChapter && +endChapter !== +ch) ||
            end < +first ||
            end > 999 ||
            +ch > 999
          )
            throw Error("请按同章小节填写范围：" + part);
          for (let s = +first; s <= end; s++)
            (neg ? excludedSections : sections).add(+ch + "." + s);
          return "";
        },
      );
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
  return { inc, exc, terms, sections, excludedSections };
}
const heading = new RegExp(
  `(?:^|\\n)(?=[ \\t]*(?:第\\s*${n}\\s*[章节]|(?:chapter|lecture|ch\\.?)[ _-]*\\d{1,3}|第\\d+讲|\\d{1,3}[.．]\\d{1,3}(?=\\s|[、:：]|$)))`,
  "i",
);
const sectionHeading = new RegExp(`^\\s*第\\s*(${n})\\s*节`);
function sectionOf(text, ch) {
  const dotted = text.match(/^\s*(\d{1,3})[.．](\d{1,3})(?=\s|[、:：]|$)/);
  if (dotted) return [+dotted[1], +dotted[2]];
  const section = text.match(sectionHeading);
  return section ? [ch, num(section[1])] : null;
}
export function chapters(files, input) {
  let { inc, exc, terms, sections, excludedSections } = rules(input),
    list = [];
  for (const f of files) {
    const match =
      f.name.match(new RegExp("第\\s*(" + n + ")\\s*章")) ||
      f.name.match(
        /(?:chapter|lecture|ch\.?)[ _-]*(\d{1,3})|^(\d{1,2})[ ._-]+/i,
      );
    let ch = match ? num(match[1] || match[2]) : null;
    let section = null,
      excludedHeading = null;
    for (const [partIndex, row] of f.results.entries()) {
      const { loc, page, cell, box, ocr, checked } = row;
      const text = studyText(row);
      let blockNo = 0;
      for (const block of text.split(heading)) {
        if (!block.trim()) continue;
        blockNo++;
        const head = block.match(new RegExp("^\\s*第\\s*(" + n + ")\\s*章"));
        if (head) ch = num(head[1]);
        const en = block.match(
          /^\s*(?:(?:chapter|lecture|ch\.?)[ _-]*(\d{1,3})|第(\d+)讲)/i,
        );
        if (en) ch = Number(en[1] || en[2]);
        const sub = sectionOf(block.slice((head || en)?.[0].length || 0), ch);
        if (head || en || sub || row.question) {
          excludedHeading = null;
          section = sub?.[1] ?? null;
          if (sub) ch = sub[0];
        }
        if (f.chapter) ch = Number(f.chapter);
        const sectionId =
          section !== null && ch !== null ? ch + "." + section : null;
        const title = block
          .slice((head || en)?.[0].length || 0)
          .trim()
          .split("\n", 1)[0]
          .toLowerCase();
        const applicable = terms.filter(
          (t) => !t.ids.length || t.ids.includes(ch),
        );
        if (
          !row.question &&
          (head ||
            en ||
            sub ||
            (title.length <= 30 && !/[。；！？]/.test(title)))
        ) {
          const hit = applicable.find((t) =>
            title.includes(t.word.toLowerCase()),
          );
          if (hit) excludedHeading = hit.word;
        }
        for (let i = 0; i < block.length; i += 1600) {
          let raw = block.slice(i, i + 1600).trim();
          if (!raw) continue;
          const hit = applicable.find((t) =>
            raw.toLowerCase().includes(t.word.toLowerCase()),
          );
          const conflict =
            !f.chapter && !!match && ch !== num(match[1] || match[2]);
          let reason = "纳入";
          if (exc.has(ch) || excludedSections.has(sectionId))
            reason = "明确排除";
          else if (hit) reason = "含排除词「" + hit.word + "」";
          else if (excludedHeading)
            reason = "沿用上文排除「" + excludedHeading + "」";
          else if ((inc.size || sections.size) && ch == null)
            reason = "章号未知，请确认";
          else if (
            (inc.size || sections.size) &&
            !inc.has(ch) &&
            !sections.has(sectionId)
          )
            reason =
              sections.size && !sectionId ? "小节未知，请确认" : "范围外";
          else if (conflict) reason = "文件名与正文冲突，请确认";
          const unverified = !checked && (!!ocr || /�|□{2,}/.test(raw));
          let prev = list.at(-1);
          if (
            prev &&
            prev.file === f.id &&
            prev.ch === ch &&
            prev.section === sectionId &&
            prev.reason === reason &&
            prev.unverified === unverified &&
            prev.text.length + raw.length < 950 &&
            /^(段|非空段落)/.test(loc) &&
            !head &&
            !en &&
            !sub
          ) {
            prev.text += "\n" + raw;
            prev.end = loc;
            continue;
          }
          list.push({
            id: list.length,
            file: f.id,
            offset: i,
            blockNo,
            unverified,
            name: f.name,
            partIndex,
            page,
            cell,
            box,
            loc,
            text: raw,
            ch,
            section: sectionId,
            reason,
            on: reason === "纳入",
          });
        }
      }
    }
  }
  return list;
}
