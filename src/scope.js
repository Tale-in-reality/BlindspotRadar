import {chapterOrigins,suggestByPhrase} from "./chapter-evidence.js";
import { studyText } from "./assignment.js";
import { detect } from "./methods.js";
export function pendingReview(row) {
  return !row.checked && (!!row.ocr || !!row.error || /�|□{2,}/.test(row.text) ||
    !!row.question?.partial || !!row.question?.missing?.length);
}

export function importReport(file) {
  if (file.duplicate)
    return { status: "重复", reason: "相同内容已入库，不重复计数" };
  if (file.failed)
    return {
      status: "失败",
      reason: file.warnings?.join("；") || "无法读取文件",
    };
  const missing = file.results.filter((row) => !row.text?.trim()).length;
  const pending = file.results.filter(
    (row) => row.text?.trim() && pendingReview(row),
  ).length;
  const reasons = [];
  if (missing) reasons.push(missing + " 处无可读文字");
  if (pending) reasons.push(pending + " 处待校对");
  const affected = file.results.filter(
    (row) => !row.text?.trim() || pendingReview(row),
  );
  if (affected.length)
    reasons.push(
      "位置 " +
        affected
          .slice(0, 8)
          .map((row) => row.loc)
          .join("、") +
        (affected.length > 8 ? " 等" : ""),
    );
  if (file.packet?.missing) reasons.push("缺失 " + file.packet.missing + " 项");
  if (file.packet?.layout?.partial) reasons.push("仅导入选区");
  if (file.warnings?.some((x) => /解析失败|跳过|未能|截断/.test(x)))
    reasons.push("部分内容未能读取，请查看警告");
  if (!file.results.length) reasons.push("没有可读段落");
  return {
    status: reasons.length ? "部分成功" : "成功",
    reason: reasons.join("；") || "可读内容已导入",
  };
}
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
  if (dotted) {
    const title=text.slice(dotted[0].length).split(/\r?\n/,1)[0].trim();
    // Numbers in equations and measurements must not change later pages.
    if(+dotted[1]===0 || +dotted[2]===0 ||
       (!title && +dotted[1]!==ch) ||
       /^(?:[\d+\-=×÷*/%°±Ω]|[kMGµμnm]?(?:Hz|V|A|F|W|s|m|B|bit|Ω)(?:\b|$)|dB\b)/i.test(title))
      return null;
    return [+dotted[1], +dotted[2]];
  }
  const section = text.match(sectionHeading);
  return section ? [ch, num(section[1])] : null;
}
// Preserve chapter context and row coordinates. Do not split decimals or options.
function questionBlocks(block) {
  const starts = [
    ...block.matchAll(
      /(?:^|[\n；;。！？?!]|[ \t]+)[ \t]*(?=第\s*\d{1,3}\s*题|\d{1,3}(?:[、）)]|[.．](?!\d))|[（(]\d{1,3}[)）])/g,
    ),
  ];
  if (starts.length < 2) return [block];
  const cuts = [
    0,
    ...starts.slice(1).map((m) => m.index + m[0].length),
    block.length,
  ];
  const parts = cuts.slice(1).map((end, i) => block.slice(cuts[i], end));
  const skills = new Set(parts.map(detect).filter(Boolean));
  return skills.size >= 2 || skills.has("timerPeriod") ? parts : [block];
}
export function editChapterRange(f, {op,index,end,value}) {
  if (f.chapter || f.failed || f.hold || f.overlap || f.duplicate)
    throw Error("请先清空整份章号并恢复资料");
  const rows = f.results;
  if (op === "undoRange") {
    const batch = f.chapterRanges?.at(-1);
    if (!batch || batch.end >= rows.length ||
        rows.slice(batch.index,batch.end+1).some(r=>r.manualChapter !== batch.ch))
      throw Error("没有可撤销的区间或页序已变化");
    for (let i=batch.index;i<=batch.end;i++) delete rows[i].manualChapter;
    f.chapterRanges.pop();
    return;
  }
  if (op !== "chapterRange" || !Number.isInteger(index) || !Number.isInteger(end) ||
      index < 0 || end < index || end >= rows.length || !/^[1-9]\d{0,2}$/.test(String(value)))
    throw Error("请检查起止序号及章号（1–999）");
  if (rows.slice(index,end+1).some(r=>r.manualChapter))
    throw Error("区间包含已校准内容，请先撤销或缩小范围");
  const ch = Number(value);
  for (let i=index;i<=end;i++) rows[i].manualChapter = ch;
  (f.chapterRanges ??= []).push({index,end,ch});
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
    const fileChapter=match ? num(match[1] || match[2]) : null;
    let inferred = fileChapter || null;
    let section = null,
      excludedHeading = null;
    for (const [partIndex, row] of f.results.entries()) {
      const { loc, page, cell, box, ocr, checked } = row;
      const text = studyText(row);
      const previous=[inferred,section,excludedHeading];
      const contents=/^(?:第\s*\d+\s*页\s*)?(?:目\s*录|table of contents|contents)\s*(?:\n|[:：])/i.test(text.trim());
      let blockNo = 0;
      for (const block of text.split(heading).flatMap(questionBlocks)) {
        if (!block.trim()) continue;
        blockNo++;
        let head = !contents && block.match(new RegExp("^\\s*第\\s*(" + n + ")\\s*章"));
        if(head && /^(?:中(?:的|已经|已|介绍|讨论|所)|介绍了|讲过|提到|讨论了|已经|我们|曾经|已学|中学|学过|所述|提及)/.test(block.slice(head[0].length).trimStart()))head=null;
        if (head && num(head[1])>0) inferred = num(head[1]);
        const en = !contents && block.match(
          /^\s*(?:(?:chapter|lecture|ch\.?)[ _-]*(\d{1,3})|第(\d+)讲)/i,
        );
        if (en && Number(en[1] || en[2])>0) inferred = Number(en[1] || en[2]);
        const sub = !contents && sectionOf(block.slice((head || en)?.[0].length || 0), inferred);
        if (head || en || sub || row.question) {
          excludedHeading = null;
          section = sub?.[1] ?? null;
          if (sub) inferred = sub[0];
        }
        // Keep heading inference independent of temporary range overrides.
        const forced = f.chapter || row.manualChapter;
        const ch = forced ? Number(forced) : inferred;
        const sectionId =
          section !== null && ch !== null && (!row.manualChapter || ch === inferred) ? ch + "." + section : null;
        const title = block
          .slice((head || en)?.[0]?.length || 0)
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
            !forced && !!fileChapter && ch !== fileChapter;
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
          const unverified = pendingReview(row);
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
            !(
              detect(raw) &&
              detect(prev.text) &&
              detect(raw) !== detect(prev.text)
            ) &&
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
            ...(conflict ? {chapterConflict:{file:fileChapter,body:ch}} : {}),
            ...(contents ? {contents:true} : {}),
            reason,
            on: !unverified && reason === "纳入",
          });
        }
      }
      // Unconfirmed OCR, a directory, or a question may mention another
      // chapter. Preserve its own location without inheriting into a sibling.
      if(pendingReview(row) || contents || row.question)
        [inferred,section,excludedHeading]=previous;
    }
  }
  suggestChapters(list, files);
  // Assign after segmentation so inference never changes neighbouring rows or IDs.
  for (const p of list) {
    if (p.contents || p.ch != null || p.chapterHint?.length !== 1 || p.chapterHint[0].count < 2 ||
        !["纳入", "章号未知，请确认"].includes(p.reason)) continue;
    const {ch, count} = p.chapterHint[0];
    const method = strongEvidence(p.text);
    if (!method || !ch || terms.some(t=>!t.ids.length || t.ids.includes(ch)) ||
        [...excludedSections].some(s=>s.startsWith(ch+"."))) continue;
    p.ch = ch;
    p.chapterAuto = {method, count};
    delete p.chapterHint;
    if (exc.has(ch)) p.reason = "明确排除";
    else if ((inc.size || sections.size) && !inc.has(ch))
      p.reason = sections.size ? "小节未知，请确认" : "范围外";
    else p.reason = "纳入";
    p.on = p.reason === "纳入";
  }
  return list;
}

