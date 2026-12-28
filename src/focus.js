import { isolation } from "./papers.js";
import { syllabus } from "./reader.js";
import { roleOf } from "./topics.js";

// Canonicalize definitions and bilingual headings without flattening case-sensitive formulae.
import { emphasized } from "./topics.js";
function heading(row) {
  const name = row.title
    .normalize("NFKC")
    .replace(
      /^\s*(?:第[一二三四五六七八九十\d]+[节章]|\d+(?:\.\d+)*[ .、]|试述|简述|解释|什么是)\s*/,
      "",
    )
    .replace(/(?:的)?(?:基本概念|概念|定义|含义|原理|简介|概述)[?？]?$/, "")
    .trim();
  return name || row.title;
}
function keyOf(title) {
  return title
    .replace(/\s+/gu, "")
    .replace(/(?:先进先出|先入先出)/g, "FIFO")
    .replace(/(?:快速缓存|高速缓存|高速缓冲存储器|cache)/gi, "Cache")
    .replace(/假脱机|spooling/gi, "SPOOLing")
    .replace(/([a-zA-Z]{2,})\(\1\)/g, "$1");
}
const weak =
  /^(?:例\d*|示例|例题|课件|教材|参考书|目录|小结|习题|作业|练习|简答题|选择题|判断题|参考文献|问题|内容提要|本章内容|第?\d+页?)$/;
