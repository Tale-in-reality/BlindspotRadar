import { blank, check, choice, code, flag, index, met, points, ratio, requireRecord,
  seconds, source, status, unknown } from "./record.js";

const id = code("I"), unit = code("U");
const plan = { core: [id], first: [id], transfer: [id], delayed: [id], papers: [id] };
const task = { id, completed: flag, outsideHelp: flag };
const attempt = {
  id, unseen: flag, firstAttempt: flag, hinted: flag, guessed: flag, outsideHelp: flag,
  graded: flag, correct: flag,
};
const transfer = { ...attempt, changedCondition: flag };
const delayed = { ...attempt, baselinePassed: flag, baselineSec: seconds, dueSec: seconds, startedSec: seconds };
const paper = {
  id, unseen: flag, isolatedFromTeaching: flag, isolatedFromTraining: flag, isolatedFromRetrieval: flag,
  independentReview: flag, courseRubric: flag, final: flag, outsideHelp: flag, realRules: flag,
  usedSec: seconds, limitSec: seconds, score: points, max: points, passLine: points,
};
const usability = {
  activeSec: seconds, waitingSec: seconds, otherSec: seconds, opened: flag,
  hasSource: flag, hasExplanation: flag, hasPractice: flag, noPrompt: flag, noOutsideExplanation: flag,
  understood: flag, attempted: flag, identifiedFirstError: flag, remediated: flag, switchedQuestion: flag,
  resumedAfterRestart: flag, completedMock: flag, receivedPersonalManual: flag,
};
const rows = { core: task, first: attempt, transfer, delayed, papers: paper };
const schema = {
  source, sample: code("A"), course: code("C"), consent: flag, observedHuman: flag, realClock: flag,
  realCourse: flag, scope: [unit], blockers: [choice("import", "navigation", "source", "meaning", "grading",
    "firstError", "remediation", "restart", "time", "exam", "manual", "other")],
  pretest: { independent: flag, frozenCutoff: flag, final: flag, score: points, max: points, nearZeroMax: points },
  usability, plan, planFrozen: flag, projectOnly: flag, studySec: seconds, cutoffSec: seconds,
  papersDisjoint: flag,
  ...Object.fromEntries(Object.entries(rows).map(([k, row]) => [k, [row]])),
};

export function studyTemplate() {
  const form = blank(schema);
  let i = 0;
  for (const [k, row] of Object.entries(rows)) {
    form.plan[k] = Array.from({ length: k === "papers" ? 2 : 1 }, () => `I${String(++i).padStart(3, "0")}`);
    form[k] = form.plan[k].map(id => ({ ...blank(row), id }));
  }
  return form;
}

function assessUsability(u, eligible) {
  const { activeSec, waitingSec, otherSec, ...steps } = u;
  const elapsedSec = [activeSec, waitingSec, otherSec].every(Number.isFinite) ? activeSec + waitingSec + otherSec : null;
  const missing = Object.keys(usability).filter(k => u[k] == null);
  const failedSteps = Object.keys(steps).filter(k => steps[k] === false);
  const valid = u.opened && u.hasSource && u.hasExplanation && u.hasPractice;
  const withinTarget = valid && elapsedSec > 0 ? elapsedSec <= 600 : null;
  return { activeSec, waitingSec, otherSec, elapsedSec, targetSec: 600, withinTarget, missing, failedSteps,
    status: status(eligible && !missing.length && elapsedSec > 0, [!failedSteps.length, withinTarget ?? false]) };
}

function assessMetric(kind, records, target, data, eligible) {
  let successes = 0, denominator = 0, assessed = 0, assisted = 0, pending = 0;
  const excluded = [], missing = [], notDue = [];
  for (const row of records) {
    if (kind === "core") {
      denominator++;
      if (row.completed == null || row.outsideHelp == null) missing.push(row.id);
      else {
        assessed++;
        if (row.completed && !row.outsideHelp) successes++;
      }
      continue;
    }
    if (kind === "delayed") {
      const { baselineSec, dueSec, startedSec } = row;
      if (!row.baselinePassed || baselineSec == null || dueSec == null || data.cutoffSec == null ||
          dueSec < baselineSec + 86400 || baselineSec > data.cutoffSec) {
        missing.push(row.id);
        continue;
      }
      if (dueSec > data.cutoffSec) {
        notDue.push(row.id);
        continue;
      }
      if (startedSec == null || startedSec < dueSec || startedSec > data.cutoffSec) {
        missing.push(row.id);
        continue;
      }
    }
    if (row.unseen === false || row.firstAttempt === false || row.changedCondition === false) {
      excluded.push(row.id);
      continue;
    }
    if (!row.unseen || !row.firstAttempt || (kind === "transfer" && !row.changedCondition)) {
      missing.push(row.id);
      continue;
    }
    denominator++;
    if (row.hinted || row.outsideHelp) assisted++;
    if (!row.graded || row.correct == null) pending++;
    else if (row.hinted == null || row.guessed == null || row.outsideHelp == null) missing.push(row.id);
    else {
      assessed++;
      if (row.correct && !row.hinted && !row.guessed && !row.outsideHelp) successes++;
    }
  }
  // Keep the frozen cohort visible. A partial rate is not a final result.
  const complete = denominator > 0 && !pending && !missing.length && !excluded.length && !notDue.length;
  const result = ratio(successes, denominator);
  return { planned: records.length, ...result, assessed, assessedRate: ratio(successes, assessed).rate,
    rate: complete ? result.rate : null,
    target, assisted, outsideHelp: records.filter(r => r.outsideHelp).length, pending, missing, excluded, notDue,
    status: status(eligible && complete, [result.rate >= target]) };
}

