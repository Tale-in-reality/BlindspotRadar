import { hash, revision } from "./topics.js";

// Keep the order within each teaching source, including numbered lab steps.
function bookPriority(row) {
  if (row.caution) return 7;
  if (row.role === "作业" || row.role === "试卷") return 6;
  if (row.main) return 0;
  return { 课件: 1, 教材: 2, 实验: 3 }[row.role] ?? 4;
}

// The reader directory, practice order and original page identities stay intact.
export function teachingOrder(section) {
  return section.rows.toSorted((a, b) => bookPriority(a) - bookPriority(b));
}

function mentions(text, term) {
  if (!text.includes(term)) return false;
  if (/\p{Script=Han}/u.test(term)) return true;
  // A is not part of DATA; keep the teacher's case and symbol spelling.
  return new RegExp(
    `(?<![\\p{Script=Latin}\\p{Script=Greek}\\d_])${term}(?![\\p{Script=Latin}\\p{Script=Greek}\\d_])`,
    "u",
  ).test(text);
}

function collectDefinitions(c, rows, glossary) {
  for (const row of rows) {
    if (row.rank === 3 || row.caution) continue;
    for (const line of c.pages[row.id].text.split(/[。；！？\n]/u)) {
      const quote = line.trim();
      const m = quote.match(
        /^([\p{L}][\p{L}\d_]{0,15}?)\s*(?:是指|指的是|是由|是将|称为|定义为|简称为|表示|代表|是一个|是一种|[:：])\s*(.{2,})$/u,
      );
      if (
        !m ||
        /^(?:方法|步骤|说明|注意|要求|定义|例如|总结|答案|原因|问题|特点|作用|适用条件|前置知识|学习目标|其中|本节)$/.test(
          m[1],
        )
      )
        continue;
      const term = m[1];
      if (term.length === 1 && /\p{Script=Han}/u.test(term)) continue;
      if (!glossary.has(term) && glossary.size >= 1200) continue;
      const entries = glossary.get(term) || new Map();
      const meaning = m[2].replace(/\s+/g, "");
      const previous = entries.get(meaning);
      if (!previous || bookPriority(row) < bookPriority(previous))
        entries.set(meaning, {
          term,
          id: row.id,
          role: row.role,
          main: row.main,
          quote: quote.slice(0, 140),
        });
      glossary.set(term, entries);
    }
  }
}

function objective(c, section) {
  const ordered = teachingOrder(section);
  const row = ordered.find((r) => r.rank !== 3 && !r.caution) || ordered[0];
  const goal = c.pages[row.id].text
    .slice(0, 350)
    .match(/(?:学习目标|本节目标|教学目标)\s*[:：]\s*([^。；\n]+)/)?.[1];
  return {
    id: row.id,
    role: row.role,
    title: row.title,
    goal:
      goal?.slice(0, 72) ||
      (row.rank === 3 ? "辨认题目条件与要求：" : "解释并举例：") + row.title,
  };
}

// Source keys are stable while a batch runs. The separate lesson context is
// advanced only by validated drafts, never by notes, attempts or scores.
export function connectBook(c, sections, restore) {
  const glossary = new Map();
  const versions = sections.map((s) =>
    hash(
      s.rows.map((r) => [
        revision(c.pages[r.id]),
        r.role,
        r.main,
        r.rank,
        r.title,
        r.teacher,
        r.caution,
      ]),
    ),
  );
  let prefix = "book-v3",
    context = "begin";
  const taught = [];
  for (const [i, s] of sections.entries()) {
    const before = sections[i - 1],
      after = sections[i + 1];
    s.bridge = before?.rows.at(-1).title;
    s.recap = (before ? teachingOrder(before) : [])
      .filter((r) => r.rank !== 3 && !r.caution)
      .slice(0, 2)
      .map((r) => ({
        id: r.id,
        title: r.title,
        role: r.role,
        excerpt: r.excerpt.slice(0, 100),
      }));
    s.objective = objective(c, s);
    if (after) s.next = objective(c, after);
    s.taught = taught.slice(-2);
    const body = teachingOrder(s)
      .map((r) => c.pages[r.id].text)
      .join("\n");
    const old = new Set(glossary.keys());
    collectDefinitions(c, s.rows, glossary);
    s.background = [];
    s.conflicts = [];
    for (const [term, entries] of glossary) {
      if (!mentions(body, term)) continue;
      if (entries.size > 1) {
        const variants = [...entries.values()];
        s.conflicts.push({ term, variants: [variants[0], variants.at(-1)] });
      } else if (old.has(term)) {
        const def = entries.values().next().value;
        if (!s.rows.some((r) => r.id === def.id)) s.background.push(def);
      }
    }
    s.ambiguous = s.conflicts.map((d) => d.term);
    // A previous quotation or AI summary can itself contain the old meaning.
    const unambiguous = (text) =>
      !s.ambiguous.some((term) => mentions(text, term));
    s.recap = s.recap.filter((r) => unambiguous(r.excerpt));
    s.taught = s.taught.filter((t) =>
      unambiguous([t.goal, t.steps, t.recall].join(" ")),
    );
    if (s.bridge && !unambiguous(s.bridge)) delete s.bridge;
    s.background = s.background.filter((d) => unambiguous(d.quote));
    s.background.sort((a, b) => bookPriority(a) - bookPriority(b));
    s.background = s.background.slice(0, 4);
    prefix = hash(prefix, versions[i]);
    s.key = hash(prefix, versions[i + 1]);
    s.context = context;
    restore(s, body);
    if (s.lesson) {
      const { goal, steps, recall } = s.lesson;
      taught.push({
        section: i + 1,
        goal: goal.slice(0, 80),
        steps: steps.slice(0, 100),
        recall: recall.slice(0, 60),
      });
      context = hash(context, s.key, s.lesson);
    }
  }
}

export function sectionInput(section, material) {
  return {
    上节末主题: section.bridge,
    上节原文: section.recap.map((r) => r.excerpt),
    前文已讲非掌握记录: section.taught.map((t) => ({
      节: t.section,
      目标: t.goal,
      方法: t.steps,
      自检: t.recall,
    })),
    已出现的术语: section.background.map((d) => d.quote),
    同名待辨勿沿用: section.ambiguous.slice(0, 12),
    本节目标: section.objective.goal,
    来源顺序: teachingOrder(section).map(
      (r) =>
        (r.main ? "主资料·" : "") +
        r.role +
        (r.caution ? "·" + r.caution : "") +
        (r.teacher ? "·" + r.teacher : ""),
    ),
    本节: material,
    下节目标仅预告: section.next?.goal,
  };
}
