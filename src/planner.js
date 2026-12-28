import { mockHistory, pendingRepairs } from "./exam-report.js";
import { calibrate, goalSettings, historicalEvidence, scoreTarget, trainingPlan } from "./strategy.js";
import { examBasis } from './exam-basis.js';
import { availableLesson } from "./questions.js";
import { unseenKeys } from "./training.js";
import { focusTopics } from "./focus.js";
import { orderTopics } from "./dependencies.js";
const MINUTE = 60000;
const ceilMinute = (n) => Math.ceil(n / MINUTE) * MINUTE;
function integer(n, min, max) {
  if (!Number.isInteger(n) || n < min || n > max)
    throw Error("请检查目标分、预算或每日时段");
  return n;
}
export function configuration(data, now = Date.now()) {
  if (
    !Number.isSafeInteger(data.exam) ||
    data.exam <= now ||
    data.exam > now + 366 * 86400000
  )
    throw Error("考试时间须在未来一年内");
  const start = integer(data.start, 0, 1439),
    end = integer(data.end, 1, 1440);
  if (start >= end) throw Error("每日结束时间要晚于开始时间");
  return {
    ...(data.focus===true?{focus:true}:{}),
    exam: data.exam,
    budget: integer(data.budget, 0, 100000),
    daily: integer(data.daily, 1, 1440),
    ...goalSettings(data),
    ...(data.paperMax == null ? {} : {paperMax:integer(data.paperMax, 1, 10000)}),
    mockMinutes: integer(data.mockMinutes ?? 60, 0, 180),
    goal: integer(data.goal, 1, 100),
    start,
    end,
  };
}
function availability(conf, now, occupied, done, shared) {
  const days = [];
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  const other = occupied
    .filter((x) => x.end > now && x.start < conf.exam)
    .sort((a, b) => a.start - b.start);
  for (; d.getTime() < conf.exam; d.setDate(d.getDate() + 1)) {
    const at = (m) => {
      const t = new Date(d);
      t.setMinutes(m);
      return t.getTime();
    };
    let cursor = Math.max(ceilMinute(now), at(conf.start));
    const stop = Math.min(conf.exam, at(conf.end));
    const slots = [];
    for (const x of other) {
      if (x.end <= cursor || x.start >= stop) continue;
      if (x.start > cursor) slots.push({ start: cursor, end: x.start });
      cursor = Math.max(cursor, x.end);
    }
    if (stop > cursor) slots.push({ start: cursor, end: stop });
    const spent = done.reduce(
      (n, d) => n + (d.at >= at(0) && d.at < at(1440) ? d.minutes : 0),
      0,
    );
    let left = conf.daily - spent;
    if (shared) {
      const start = at(0),
        end = at(1440);
      const total = [...shared.done, ...occupied].reduce((n, item) => {
        const when = item.at ?? item.start;
        return n + (when >= start && when < end ? item.minutes : 0);
      }, 0);
      left = Math.min(left, shared.daily - total);
    }
    if (slots.length) days.push({ slots, left: Math.max(0, left), focused: 0 });
  }
  return days;
}
function unit(t, training, now, points, factor) {
  const review = t.due != null;
  const shortCheck = review && t.state !== "需补习";
  const bridge = shortCheck ? undefined : t.bridge;
  const prep = !shortCheck && t.hint && !t.focus && !bridge?.text ? 5 : 0;
  const fixed = prep + (bridge?.minutes || 0);
  const base = shortCheck ? Math.min(15, t.minutes) : t.minutes;
  const minutes = Math.ceil(base * factor) + fixed;
  const mastery =
    t.state === "已复测"
      ? 0.15
      : t.state === "需补习"
        ? 1
        : t.state === "待复测"
          ? 0.5
          : 0.72;
  const weight = { S: 1, A: 0.82, B: 0.55, C: 0.25 }[t.rank] || 0.5;
  const gain = (weight * mastery * training.factor + (prep ? 0.12 : 0)) *
    (1 + Math.min(2, points / 10)) / minutes;
  return {
    repair: t.repair,
    tier: training.tier,
    depth: training.depth,
    practiceCount: t.canPractice ? 1 : 0,
    ...(t.focus?{focus:t.focus}:{}),
    topic: t.id,
    bridge,
    baseline: base + fixed,
    blockReason: t.blockReason,
    source: t.source,
    page: t.page,
    title: t.name,
    rank: t.rank,
    minutes,
    prep,
    review,
    ready: t.due || now,
    priority: (t.repair ? 2 : review && t.due <= now ? 1 : 0) + gain*(t.bonus||1),
    reason: review ? t.reminder : t.reason + (prep ? " · 先补 5 分钟基础" : ""),
    finish: t.canPractice ? "完成一道题并核对结果" : "读完原文并复述要点",
    canPractice: t.canPractice,
  };
}
// Book backwards, one sitting per day. Its buffer and the mock occupy shared slots
// just like lessons, without exposing any paper content or pretending a paper exists.
function reserveMocks(days, tasks, conf, goal, capacity, done, minimumStudy) {
  const minutes = conf.mockMinutes ?? 0;
  const completed = new Set(done.filter((d) => d.mock && !d.weak && !d.timeOnly).map((d) => d.source)).size;
  const wanted = minutes ? (goal >= 85 ? 2 : 1) : 0;
  const left = Math.max(0, wanted - completed);
  const cost = minutes + 5;
  let scheduled = 0;
  for (const day of days.toReversed()) {
    if (scheduled >= left || capacity <= 90 || capacity - cost * (scheduled + 1) < minimumStudy) break;
    if (day.left < cost) continue;
    const slot = day.slots.findLast((s) => Math.floor(s.end / MINUTE) * MINUTE - s.start >= cost * MINUTE);
    if (!slot) continue;
    const end = Math.floor(slot.end / MINUTE) * MINUTE;
    const start = end - minutes * MINUTE;
    slot.end = start - 5 * MINUTE;
    tasks.push({ title: "模考前机动", rest: true, start: slot.end, end: start, minutes: 5 },
      { title: "限时模考", mock: true, rest: true, start, end, minutes });
    day.left -= cost;
    scheduled++;
  }
  const reason = !minutes ? "未启用模考预留" : !left ? "已完成目标场次"
    : scheduled < left ? "预算、连续时间或可用天数不足，优先保留必要基础，未安排全部模考"
    : "每场另留 5 分钟机动，每天至多一场；仅预留时段，试卷以模考页为准";
  return { minutes, completed, wanted, scheduled, reason, used: scheduled * cost };
}