// A long later application is not necessarily a good introduction.
function relevance(name, text) {
  const lead = keyOf(text.slice(0, 55));
  const terms = name.match(/[A-Za-z]{2,}|[一-龥]{2,}/g) || [];
  const overlap = terms.filter((t) => lead.includes(keyOf(t))).length;
  return (
    Math.min(text.length, 200) / 200 +
    2 * overlap +
    (/是指|是由|定义为|称为/.test(text) ? 1 : 0)
  );
}
export function concepts(c, sy) {
  const files = new Map(
    c.files.filter((f) => !f.duplicate).map((f) => [f.id, f]),
  );
  const byQuestion = new Map();
  for (const group of sy.clusters)
    if (!group.name.includes(" · "))
      for (const id of group.ids) byQuestion.set(id, group.name);
  // Only expand an acronym when its chapter has exactly one explicit definition.
  const aliases = new Map();
  for (const ch of sy.chapters) {
    const defs = new Map();
    for (const s of ch.sections)
      for (const r of s.rows) {
        const match = heading(r).match(/^([一-龥]{2,18})\(([A-Z]{2,8})\)$/);
        if (!match) continue;
        const [, term, abbr] = match;
        if (!defs.has(abbr)) defs.set(abbr, new Set());
        defs.get(abbr).add(term);
      }
    const dict = new Map();
    for (const [abbr, terms] of defs)
      if (terms.size === 1) {
        const [term] = terms;
        dict.set(abbr, term);
        dict.set(term + "(" + abbr + ")", term);
      }
    aliases.set(ch.name, dict);
  }
  const groups = new Map();
  for (const chapter of sy.chapters)
    for (const section of chapter.sections)
      for (const r of section.rows) {
        const p = c.pages[r.id],
          f = files.get(p.file),
          name = byQuestion.get(r.id) || heading(r);
        const key = keyOf(aliases.get(chapter.name).get(name) || name);
        if (
          !/[\p{L}]/u.test(key) ||
          weak.test(key) ||
          /^(?:版权所有|编译原理\(P|课程主要内容)/.test(key)
        )
          continue;
        const id = chapter.name + "|" + key;
        if (!groups.has(id))
          groups.set(id, {
            name,
            chapter: chapter.name,
            ids: [],
            picks: [],
            papers: new Set(),
            work: new Set(),
            roles: new Set(),
            marked: false,
          });
        const unit = groups.get(id),
          role = roleOf(f);
        unit.ids.push(r.id);
        unit.roles.add(role);
        if (role === "试卷") unit.papers.add(f.paperId || f.bundle || f.id);
        if (role === "作业") unit.work.add(f.bundle || f.id);
        unit.marked ||= emphasized(p.text);
        const intro =
          role !== "作业" &&
          role !== "试卷" &&
          /^(FIRST|FOLLOW)集\s*\n[^\n]*\n(?:FIRST|FOLLOW)\(.{1,6}\)是由/i.exec(
            p.text,
          );
        const kind = intro
          ? intro[1].toUpperCase() + " 定义"
          : r.rank === 3
            ? "练习"
            : r.rank === 2
              ? "示例"
              : r.rank === 0
                ? "定义"
                : "理解";
        const current = unit.picks.find((x) => x.kind === kind);
        if (!current) unit.picks.push({ kind, id: r.id });
        else if (
          relevance(name, p.text) > relevance(name, c.pages[current.id].text)
        )
          current.id = r.id;
      }
  return [...groups.values()].map((u) => {
    if (u.picks.some((x) => x.kind.endsWith(" 定义")))
      u.picks = u.picks.filter((x) => x.kind !== "定义" && x.kind !== "理解");
    u.picks.sort(
      (a, b) =>
        ["定义", "理解", "示例", "练习"].indexOf(a.kind) -
        ["定义", "理解", "示例", "练习"].indexOf(b.kind),
    );
    return {
      ...u,
      papers: u.papers.size,
      work: u.work.size,
      roles: [...u.roles],
    };
  });
}

export function focusTopics(c, topics, omitted = new Set()) {
  const sy = syllabus(c, isolation(c.files));
  if (!sy) return [];
  const units = concepts(c, sy).filter(u => !u.ids.some(id => omitted.has(id)));
  const map = new Map(units.flatMap((u) => u.ids.map((id) => [id, u])));
  const required = new Set(topics.flatMap((t) => t.needed || []));
  const buckets = new Map();
  for (const t of topics) {
    const u = map.get(t.page) || t.refs.map((r) => map.get(r.id)).find(Boolean);
    // Never replace a dependency, an explicit user choice or a review with another page.
    const fixed =
      t.teacher || t.method ||
      t.manual ||
      t.missing ||
      t.needed?.length ||
      required.has(t.id) ||
      t.attempts ||
      t.due != null ||
      c.ranks?.[t.id];
    if (!u && !fixed) continue;
    const key = fixed ? t.id : u;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push({ t, u });
  }
  const out = [];
  for (const list of buckets.values()) {
    const { t, u } = list.sort((a, b) => b.t.score - a.t.score)[0];
    if (!u) {
      out.push(t);
      continue;
    }
    const papers = u.papers,
      work = u.work;
    const bonus =
      1 +
      Math.min(0.6, u.ids.length * 0.06) +
      Math.min(3, papers) * 0.55 +
      Math.min(2, work) * 0.35 +
      (u.marked ? 0.4 : 0) +
      (u.roles.length > 1 ? 0.25 : 0) +
      (t.state === "需补习" ? 0.6 : 0);
    const reasons = [
      papers && papers + " 套卷",
      work && work + " 组作业",
      u.marked && "原文强调",
      u.roles.length > 1 && "多类来源",
      t.state === "需补习" && "错题补习",
    ].filter(Boolean);
    const minutes =
      t.due != null
        ? t.minutes
        : Math.max(
            t.minutes,
            Math.min(45, 18 + u.picks.length * 5 + (u.ids.length > 8 ? 5 : 0)),
          );
    const name = t.method ? t.name : u.name;
    const needed = [...(t.needed || [])];
    const start = u.picks.find(
      (x) => x.kind.endsWith("定义") || x.kind === "理解",
    );
    const warmup =
      !t.due &&
      !start &&
      units.find(
        (v) =>
          v !== u &&
          v.picks.some((x) => x.kind === "定义" || x.kind === "理解") &&
          (keyOf(v.name) === keyOf(name) ||
            (keyOf(name).length >= 4 &&
              v.ids.some((id) =>
                keyOf(c.pages[id].text.slice(0, 280)).includes(keyOf(name)),
              ))),
      );
    const prereq =
      t.method === "first"
        ? /终结符.{0,12}(?:定义|集合)|非终结符.{0,12}(?:集合|符号)|文法的定义/
        : t.method === "nfa"
          ? /有限自动机的定义|确定有限自动机是/
          : null;
    const base =
      prereq &&
      !t.due &&
      !t.manual &&
      !needed.length &&
      !t.bridge &&
      units
        .flatMap((v) => v.picks)
        .find(
          (x) =>
            x.kind !== "练习" &&
            !u.ids.includes(x.id) &&
            prereq.test(c.pages[x.id].text),
        );
    const pages = base
      ? [{ kind: "前置符号", id: base.id }, ...u.picks]
      : warmup
        ? [{ kind: "先补概念", id: warmup.picks[0].id }, ...u.picks]
        : u.picks;
    if (!t.manual && !t.due && name.includes("LL(1) 条件判定")) {
      const first = topics.find((x) => x.method === "first");
      if (first && first.id !== t.id && !needed.includes(first.id))
        needed.push(first.id);
    }
    out.push({
      ...t,
      name,
      needed,
      minutes: minutes + (base || warmup ? 5 : 0),
      bonus,
      focus: { pages, count: u.ids.length, chapter: u.chapter },
      reason:
        (reasons.join(" · ") || "按范围内基础资料") +
        " · " +
        u.ids.length +
        " 段取 " +
        u.picks.length +
        " 段精读" +
        (base || warmup ? " · 含 5 分钟前置" : ""),
    });
  }
  return out;
}
