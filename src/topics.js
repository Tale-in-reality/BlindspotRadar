import { linkTopics } from "./dependencies.js";
import { readingCaution } from "./learn.js";
import { reviewHistory } from "./outcomes.js";
import { detect, methods } from "./methods.js";
import { teachingLesson, practiceMethod, hash } from "./questions.js";
import { isolation } from "./papers.js";
export { hash, questionKey } from "./questions.js";
export const anchor = (p) =>
  hash(
    p.file,
    p.cell ? [p.page, p.cell, p.box] : p.loc,
    p.offset || 0,
    p.blockNo || 1,
    p.ch,
  );
export const revision = (p) => hash(anchor(p), p.loc, p.end, p.text);
export const roles = [
  "自动识别",
  "课件",
  "教材",
  "作业",
  "试卷",
  "答案",
  "实验",
  "其他",
];
export function roleOf(f) {
  if (f.role && roles.slice(1).includes(f.role)) return f.role;
  const n = f.name;
  if (/参考答案|答案|题解/.test(n)) return "答案";
  if (/真题|样卷|试卷|考试卷|期末卷/.test(n)) return "试卷";
  if (/实验|实训/.test(n)) return "实验";
  if (/作业|习题|练习/.test(n) || f.kind === "bspot") return "作业";
  if (/教材|课本/.test(n)) return "教材";
  if (/课件|讲义/.test(n) || /^ppt/.test(f.kind)) return "课件";
  return "其他";
}
function title(p) {
  const text = p.text
    .replace(
      /^\s*(?:第\s*[\d一二三四五六七八九十]+\s*章|(?:chapter|lecture|ch\.?)\s*\d+|第\d+讲)\s*/i,
      "",
    )
    .replace(
      /^(?:[#* ]+|重点|例题|必考|练习|考点|作业|掌握|理解|试述|简述|说明|什么是|计算|求|[0-9]+[.、）)]|[：:\s])+/,
      "",
    );
  const head = text
    .split(/[\n。！？?；：:，,]|是指|指的是|是(?:一|指)|称为/)[0]
    .trim();
  // Only unambiguous standalone headings, scoped to the same chapter.
  const normalized = head.normalize("NFKC").replace(/\s+/g, "").toUpperCase();
  if (/^(?:DFA|确定(?:性)?有限自动机(?:\(DFA\))?|DFA\(确定(?:性)?有限自动机\))$/.test(normalized))
    return "确定有限自动机（DFA）";
  if (/^(?:NFA|非确定(?:性)?有限自动机(?:\(NFA\))?|NFA\(非确定(?:性)?有限自动机\))$/.test(normalized))
    return "非确定有限自动机（NFA）";
  return (head || text || p.text).slice(0, 32);
}
// Legacy courses have no revision stamp until a label is next edited.
export function labelOf(c, p) {
  if (!c.labels) return;
  const key = anchor(p);
  const stamp = c.labelVersions?.[key];
  return !stamp || stamp === revision(p) ? c.labels[key] : undefined;
}
export function topicInfo(c, p) {
  const method = practiceMethod(c, p),
    m = methods[method];
  const override = labelOf(c, p);
  const name = override || m?.[0] || title(p);
  const id = hash(name.normalize("NFKC").trim(), override || m ? null : p.ch);
  return { name, id, method };
}
export function sourceRef(p) {
  return {
    file: p.file,
    loc: p.loc,
    end: p.end,
    part: p.partIndex,
    revision: revision(p),
    name: p.name,
    page: p.page,
    cell: p.cell,
  };
}
export function priorityRules(c) {
  return c.priority || { version: 1, roles: 3, papers: 1 };
}
export function changeRules(c, roles, papers) {
  if (
    !Number.isInteger(roles) ||
    roles < 2 ||
    roles > 6 ||
    !Number.isInteger(papers) ||
    papers < 1 ||
    papers > 99
  )
    throw Error("请检查来源种类数和有效试卷套数");
  const old = priorityRules(c);
  if (old.roles !== roles || old.papers !== papers)
    c.priority = { version: old.version + 1, roles, papers };
}
export function overrideRank(c, t, rank) {
  if (!t || !["", "S", "A", "B", "C"].includes(rank))
    throw Error("考点或分级不存在");
  c.ranks ??= {};
  const from = c.ranks[t.id] || "";
  if (from === rank) return;
  c.ranks[t.id] = rank;
  c.rankHistory ??= {};
  (c.rankHistory[t.id] ??= []).push({
    at: Date.now(),
    from,
    to: rank,
    auto: t.auto,
    version: priorityRules(c).version,
  });
}
export function emphasized(text) {
  return /必考|重点|考点|核心|必须掌握/.test(text.replace(/(?:非|并?不|无|未)(?:是|属于|作为|列为|算|要求)?(?:本次|本学期|考试|复习|教学|的|必考)*?(?:重点|考点|核心|必须掌握|必考)/g, ''));
}
export function analyze(c, now = Date.now()) {
  const rules = priorityRules(c);
  const files = new Map(
    c.files
      .filter((f) => !f.duplicate && !f.failed && !f.hold)
      .map((f) => [f.id, f]),
  );
  const topics = new Map(),
    papers = new Set(),
    mapping = new Map();
  for (const p of c.pages) {
    const f = files.get(p.file);
    if (!p.on || !f || !c.groups.length || roleOf(f) === "答案" || p.unverified)
      continue;
    const { name, id, method } = topicInfo(c, p),
      role = roleOf(f),
      set = f.paperId || f.bundle || f.id;
    if (role === "试卷") papers.add(set);
    if (!topics.has(id))
      topics.set(id, {
        name,
        id,
        refs: [],
        sources: new Set(),
        evidence: new Set(),
        roles: new Set(),
        papers: new Set(),
        abilities: new Set(),
        emphasis: false,
        history: [],
        independent: 0,
        passed: 0,
        minutes: 12,
      });
    const t = topics.get(id);
    if (c.lessons?.[p.id]?.openedAt) t.opened = true;
    const marked = emphasized(p.text);
    if (role === "试卷") t.papers.add(set);
    t.sources.add(f.id);
    t.evidence.add(role === "试卷" ? "卷" + set : "文件" + f.id);
    t.roles.add(role);
    t.emphasis ||= marked;
    if (method) t.abilities.add(methods[method][1]);
    else {
      if (/定义|名词|列举|背诵/.test(p.text)) t.abilities.add("记忆");
      if (/原理|解释|区别|理解|为什么/.test(p.text)) t.abilities.add("理解");
      if (/计算|求解|求出/.test(p.text)) t.abilities.add("计算");
      if (/设计|分析|构造|实验/.test(p.text)) t.abilities.add("应用");
      if (/综合|论述/.test(p.text)) t.abilities.add("综合");
    }
    const value =
      (p.unverified ? -200 : 0) +
      (method ? 100 : 0) +
      (marked ? 5 : 0) +
      (f.main ? 3 : 0) +
      (["教材", "课件"].includes(role) ? 2 : 0) +
      Math.min(p.text.length, 500) / 1000;
    t.refs.push({ id: p.id, role, ...(labelOf(c,p) ? {manual:true} : {}) });
    if (!f.overlap) mapping.set(revision(p), p);
    if (t.value === undefined || value > t.value) {
      t.value = value;
      t.page = p.id;
      t.method = method;
      t.minutes = methods[method]?.[2] || 12;
    }
  }
  const blocked = isolation(c.files);
  if (c.history?.length) {
    for (const review of reviewHistory(c, mapping, now, { blocked, includeSimulated: true })) {
      const a = review.attempt;
      if (a.method === 'recall' || !review.evidence || a.verified !== true || !Array.isArray(a.errors)) continue;
      const source = topicInfo(c, mapping.get(a.source.revision));
      if (a.method !== (source.method || "recall")) continue;
      const t = topics.get(source.id);
      t.history.push(a);
      if (review.independent) t.independent++;
      if (review.pass) t.passed++;
      t.latest = review;
    }
  }
  const result = [];
  for (const t of topics.values()) {
    const { name, id, page, method, minutes, refs, history: attempts } = t;
    const reasons = [];
    if (t.emphasis) reasons.push("原文强调");
    if (t.evidence.size > 1) reasons.push(t.evidence.size + " 份去重资料");
    if (t.roles.size >= rules.roles) reasons.push(t.roles.size + " 类来源");
    if (t.roles.has("作业")) reasons.push("有作业");
    if (t.roles.has("实验")) reasons.push("有实验");
    if (t.papers.size) reasons.push("见于 " + t.papers.size + " 套卷");
    const auto =
      t.emphasis || t.roles.size >= rules.roles
        ? "S"
        : t.papers.size >= rules.papers ||
            (t.evidence.size > 1 && t.roles.size > (t.papers.size ? 1 : 0)) ||
            t.roles.has("作业")
          ? "A"
          : /拓展|选读/.test(name)
            ? "C"
            : "B";
    const rank = c.ranks?.[id] || auto;
    if (c.ranks?.[id]) reasons.unshift("手动调整");
    const last = t.latest?.attempt;
    const state = !last
      ? t.opened
        ? "已接触"
        : "未验证"
      : last.errors.length
        ? "需补习"
        : !t.latest.pass
          ? "待换题"
          : t.latest.evidence.retest
            ? "已复测"
            : "待复测";
    const due =
      state === "已复测" || !last
        ? null
        : state === "待复测"
          ? last.at + 86400000
          : last.at;
    const reminder = last?.errors?.length
      ? (last.confidence >= 3 ? "高自信答错，先核对适用条件。" : "") +
        "重看「" +
        last.errors[0].name +
        "」这一步，换一道题验证。"
      : state === "待换题"
        ? t.latest.evidence.action
        : state === "待复测"
          ? "间隔一天后再用新题验证。"
          : null;
    // The finish endpoint uses this flag too. A recall exercise is optional
    // reading support, not a reason to require a graded submission.
    const lesson = method && teachingLesson(c, c.pages[page], blocked);
    const canPractice = !!lesson && lesson.method !== 'recall' && lesson.questions.some(q => !q.unverified);
    const score =
      { S: 80, A: 60, B: 40, C: 20 }[rank] +
      (canPractice ? 8 : 0) +
      (method ? 4 : 0) +
      (due && due <= now ? 100 : 0);
    result.push({
      id,
      name,
      page,
      readingCaution: !method && !labelOf(c,c.pages[page]) ? readingCaution(c.pages[page].text) : undefined,
      source: hash(revision(c.pages[page]), canPractice),
      refs,
      method,
      rank,
      auto,
      adjustments: c.rankHistory?.[id]?.slice(-10) || [],
      score,
      minutes,
      reason: reasons.join(" · ") || "按资料顺序",
      papers: t.papers.size,
      totalPapers: papers.size,
      files: t.sources.size,
      roles: [...t.roles],
      abilities: t.abilities.size ? [...t.abilities] : ["记忆"],
      hint: methods[method]?.[3],
      state,
      due,
      reminder,
      attemptId: last?.attemptId,
      repairPage: last?.errors.length && last.attemptId
        ? t.refs.find(r=>c.lessons?.[r.id]?.result?.attemptId===last.attemptId)?.id : undefined,
      attempts: attempts.length,
      independent: t.independent,
      passed: t.passed,
      hinted: attempts.filter(
        (x) =>
          !x.errors.length &&
          !x.answerSeen &&
          (x.hintUsed || x.helpLevel === 1),
      ).length,
      explained: attempts.filter((x) => !x.errors.length && x.answerSeen)
        .length,
      errors: last?.errors?.map((e) => e.name) || [],
      highErrors: attempts.filter((x) => x.confidence >= 3 && x.errors.length)
        .length,
      canPractice,
    });
  }
  const excluded = new Map();
  for (const p of c.pages) {
    const f = files.get(p.file);
    if (!p.on && !p.unverified && p.reason === "明确排除" &&
        f && !f.overlap && ["课件", "教材"].includes(roleOf(f)) &&
        detect(p.text) === "first") excluded.set("first", p.id);
  }
  return linkTopics(
    result.sort((a, b) => b.score - a.score || a.page - b.page),
    c.dependencies,
    excluded,
  );
}
export function setHold(c, f, hold) {
  const main = f.packetId || f.id;
  const group = c.files.filter(
    (x) =>
      x.id === main ||
      x.packetId === main ||
      (f.bundle && x.bundle === f.bundle),
  );
  for (const item of group) {
    if (
      hold &&
      !item.hold &&
      c.pages?.some((p) => p.file === item.id && p.on) &&
      c.groups?.length
    )
      item.exposed = true;
    item.hold = hold;
  }
}
export function tagBatch(c, from, options) {
  const { role, bundle, hold } = options;
  if (!roles.includes(role) || bundle.length > 64)
    throw Error("请检查资料用途或试卷组名");
  const inherited =
    bundle && c.files.slice(0, from).some((f) => f.bundle === bundle && f.hold);
  for (const f of c.files.slice(from)) {
    if (f.duplicate) {
      if (hold || inherited) {
        const prior = c.files.find(
          (x) => !x.duplicate && x.id === (f.duplicateOf || f.id),
        );
        if (prior && !prior.hold) {
          throw Error(
            "本批预留资料与已导入的学习资料重复。请先隔离已有文件，再导入预留组。",
          );
        }
      }
      continue;
    }
    f.role = role;
    f.bundle = bundle;
    if (hold || inherited) setHold(c, f, true);
  }
}
