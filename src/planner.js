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
function unit(t, goal, now) {
  const review = t.due !== null && t.due !== undefined;
  const prep = !review && t.hint && !t.focus ? 5 : 0;
  const minutes = review ? Math.min(15, t.minutes) : t.minutes + (t.bridge?.minutes || 0);
  const mastery =
    t.state === "已复测"
      ? 0.15
      : t.state === "需补习"
        ? 1
        : t.state === "待复测"
          ? 0.5
          : 0.72;
  const weight = { S: 1, A: 0.82, B: 0.55, C: 0.25 }[t.rank] || 0.5;
  const reachable = t.abilities.includes("综合") && goal < 75 ? 0.6 : 1;
  const gain = (weight * mastery * reachable + (prep ? 0.12 : 0)) / minutes;
  return {
    ...(t.focus?{focus:t.focus}:{}),
    topic: t.id,
    bridge: review ? undefined : t.bridge,
    blockReason: t.blockReason,
    source: t.source,
    page: t.page,
    title: t.name,
    rank: t.rank,
    minutes,
    prep,
    review,
    ready: t.due || now,
    priority: (review && t.due <= now ? 1 : 0) + gain*(t.bonus||1),
    reason: review ? t.reminder : t.reason + (prep ? " · 先补 5 分钟基础" : ""),
    finish: t.canPractice ? "完成一道题并核对结果" : "读完原文并复述要点",
    canPractice: t.canPractice,
  };
}
export function schedule(
  topics,
  conf,
  now = Date.now(),
  occupied = [],
  done = [],
  shared = null,
) {
  const tasks = [],
    deferred = [];
  const days = availability(conf, now, occupied, done, shared);
  let remaining = conf.budget;
  const queue = topics
    .filter(
      (t) =>
        t.state !== "已复测" &&
        (!done.some((d) => d.topic === t.id && d.source === t.source) ||
          t.due != null),
    )
    .map((t) => unit(t, conf.goal, now))
    .sort((a, b) => b.priority - a.priority || a.page - b.page);
  const names = new Map(topics.map(t=>[t.id,t.name]));
  const ends = new Map();
  for (const u of orderTopics(topics, queue)) {
    if (u.blocked || u.before.some((k) => !ends.has(k))) {
      deferred.push({
        ...u,
        why: u.blocked
          ? u.blockReason || "前置关系缺失或形成循环，请到考点地图调整"
          : "必要前置未能排入 · " + u.before.filter(k=>!ends.has(k)).map(k=>names.get(k)).join("、"),
      });
      continue;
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
  return {
    tasks,
    deferred,
    used: conf.budget - remaining,
    remaining,
    created: now,
    config: conf,
  };
}

export function replan(c, topics, occupied, now = Date.now(), shared = null) {
  if (!c.exam) return;
  const version = (c.plan?.version || 0) + 1;
  c.plan = {
    ...schedule(c.exam.focus?focusTopics(c,topics):topics, c.exam, now, occupied, c.completed || [], shared),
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
    !task ||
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
    estimated: task.minutes,
    measured: actualMinutes !== undefined,
    plan: c.plan.version,
  });
  c.exam.budget = Math.max(0, c.exam.budget - minutes);
  return true;
}
