// A single course has one route. The secondary links keep every original tool reachable.
const studyLevels = {
  zero: "没听过课，从零开始",
  rusty: "有印象，不会独立做题",
  review: "已学过，查漏补缺",
};
function levelOptions(level) {
  return Object.entries(studyLevels)
    .map(
      ([id, label]) =>
        `<option value="${id}" ${id === level ? "selected" : ""}>${label}</option>`,
    )
    .join("");
}
function navigation() {
  const group =
    {
      scope: "guide",
      plan: "guide",
      map: "guide",
      reader: "classroom",
      tutor: "classroom",
      learn: "classroom",
      history: "radar",
    }[tab] || tab;
  const links = [
    ["guide", "今日学习"],
    ["classroom", "学习课堂"],
    ["lab", "练习考试"],
    ["radar", "我的盲区"],
    ["sprint", "考前冲刺"],
  ];
  return `<nav aria-label="学习导航">${links.map(([key, label]) => btn(label, key, "", group === key ? "selected" : "link")).join("")}</nav>`;
}
function toolLinks() {
  return `<div class="tool-links"><strong>课程工具</strong>
    ${[
      ["scope", "资料与范围"],
      ["guide", "课程导读"],
      ["plan", "突击计划"],
      ["map", "考点地图"],
      ["reader", "整章复习"],
      ["tutor", "速成教材"],
      ["learn", "速成课堂"],
      ["lab", "独立挑战"],
      ["radar", "盲区复习"],
      ["history", "练习记录"],
    ]
      .map(([id, label]) => btn(label, id, "", "link"))
      .join("")}</div>`;
}
function intakeForm(conf) {
  const edit = !!conf;
  return `<section class="setup"><small>${edit ? "考试设置" : "02 / 你的冲刺目标"}</small>
    ${edit ? "" : "<h3>什么时候考试？</h3><p>填好考试时间，确认范围后直接开始第一项。还没定日期也可以先学。</p>"}
    <div class="pair">
      <label>考试时间<input name="deadline" type="datetime-local" value="${edit ? inputDate(conf.exam) : ""}"></label>
      <label>卷面目标（百分制）<input name="target" type="number" min="1" max="100" value="${conf?.goal ?? 60}"></label>
      <label>目前基础<select name="level">${levelOptions(conf?.level || "zero")}</select></label>
      <label>每天可以学多久（分钟）<input name="limit" type="number" min="1" max="1440" value="${conf?.daily ?? 300}"></label>
    </div>
    <details class="timing"><summary>调整总时长和学习时段</summary>
      <div class="pair"><label>总分钟上限<input name="total" type="number" min="1" max="100000" value="${conf?.autoBudget ? "" : (conf?.budget ?? "")}" placeholder="按剩余天数估算"></label>
      <label>每天开始<input type="time" name="from" value="${timeInput(conf?.start ?? 480)}"></label>
      <label>每天结束<input type="time" name="until" value="${timeInput(conf?.end ?? 1380)}"></label></div>
    </details><p class="time-preview" aria-live="polite"></p>
    ${edit ? "<small>清空考试时间可暂不排课。总评、模考和多课共享时间可在突击计划中设置。</small>" : ""}</section>`;
}
function intakeConfig(form) {
  const f = new FormData();
  for (const field of form.querySelectorAll(".setup [name]"))
    f.set(field.name, field.value);
  if (!f.get("deadline")) return false;
  const exam = new Date(f.get("deadline")).getTime(),
    daily = +f.get("limit");
  if (!daily || !+f.get("target"))
    throw Error("请填写目标分和每天能用的分钟数。");
  if (
    !Number.isFinite(exam) ||
    exam <= Date.now() ||
    exam > Date.now() + 366 * 86400000
  )
    throw Error("请选择未来一年内的考试时间。");
  const now = Date.now();
  const start = asMinutes(f.get("from")),
    end = asMinutes(f.get("until"));
  if (!f.get("from") || !f.get("until") || start >= end)
    throw Error("请检查每天的学习时段，结束时间应晚于开始时间。");
  const days = Math.ceil((exam - now) / 86400000);
  const budget = f.get("total")
    ? +f.get("total")
    : Math.min(100000, days * daily, Math.ceil((exam - now) / 60000));
  return {
    exam,
    goal: +f.get("target"),
    daily,
    start,
    end,
    level: f.get("level"),
    autoBudget: !f.get("total"),
    focus: true,
    mockMinutes: 0,
    budget,
  };
}
function previewTiming() {
  const note = $(".time-preview");
  if (!note) return;
  try {
    const form = note.closest("form");
    // A short overnight sprint may end before the first daytime slot.
    // Keep the suggestion visible and never overwrite user-selected hours.
    if (form.id === "upload" && !form.querySelector(".timing").dataset.edited) {
      const until =
        new Date(form.elements.deadline.value).getTime() - Date.now();
      const immediate = until > 0 && until <= 6 * 3600000;
      form.elements.from.value = immediate ? "00:00" : "08:00";
      form.elements.until.value = immediate ? "23:59" : "23:00";
    }
    const config = intakeConfig(form);
    if (config) {
      const from = new Date();
      from.setHours(Math.floor(config.start / 60), config.start % 60, 0, 0);
      const until = new Date();
      until.setHours(Math.floor(config.end / 60), config.end % 60, 0, 0);
      if (until <= Date.now()) from.setDate(from.getDate() + 1);
      if (from.getTime() >= config.exam) {
        note.textContent =
          "当前学习时段在考试前没有空档。请展开「调整总时长和学习时段」，改为现在可以学习的时段。";
        return;
      }
    }
    note.textContent = config
      ? `${config.start === 0 && config.end === 1439 ? "从现在排到考试前。" : ""}每天 ${config.daily} 分钟 · 总计最多 ${config.budget} 分钟。按可用时段排课，休息计入预算。`
      : "暂不排课 · 随时可在突击计划中补填";
  } catch (err) {
    note.textContent = err.message;
  }
}
function scopeSummary() {
  const groups = Map.groupBy(c.pages, (p) =>
    p.unverified
      ? "待校对"
      : p.reason?.includes("确认")
        ? "需核对"
        : p.ch == null
          ? "未标章号"
          : "第 " + p.ch + " 章",
  );
  const expanded = c.pages.length <= 16;
  return [...groups]
    .map(
      ([key, pages], i) => `<section class="chapter-group">
    <div class="row"><label><input type="checkbox" data-chapter="${i}" ${pages.every((p) => p.unverified) ? "disabled" : ""}>${key} <small class="chapter-n"></small></label>
    <button type="button" class="link" data-expand="${i}" aria-expanded="${expanded}">${expanded ? "收起" : "查看"}明细</button></div>
    <div class="parts" ${!expanded ? "hidden" : ""}>${pages.map(scopePart).join("")}</div></section>`,
    )
    .join("");
}
function countChapters() {
  for (const section of document.querySelectorAll(".chapter-group")) {
    const toggle = section.querySelector("[data-chapter]");
    const boxes = section.querySelectorAll("[name=ids]:enabled");
    const n = section.querySelectorAll("[name=ids]:enabled:checked").length;
    toggle.checked = n > 0 && n === boxes.length;
    toggle.indeterminate = n > 0 && n !== boxes.length;
    section.querySelector(".chapter-n").textContent = boxes.length
      ? `已选 ${n} / ${boxes.length} 段`
      : `${section.querySelectorAll("[name=ids]").length} 段未校对，不参与排课`;
  }
}
function todayRoute() {
  const { exam, plan } = c;
  if (!plan) return "";
  const mins = Math.ceil((exam.exam - Date.now()) / 60000);
  const left =
    mins <= 0
      ? "考试时间已过"
      : mins < 60
        ? "剩 " + mins + " 分钟"
        : `距考试 ${Math.floor(mins / 60)} 小时 ${mins % 60} 分`;
  const today = plan.tasks.filter(
    (t) => new Date(t.start).toDateString() === new Date().toDateString(),
  );
  const lines = plan.tasks.filter((t) => !t.rest || t.mock).slice(0, 4);
  const strategy = plan.strategy;
  const unverified = strategy.coverage?.topics;
  const spare = plan.remaining;
  const references = strategy.skipped?.filter((t) => t.referenceOnly).length;
  return `<section class="box route-list">
    <div class="row"><div><small>${left} · 今日安排 ${today.reduce((n, t) => n + t.minutes, 0)} 分钟</small><h2>接下来的安排</h2></div>${btn("完整计划与调整", "plan", "", "ghost")}</div>
    ${lines.map((t, i) => `<div class="route-line"><span>${i + 1}</span><div><b>${h(t.title || "限时模考")}</b><small>${when(t.start)} · ${t.locked ? "完成前置后解锁" : h(t.finish || "按时交卷")}</small></div><b>${t.minutes} 分钟</b></div>`).join("")}
    <p>已排 ${plan.used} / ${exam.budget} 分钟 · 可练新题 ${strategy.practiceCount} 题次 · 延期 ${plan.deferred.length} 项</p>
    ${spare ? `<p class="explain">还有 ${spare} 分钟未排。${strategy.capacity < exam.budget ? "考试前可用时段或每日上限不足，检查时间设置。" : plan.deferred.length ? "部分任务无法完整放入。" + h(plan.deferred[0].why) + "。" : "当前任务和可用题源有限，余量留给补习或复测。可追加非预留例题和解析。"} 不表示已掌握。</p>` : ""}
    ${references ? `<p>已略过 ${references} 项疑似课务或标题，原文仍可查阅。${btn("核对", "scope", "", "link")}</p>` : ""}
    ${unverified?.unverified ? `<small>仍有 ${unverified.unverified} 个考点未独立验证。</small>` : ""}
    ${mins > 0 && (mins <= 90 || exam.budget <= 90) ? btn("时间紧，打开考前冲刺", "sprint", "", "ghost") : ""}
    </section>`;
}
function stepper(stage) {
  const steps = ["资料与目标", "确认范围", "开始学习"];
  return (
    '<ol class="setupSteps">' +
    steps
      .map(
        (name, k) =>
          `<li class="${k === stage ? "here" : k < stage ? "past" : ""}"><b>${k < stage ? "✓" : k + 1}</b>${name}</li>`,
      )
      .join("") +
    "</ol>"
  );
}
function lessonTask() {
  return c.plan?.tasks.find(
    (t) => !t.rest && !t.locked && t.page === c.active && t.ready <= Date.now(),
  );
}
function entryPanel(l) {
  const w = l.warmup,
    task = lessonTask();
  const extra = task?.focus?.pages
    .filter(
      (x) => x.id !== c.active && ["先补概念", "前置符号"].includes(x.kind),
    )
    .map((x) => c.pages[x.id])
    .filter((p) => p?.on && !p.unverified && !p.hidePreview)
    .map((p) => `<p>${h(p.text.slice(0, 200))}</p>${ref(p)}`)
    .join("");
  const before = task?.bridge ? bridgeNote(task) : extra;
  if (l.resume || l.guided || (!before && !w)) return "";
  return `<section class="entry" id="entry" aria-live="polite">
    <small>${w?.passed ? "基础自检通过 · 不计独立成绩" : "先补一步 · " + (task?.prep || task?.bridge?.minutes || 5) + " 分钟内"}</small>
    ${before || ""}
    ${w?.explanation ? `<p><strong>${w.passed ? "对了。" : "这里容易弄反。"}</strong>${h(w.explanation)}</p>` : ""}
    ${
      !w
        ? ""
        : w.passed
          ? `<p>现在看一个完整例子，注意每一步用了什么条件。</p>${btn("看示范 →", "showExample")}`
          : `<p>${h(w.before)}</p>${w.support ? `<p>${h(w.support)}</p>` : ""}
      <h3>${w.misses ? "再想一步：" : ""}${h(w.question)}</h3>
      <div class="row">${w.choices.map((v, i) => btn(v, "entry", i, "ghost")).join("")}</div>
      <small>这是热身，不计分。卡住时可以直接看下面的示范。</small>`
    }
    ${coachCue(l)}
    </section>`;
}
function nextPlannedControl() {
  const task = nextTask();
  if (!task) return btn("查看下一步 →", "guide");
  if (task.repair) return scheduledReview(task);
  if (task.review && !repeatTask(task)) return scheduledReview(task);
  if (task.extra || repeatTask(task))
    return btn(repeatTask(task) ? "重练旧题" : "换题练习", "train", task.page);
  return btn("继续：" + task.title + " →", "startTask", task.page);
}
function readingExit(l) {
  const t = lessonTask();
  if (!t || t.canPractice || t.repair || l.resume || l.stage !== "lesson")
    return "";
  return `<form id="readDone" class="entry">
    <h3>合上资料，用自己的话说一遍</h3><p>它解决什么问题？成立需要什么条件？先说第一步，再对照讲义。这里只记阅读，不算独立通过。用时留空按打开到提交计算，含离开时间。</p>
    <div class="row"><label>实际用时（分钟）<input type="number" min="1" max="1440" name="actual" placeholder="自动计时"></label>
    <button>已复述，继续下一项 →</button></div></form>`;
}
function resultAction(l) {
  if (!c.plan) return "";
  const { errors, independent } = l.result;
  let action, lead;
  if (errors.length && l.method !== "recall") {
    lead =
      "先修正「" +
      errors[0].name +
      "」。" +
      (errors.length > 1 ? "其余步骤留到重做时核对。" : "再换一道没做过的题。");
    action = btn("从首错开始补习 →", "remedy");
  } else if (
    !independent &&
    l.freshCount &&
    l.method !== "recall" &&
    c.exam.budget > 0 &&
    c.exam.exam > Date.now()
  ) {
    lead = "这次还不能算独立通过。换一题，不看提示试试。";
    action = btn("独立换题 →", "next");
  } else {
    lead = independent
      ? "已记录独立作答，下一项按最新计划安排。"
      : l.method === "recall"
        ? "这次只核对原词，不作解题能力证明。"
        : "暂不能继续独立验证，请查看题源和时间安排。";
    action = nextPlannedControl();
  }
  return `<div class="route-action"><span>${h(lead)}</span>${action}</div>${coachCue(l)}`;
}
function dockLesson(l) {
  if (!c.exam?.level || l.stage !== "lesson") return "";
  if (l.resume && !l.remedy)
    return `<div class="route-action">已保留答题草稿。${btn("返回原题 →", "practice")}</div>`;
  if (l.remedy || !l.example || l.method === "recall") return "";
  const guided = l.guided;
  if (guided) return "";
  if (l.foundation && l.example.fields.length > 1 && c.exam.level !== "review")
    return `<div class="route-action">看完示范，试着只做第一步。${btn("开始带做 →", "guided:start")}</div>`;
  return `<div class="route-action">跟做不计入独立成绩。${btn(l.freshCount ? "合上例题，独立试试 →" : "重练旧题", "practice")}</div>`;
}
async function journeyAction(a, id) {
  if (a === "classroom") {
    if (c.practicing) return tab === "learn" ? undefined : load(c.id);
    if (c.lesson?.stage === "paused") return load(c.id);
    if (c.lesson) return show("learn");
    if (!c.groups?.length) return show("scope");
    if (c.plan && !nextTask()) return show("guide");
    const task = nextTask();
    if (task?.repair || task?.review) return show("plan");
    if (task?.extra || repeatTask(task))
      return action("train", { id: task.page });
    const page =
      task?.page ??
      firstUnit(
        c.topics.filter(
          (t) => c.basis?.rows[t.id]?.teacher?.status !== "明确不考",
        ),
      )?.page;
    if (page == null) return show("map");
    return action("open", { id: page, restart: true });
  }
  if (a === "entry") {
    await action("warmup", { index: c.lesson.warmup.index, choice: id });
    $("#entry")?.scrollIntoView({ block: "center" });
  }
  if (a === "showExample") $("#worked")?.scrollIntoView({ block: "start" });
}
function lessonNav() {
  return `<div class="class-links">${btn("讲义与做题", "classroom", "", "link")}${btn("整章复习", "reader", "", "link")}${btn("速成教材", "tutor", "", "link")}${btn("考点地图", "map", "", "link")}</div>`;
}
function lessonSteps(l) {
  if (!c.exam?.level && !l.planned) return "";
  const simple =
    l.recall || l.method === "recall" || (l.stage === "lesson" && !l.example);
  const steps = simple
    ? ["阅读原文", "合上复述"]
    : ["打基础", "跟着做", "独立做", "核对与补习"];
  const current = simple
    ? Number(l.stage !== "lesson")
    : l.remedy || l.stage === "result"
      ? 3
      : l.stage === "practice" || l.resume
        ? 2
        : l.guided || l.warmup?.passed
          ? 1
          : 0;
  return (
    '<ol class="lesson-steps" aria-label="本节进度">' +
    steps
      .map(
        (text, i) =>
          "<li" +
          (i === current ? ' aria-current="step"' : "") +
          ">" +
          text +
          "</li>",
      )
      .join("") +
    "</ol>"
  );
}
function firstCorrection(errors) {
  if (!errors.length) return "";
  const field = (e) =>
    `<h3>${h(e.name)}：${h(e.given)} → ${h(e.answer)}</h3><p>${h(e.help)}</p>`;
  const rest = errors.slice(1).map(field).join("");
  return (
    `<strong class="mistake">先看第一处：${h(errors[0].name)}</strong>${field(errors[0])}` +
    (rest && c.exam?.level
      ? "<details><summary>其余 " +
        (errors.length - 1) +
        " 处，订正后再核对</summary>" +
        rest +
        "</details>"
      : rest)
  );
}
function suggestedQuestion(l) {
  if (!c.exam?.level) return "";
  const cue =
    l.result?.errors?.length || l.remedy
      ? "请只讲第一处错误。用更简单的同类例子演示这一小步，然后问我一个检查问题。"
      : l.guided?.errors
        ? "这一步我做错了。能不能只讲这一小步需要的条件，用一个小例子让我再试？"
        : l.warmup?.misses && !l.warmup.passed
          ? "我没过基础自检。请先用生活例子解释必要概念，再给我一道简单判断题。"
          : "";
  if (!cue) return "";
  const topic =
    l.warmup?.question && !l.warmup.passed
      ? l.warmup.question
      : l.remedy?.field;
  return topic ? ("卡住的地方：" + topic + "。" + cue).slice(0, 500) : cue;
}
function coachCue(l) {
  if (!suggestedQuestion(l)) return "";
  return `<div class="cue">${btn("换个讲法", "simplify", "", "link")}
    ${list.ai ? btn("请 AI 老师讲这一步", "askStep", "", "link") : ""}</div>`;
}
async function stepHelp(button) {
  const panel = $("#coach");
  panel.open = true;
  if (button.dataset.act === "simplify") {
    await coachAction("simple");
  } else {
    const field = $("#coachQuery");
    // Do not replace a question the student has already started composing.
    if (!field.value.trim()) field.value = suggestedQuestion(c.lesson);
    field.focus();
    field.scrollIntoView({ block: "center" });
  }
}
function compactSettings() {
  const conf = c.intake;
  if (!conf) return "";
  return `<details class="review-settings" ${conf.exam <= Date.now() ? "open" : ""}>
    <summary>核对或修改考试设置 <span>${when(conf.exam)} · 目标 ${conf.goal} 分 · 每天 ${conf.daily} 分钟</span></summary>
    ${intakeForm(conf)}</details>`;
}