export function schedule(
  topics,
  conf,
  now = Date.now(),
  occupied = [],
  done = [],
  shared = null,
  papers = [],
  evidence = historicalEvidence(topics, papers),
) {
  const tasks = [],
    deferred = [];
  const days = availability(conf, now, occupied, done, shared);
  let remaining = conf.budget;
  const capacity = Math.min(conf.budget, days.reduce((total, day) => total + Math.min(day.left,
    day.slots.reduce((sum, s) => sum + Math.floor((s.end - s.start) / MINUTE), 0)), 0));
  const calibration = calibrate(done);
  const target = scoreTarget(conf);
  const goal = target.required ?? 60;
  const byId = new Map(topics.map((t) => [t.id, t]));
  const required = new Set(topics.flatMap((t) => t.needed || []));
  const skipped = [];
  const queue = [], extra = [];
  for (const t of topics) {
    if (t.state === "已复测" || (t.state === "待复测" && required.has(t.id))) {
      skipped.push({ topic: t.id, page: t.page, title: t.name, minutes: t.minutes,
        why: t.state === "已复测" ? "已独立通过间隔复测，跳过重学" : "已独立通过，跳过重学，仍需到期复测" });
    }
    if (t.state === "已复测") continue;
    const history = done.filter((d) => !d.attemptOnly && d.topic === t.id && d.source === t.source);
    const points = evidence.value.get(t.id) || 0;
    const training = trainingPlan(t, goal, capacity, points, required.has(t.id));
    const u = unit(t, training, now, points, calibration.factor);
    if (points) u.reason += ` · 往年折合百分制 ${Number(points.toFixed(2))} 分（共享题分摊）`;
    if (t.teacher) u.reason = `老师${t.teacher} · ${u.reason}`;
    if (t.teacher === '明确重点') u.priority += 0.5;
    u.prerequisite = required.has(t.id);
    if (u.prerequisite && !u.review) {
      u.reason = `必要前置 · ${u.reason}`;
      if (u.canPractice) u.finish = "先独立短测；未通过则补习后换题";
    }
    const pending = !history.length || t.due != null || (u.prerequisite && t.canPractice && t.state !== "待复测");
    if (pending) queue.push(u);
    // Each extra is an independently timed submission; never mark a batch done on question one.
    if (t.repair) continue;
    const completed = history.filter((d) => d.extra).length;
    const available = (t.freshCount ?? Infinity) - Number(pending);
    for (let i = completed; i < training.extra && i - completed < available; i++) {
      const baseline = Math.max(5, Math.ceil(t.minutes / 2));
      const after = pending || i > completed;
      extra.push({ ...u, extra: true, review: false, tier: "提分", depth: i ? "限时综合自检" : "迁移自检",
        reason: i ? "换题限时完成，记录未完成步骤" : "换题并说明条件变化是否影响方法；同类练习不等于迁移通过",
        finish: "独立提交另一题，核对条件和结果", baseline, minutes: Math.ceil(baseline * calibration.factor),
        focus: undefined, bridge: undefined, prep: 0, before: after ? [t.id] : [], blocked: !!t.missing });
    }
  }
  queue.sort((a, b) => b.priority - a.priority || a.page - b.page);
  const ends = new Map();
  const graph = topics.map((t) => t.needed?.some((id) => !byId.has(id)) ? { ...t, missing: true } : t);
  const ordered = orderTopics(graph, queue);
  const coreMinutes = ordered.filter((u) => !u.blocked && (u.review || required.has(u.topic)))
    .reduce((n, u) => n + u.minutes + 5, 0);
  const scheduledMocks = topics.some((t) => t.canPractice) && (ordered.some((u) => !u.blocked) || !queue.length);
  const mock = reserveMocks(days, tasks, conf, goal, capacity, done,
    scheduledMocks ? Math.max(60, coreMinutes, ordered.find((u) => !u.blocked)?.minutes || 0) : Infinity);
  if (mock.wanted > mock.completed && !scheduledMocks) mock.reason = "暂无可执行的练习路线，先核对题源或必要前置";
  remaining -= mock.used;
  // Interleave depth with breadth instead of letting a long list squeeze out every extra.
  const followUps = Map.groupBy(extra, (u) => u.topic);
  const work = ordered.flatMap((u) => {
    const follow = followUps.get(u.topic) || [];
    followUps.delete(u.topic);
    return [u, ...follow];
  });
  for (const u of [...work, ...Array.from(followUps.values()).flat()]) {
    if (u.repair && !u.repair.available) {
      deferred.push({ ...u, why: "模考错步暂无可核验的未见题，请补充资料；重练不能替代验证" });
      continue;
    }
    if (u.blocked || u.before.some((k) => !ends.has(k))) {
      deferred.push({
        ...u,
        why: u.blocked
          ? u.blockReason || "前置关系缺失或形成循环，请到考点地图调整"
          : "必要前置未能排入",
      });
      continue;
    }
    if (u.before.length) {
      u.locked = true;
      u.waitFor = u.before.map((id) => byId.get(id)?.name).filter(Boolean).join("、");
    }
    const earliest = Math.max(u.ready, ...u.before.map((k) => ends.get(k)));
    if (u.ready >= conf.exam) {
      deferred.push({ ...u, why: "复测在考试之后，延迟验证未完成" });
      continue;
    }
    let placed = false;
    if (remaining >= u.minutes)
      for (const day of days) {
        if (day.left < u.minutes) continue;
        for (const slot of day.slots) {
          const begin = Math.max(slot.start, ceilMinute(earliest));
          const pause = day.focused && day.focused + u.minutes > 50 ? 5 : 0;
          const cost = u.minutes + pause;
          if (
            begin + cost * MINUTE > slot.end ||
            cost > day.left ||
            cost > remaining
          )
            continue;
          if (pause)
            tasks.push({
              title: "休息与机动",
              minutes: pause,
              start: begin,
              end: begin + pause * MINUTE,
              rest: true,
            });
          const start = begin + pause * MINUTE,
            end = start + u.minutes * MINUTE;
          tasks.push({ ...u, start, end });
          ends.set(u.topic, end);
          // A future review can leave usable time earlier in this same slot.
          if (begin > slot.start)
            day.slots.splice(day.slots.indexOf(slot), 0, {
              start: slot.start,
              end: begin,
            });
          slot.start = end;
          day.left -= cost;
          remaining -= cost;
          day.focused = (pause ? 0 : day.focused) + u.minutes;
          placed = true;
          break;
        }
        if (placed) break;
      }
    if (!placed)
      deferred.push({
        ...u,
        why: !conf.budget
          ? "剩余预算为零"
          : remaining < u.minutes
            ? "剩余分钟不足以做完整个任务"
            : "考前可用时段不足或与其他课程冲突",
      });
  }
  tasks.sort((a, b) => a.start - b.start);
  const rationale = [
    capacity <= 90 ? "可用时间不超过 90 分钟，只排基础与单次练习，综合题先练步骤分。"
      : goal >= 85 ? "先做综合整题，再安排换题自检；题型和变式需以实际题库为准。"
      : goal >= 75 ? "整题验算优先，时间充足时加练有明确历史分值的重点。"
      : "优先基础题和必要前置，综合题先争取关键步骤分。",
    !topics.some((t) => t.canPractice) ? "没有可核验题源，提高目标也不会自动生成练习。"
      : topics.some((t) => t.freshCount === 0) ? "部分考点未见题已用完，重练不能作为独立通过证据。"
      : !tasks.some((t) => t.extra) ? "本轮不加练：需同时满足目标、题源、前置与连续时段要求。" : "",
  ].join("");
  return {
    tasks,
    deferred,
    used: conf.budget - remaining,
    remaining,
    created: now,
    strategy: { target, coverage: evidence.coverage(tasks), capacity, calibration, mock, rationale, skipped,
      practiceCount: tasks.reduce((n, t) => n + (t.practiceCount || 0), 0) },
    config: conf,
  };
}