function strongEvidence(text) {
  const t = text.normalize("NFKC").replace(/\s/g,"").toUpperCase();
  if (t.length > 360 || /课程总结|考试|题型|复习范围|试卷|目录|中间代码|正规语言|翻译方案|语法制导|拓广|项目集|LR\(/.test(t)) return;
  const ll = /LL\(1\)/.test(t) && /文法|分析表|预测分析|分析过程/.test(t);
  const sets = /FIRST|FOLLOW/.test(t) && /非终结|产生式|文法|FIRST.*FOLLOW/.test(t);
  const fa = /NFA|DFA/.test(t) && /确定化|最小化|转换|构造/.test(t);
  if (fa && (ll || sets)) return;
  const method = detect(text);
  if ((ll && method === "ll") || (sets && method === "first") || (fa && method === "nfa"))
    return method;
}

// Hints alone never authorize inclusion; require a separate task-specific signal.
export function suggestChapters(pages, files) {
  const sources = new Map(files.map(f => [f.id, f]));
  const origin=chapterOrigins(files);
  const known=[], pending=[];
  const votes = new Map();
  for (const p of pages) {
    delete p.chapterHint;
    delete p.chapterSuggestion;
    const f = sources.get(p.file);
    if (!p.ch || p.chapterAuto || p.chapterConflict || p.contents || p.unverified || !f || f.hold || f.overlap || f.duplicate ||
        f.failed || ["试卷","作业","答案"].includes(f.role) || p.reason?.includes("冲突") || !(
          f.main || f.chapter || ["课件","教材"].includes(f.role) ||
          /课件|教材|讲义|第[一二三四五六七八九十0-9]+章/.test(f.name)
        )) continue;
    known.push([p,f]);
    const method = detect(p.text);
    if (!method) continue;
    if (!votes.has(method)) votes.set(method, new Map());
    const chapters = votes.get(method);
    if (!chapters.has(p.ch)) chapters.set(p.ch, new Set());
    chapters.get(p.ch).add(origin(f));
  }
  for (const p of pages) {
    const f = sources.get(p.file);
    if (p.ch || p.contents || p.unverified || !f || f.failed || f.overlap || f.hold || f.duplicate) continue;
    pending.push([p,f]);
    const counts = [...(votes.get(detect(p.text)) || [])]
      .map(([ch, ids]) => ({ch, count: ids.size - Number(ids.has(origin(f)))}))
      .filter(x => x.count > 0).sort((a,b)=>b.count-a.count);
    if (counts.length) p.chapterHint = counts.slice(0,3);
  }
  suggestByPhrase(pending,known,origin);
}
