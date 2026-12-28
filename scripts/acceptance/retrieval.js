import { blank, check, choice, code, flag, index, ratio, requireRecord, source, unknown } from "./record.js";

const passage = code("P");
const question = {
  id: code("Q"), unseen: flag, separateFromExams: flag,
  ranked: [passage],
  relevance: [{ id: passage, relevant: flag }],
  support: [{ id: passage, supports: flag }],
};
const course = {
  id: code("C"), structure: code("S"), length: choice("long", "short"),
  coverage: [choice("text", "image", "formula", "table", "missing")],
  real: flag, usedForDebug: flag, imported: flag, timedExam: flag, personalManual: flag,
  frozenBeforeRun: flag, independentRelevance: flag, independentSupport: flag,
  questions: [question],
};
const schema = { source, courses: [course] };

export function retrievalTemplate() {
  return { source: null, courses: [1, 2].map(n => ({
    ...blank(course), id: `C00${n}`,
    questions: Array.from({ length: 20 }, (_, i) => ({
      ...blank(question), id: `Q${String(i + 1).padStart(3, "0")}`,
    })),
  })) };
}

function measure(c) {
  const planned = index(c.questions);
  let eligible = 0, run = 0, empty = 0, returned = 0;
  let hits = 0, judgedQueries = 0, falseQueries = 0, irrelevant = 0, judged = 0;
  let supportedQueries = 0, reviewedQueries = 0, supports = 0, reviewed = 0;
  const incomplete = [];
  for (const q of planned.values()) {
    const ranked = q.ranked ?? [];
    const ids = new Set(ranked);
    requireRecord(ids.size === ranked.length, "同一检索题的段落编号不能重复");
    const relevance = index(q.relevance, ids), support = index(q.support, ids);
    if (!q.unseen || !q.separateFromExams) {
      incomplete.push({ id: q.id, reason: "未确认未见或与盲卷隔离" });
      continue;
    }
    eligible++;
    if (!q.ranked) {
      incomplete.push({ id: q.id, reason: "缺运行结果" });
      continue;
    }
    run++;
    const top = ranked.slice(0, 5);
    if (!top.length) empty++;
    returned += top.length;
    const rel = top.map(id => relevance.get(id)?.relevant).filter(v => v != null);
    const sup = top.map(id => support.get(id)?.supports).filter(v => v != null);
    judged += rel.length;
    reviewed += sup.length;
    irrelevant += rel.filter(v => !v).length;
    supports += sup.filter(Boolean).length;
    // Do not drop an unlabelled result and quietly promote rank six.
    if (rel.length === top.length) {
      judgedQueries++;
      if (rel.includes(true)) hits++;
      if (rel.includes(false)) falseQueries++;
    } else incomplete.push({ id: q.id, reason: "缺相关性标注" });
    if (sup.length === top.length) {
      reviewedQueries++;
      if (sup.includes(true)) supportedQueries++;
    } else incomplete.push({ id: q.id, reason: "缺支持性标注" });
  }
  const gaps = ["real", "imported", "timedExam", "personalManual", "frozenBeforeRun",
    "independentRelevance", "independentSupport"].filter(k => !c[k]);
  for (const k of ["structure", "length", "coverage", "usedForDebug"]) if (c[k] == null) gaps.push(k);
  if (eligible < 20) gaps.push("不足20道独立未见题");
  if (incomplete.length) gaps.push("有排除或缺测项");
  if (!returned) gaps.push("无返回段可核实支持性");
  return {
    id: c.id, structure: c.structure, length: c.length, coverage: c.coverage, usedForDebug: c.usedForDebug,
    planned: planned.size, eligible, run, excluded: planned.size - eligible, notRun: eligible - run,
    top5Hit: ratio(hits, judgedQueries), anyFalseRecall: ratio(falseQueries, judgedQueries),
    noResult: ratio(empty, run), anySupport: ratio(supportedQueries, reviewedQueries),
    top5Returned: returned, falseRecall: ratio(irrelevant, judged), supported: ratio(supports, reviewed),
    missingRelevance: returned - judged, missingSupport: returned - reviewed, incomplete, gaps,
  };
}

export function retrievalReport(data) {
  check(schema, data);
  const courses = [...index(data?.courses).values()];
  const results = courses.map(measure);
  const gaps = [];
  if (data?.source !== "field") gaps.push("非实地记录");
  if (new Set(courses.map(c => c.structure).filter(Boolean)).size < 2) gaps.push("需两门结构不同的课程");
  if (!courses.some(c => c.usedForDebug === false)) gaps.push("缺未参与调试的课程");
  for (const type of ["short", "long"]) if (!courses.some(c => c.length === type)) gaps.push(type);
  for (const type of ["text", "image", "formula", "table", "missing"]) {
    if (!courses.some(c => c.coverage?.includes(type))) gaps.push(type);
  }
  if (results.some(c => c.gaps.length)) gaps.push("课程证据不完整");
  return { source: data?.source ?? null, G11_2: gaps.length ? unknown : "记录齐备，质量待人工评议", gaps, courses: results };
}