function assessPaper(p, eligible) {
  const passLine = p.passLine ?? (p.max === 100 ? 60 : null);
  const missing = Object.keys(paper).filter(k => k !== "passLine" && p[k] == null);
  if (passLine == null) missing.push("passLine");
  const invalid = ["unseen", "isolatedFromTeaching", "isolatedFromTraining", "isolatedFromRetrieval",
    "independentReview", "courseRubric", "final", "realRules"].filter(k => p[k] === false);
  if (p.outsideHelp) invalid.push("outsideHelp");
  if (p.usedSec === 0 || p.usedSec > p.limitSec) invalid.push("timing");
  if (!(passLine > 0 && passLine <= p.max && p.score <= p.max)) invalid.push("scale");
  return { id: p.id, usedSec: p.usedSec, limitSec: p.limitSec, score: p.score, max: p.max, passLine,
    missing, invalid, status: status(eligible && !missing.length && !invalid.length, [p.score >= passLine]) };
}

export function studyReport(data) {
  check(schema, data);
  // No processing or output of an unconsented field observation, including identifiers.
  if (!data?.consent && data?.source !== "synthetic") {
    return { G11_3: { status: unknown }, G11_4: { status: unknown }, gaps: ["未确认同意，停止记录"] };
  }
  const planned = new Set(), observations = {};
  for (const k of Object.keys(plan)) {
    const ids = data.plan?.[k] ?? [];
    const map = index(data[k], new Set(ids));
    observations[k] = ids.map(id => {
      requireRecord(!planned.has(id), "计划内编号重复或跨组复用");
      planned.add(id);
      return map.get(id) ?? { id };
    });
  }
  const gaps = [];
  if (data.source !== "field") gaps.push("非实地记录");
  for (const k of ["consent", "observedHuman", "realClock", "realCourse", "sample", "course", "blockers"]) {
    if (!data[k]) gaps.push(k);
  }
  if (!data.scope?.length) gaps.push("scope");
  const pre = data.pretest ?? {};
  if (!pre.independent || !pre.frozenCutoff || !pre.final || pre.score == null || pre.nearZeroMax == null ||
      !(pre.nearZeroMax < pre.max && pre.score <= pre.nearZeroMax)) gaps.push("独立前测未确认接近零基础");
  const usabilityResult = assessUsability(data.usability ?? {}, !gaps.length);
  const learningGaps = [...gaps];
  if (!data.planFrozen) learningGaps.push("planFrozen");
  const metrics = {};
  for (const [k, target] of Object.entries({ core: 0.9, first: 0.75, transfer: 0.7, delayed: 0.7 })) {
    metrics[k] = assessMetric(k, observations[k], target, data, !learningGaps.length);
  }
  if (!data.papersDisjoint || observations.papers.length !== 2) learningGaps.push("需两套独立卷");
  const papers = observations.papers.map(p => assessPaper(p, !learningGaps.length));
  const examSec = papers.length === 2 && papers.every(p => p.usedSec > 0) ? papers[0].usedSec + papers[1].usedSec : null;
  if (data.projectOnly == null) learningGaps.push("projectOnly");
  const elapsed = usabilityResult.elapsedSec;
  if (!data.studySec || (elapsed != null && data.studySec < elapsed)) learningGaps.push("studySec");
  if (!data.cutoffSec || data.studySec + (examSec ?? 0) > data.cutoffSec) learningGaps.push("cutoffSec");
  const outsideHelp = Object.values(observations).flat().filter(row => row.outsideHelp).map(row => row.id);
  if (data.usability?.noOutsideExplanation === false) outsideHelp.push("usability");
  const withinBudget = data.studySec > 0 ? data.studySec <= 54000 : null;
  const checks = [...Object.values(metrics), ...papers].map(r => r.status);
  const result = status(!learningGaps.length && !checks.includes(unknown),
    [withinBudget, data.projectOnly, !outsideHelp.length, checks.every(s => s === met)]);
  return {
    source: data.source, sample: data.sample, course: data.course, scope: data.scope, blockers: data.blockers,
    pretest: pre, gaps, G11_3: usabilityResult,
    G11_4: { status: result, gaps: learningGaps, metrics, studySec: data.studySec, budgetSec: 54000,
      withinBudget, projectOnly: data.projectOnly, outsideHelp, papers, examSec },
  };
}