export function replan(c, topics, occupied, now = Date.now(), shared = null) {
  if (!c.exam) return;
  const version = (c.plan?.version || 0) + 1;
  const {active, omitted, evidence} = examBasis(c, topics);
  const selected = c.exam.focus ? focusTopics(c, active, omitted) : active;
  const holes = pendingRepairs(c);
  const inventory = selected.map((t) => {
    const relevant = holes.filter(x => x.page === t.page || t.refs?.some(r => r.id === x.page));
    const repair = relevant.find(x => x.available) || relevant[0];
    if (repair) return { ...t, repair, page: repair.page, state: "需补习", due: now, canPractice: repair.available,
      reminder: repair.whole ? "模考失分 · 未定位错步，独立完成完整新题" : `模考失分 · ${repair.field} · ${repair.full ? "错步已通过，独立完成完整新题" : "先补错步，再做完整新题"}` };
    if (!t.canPractice || !c.pages?.[t.page] || !c.history) return t;
    const lesson = availableLesson(c, c.pages[t.page]);
    return { ...t, freshCount: lesson ? unseenKeys(c, lesson).size : 0 };
  });
  // Keep all actual minutes, even when the source is withdrawn or the
  // student reopens an exposed paper. Only current reports fill exam slots.
  const credited = new Set((c.mockLog?.length ? mockHistory(c) : []).filter(x => !x.review && x.mode !== 'weak')
    .map(x => c.mockLog[x.index].id).filter(Boolean));
  const done = (c.completed || []).map(d =>
    d.mock && (c.mockLog || d.mode) && !credited.has(d.source) ? { ...d, timeOnly: true } : d);
  c.plan = {
    ...schedule(inventory, c.exam, now, occupied, done, shared, [], evidence),
    version,
  };
}
export function planCourses(courses, daily, now = Date.now()) {
  const occupied = [];
  const shared =
    daily === null
      ? null
      : {
          daily: integer(daily, 1, 1440),
          done: courses.flatMap(({ course }) => course.completed || []),
        };
  const active = courses
    .filter(({ course }) => course.exam?.exam > now)
    .sort(
      (a, b) =>
        a.course.exam.exam - b.course.exam.exam ||
        a.course.id.localeCompare(b.course.id),
    );
  for (const { course, topics } of active) {
    replan(course, topics, occupied, now, shared);
    occupied.push(...course.plan.tasks);
  }
}
export function finishTask(c, topic, now = Date.now(), actualMinutes) {
  const task = c.plan?.tasks.find((x) => x.topic === topic);
  if (
    !task || task.rest || task.locked || task.repair ||
    task.ready > now ||
    c.exam.exam <= now ||
    c.completed?.some((x) => x.topic === topic && x.plan === c.plan.version)
  )
    return false;
  const minutes =
    actualMinutes === undefined
      ? task.minutes
      : integer(actualMinutes, 1, 1440);
  c.completed ??= [];
  c.completed.push({
    topic,
    source: task.source,
    title: task.title,
    at: now,
    minutes,
    ...(task.extra ? { extra: true } : {}),
    baseline: task.baseline,
    estimated: task.minutes,
    measured: actualMinutes !== undefined,
    plan: c.plan.version,
  });
  c.exam.budget = Math.max(0, c.exam.budget - minutes);
  return true;
}

// An early attempt costs time even though it cannot complete a scheduled task.
export function recordAttemptTime(c, topic, now, actualMinutes) {
  if (!c.plan || !c.exam || c.exam.exam <= now || !topic) return false;
  const task = c.plan.tasks.find(t => t.topic === topic && !t.rest)
    ?? c.plan.deferred?.find(t => t.topic === topic);
  const minutes = integer(actualMinutes, 1, 1440);
  (c.completed ??= []).push({ topic, title: task?.title || "计划外练习", source: task?.source,
    at: now, minutes, plan: c.plan.version, attemptOnly: true });
  c.exam.budget = Math.max(0, c.exam.budget - minutes);
  return true;
}
