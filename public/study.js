const fmtDay = (ms) =>
  new Date(ms).toLocaleDateString("zh-CN", {
    month: "long",
    day: "numeric",
    weekday: "short",
  });
const fmtTime = (ms) => new Date(ms).toTimeString().slice(0, 5);
const when = (ms) => fmtDay(ms) + " " + fmtTime(ms);
const inputDate = (ms) =>
  new Date(ms - new Date(ms).getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
const timeInput = (m) =>
  String(Math.floor(m / 60)).padStart(2, "0") +
  ":" +
  String(m % 60).padStart(2, "0");
const asMinutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
function stats() {
  const ts = c.topics;
  return {
    all: ts.length,
    done: ts.filter((t) => t.passed).length,
    due: ts.filter((t) => t.due && t.due <= Date.now()).length,
  };
}
function shortcuts() {
  const { all, done, due } = stats();
  return `<section class="destinations">
    <button data-act="map"><span>考点地图</span><b>${all} 个考点</b><em>按资料来源和能力查找 →</em></button>
    <button data-act="plan"><span>突击计划</span><b>${c.plan ? c.plan.used + " 分钟已安排" : "还剩多少时间？"}</b><em>${c.exam ? "调整预算与考试时间" : "按考试时间安排任务"} →</em></button>
    <button data-act="radar"><span>盲区复习</span><b>${due} 项待练</b><em>${done} 个考点曾独立答对 →</em></button>
  </section>`;
}
function nextTask() {
  if (c.exam?.exam <= Date.now()) return null;
  return c.plan?.tasks.find((x) => !x.rest && !x.locked && x.ready <= Date.now());
}
function nextStep(inPlan = false) {
  const { plan, exam, lesson, topics } = c;
  const now = Date.now();
  const { done, all } = stats();
  const target = plan?.strategy?.target;
  function card(title, note, control) {
    return `<section class="hero course-intro"><div><small>${plan ? "突击计划 · 剩余 " + exam.budget + " 分钟" : "课程导读 · " + c.groups.length + " 组资料"}</small>
      <h2>${h(title)}</h2><p>${h(note)}</p>${control}
      ${exam ? `<p class="target-note">${when(exam.exam)} 考试 · ${target?.required == null ? "卷面目标待核对" : `卷面目标 ${target.required} 分`} · ${target?.reachable === false ? "目标不可达" : "按独立换题和复测查缺补漏，非预测分"}</p>` : ""}
      </div><div class="course-score"><strong>${done}<span> / ${all}</span></strong><em>曾独立答对的考点</em></div></section>`;
  }
  if (lesson && lesson.stage !== "result" && (!plan || lesson.stage === "paused" || lesson.resume || lessonTask()))
    return card(`继续「${lesson.concept}」`, "上次的学习位置已保留。", btn("继续上次学习 →", "learn"));
  const task = nextTask();
  if (plan && !task) {
    const edit = inPlan ? '<a href="#schedule">调整计划参数 ↓</a>' : btn("核对复习路线", "plan");
    if (exam.exam <= now) return card("考试时间已过", "请更新考试时间后重排。", edit);
    if (!exam.budget) return card("可用时间为零", "已保留完成记录。补充剩余分钟后可重排。", edit);
    const mock = plan.tasks.find(t => t.mock);
    if (mock) return card("准备限时模考", `计划 ${when(mock.start)} 开始 · 预留 ${mock.minutes} 分钟`, btn("进入模考", "lab"));
    const waiting = plan.tasks.filter(t => !t.rest && !t.locked && t.ready > now).sort((a,b) => a.ready - b.ready)[0];
    if (waiting) return card("等待复测", `${waiting.title} · ${when(waiting.ready)} 后可开始`, btn("查看盲区", "radar", "", "ghost"));
    if (plan.tasks.some(t => t.locked)) return card("任务尚未解锁", "请核对必要前置和延期原因。", edit);
    if (plan.deferred.length) return card("当前没有可立即开始的计划任务", "请核对延期原因、剩余预算和每天可用时段。", edit);
    if(plan.strategy?.skipped?.some(t=>t.referenceOnly) && !c.completed?.length && !done)
      return card("暂无可排的学习内容", "选中的资料可能是标题或课程安排。请补充正文或指定重点，不代表已经掌握。", btn("核对资料与范围", "scope"));
    return card("本轮任务已完成", "可以到盲区复习查看后续安排。", btn("查看盲区", "radar"));
  }
  const status = t => c.basis?.rows[t.id]?.teacher?.status;
  const top = task ? topics.find(t => t.id === task.topic) : firstUnit(topics
    .filter(t => status(t) !== "明确不考")
    .sort((a,b) => Number(status(b) === "明确重点") - Number(status(a) === "明确重点")));
  if (!top) return card("暂无应考考点", "请核对范围与老师清单。", btn("查看考点地图", "map"));
  const control = top.missing ? btn("核对缺少的前置", "map")
    : repeatTask(task) ? btn("重练旧题", "train", task.page)
    : task?.extra ? btn("换题练习", "train", task.page)
    : task?.review ? scheduledReview(task)
    : btn(task ? "开始任务 →" : "开始第一节 →", "startTask", task?.page ?? top.page);
  const purpose = !task || !exam?.level ? task?.reason||top.reason : task.review || task.extra ?
    task.reason : !task.canPractice ? "读完原文，合上资料复述要点" :
    task.prep ? `先用 ${task.prep} 分钟补基础，再看示范、独立做题` : "先看示范，再合上讲义独立做题";
  return card(`从「${top.name}」开始`, `${purpose} · 预计 ${task?.minutes || top.minutes} 分钟`, control);
}
function bridgeNote(t) {
  return t.bridge ? `<p>补课 ${t.bridge.minutes} 分钟 · ${h(t.bridge.text)}</p>${ref(c.pages[t.bridge.page])}` : "";
}
function repeatTask(t) {
  return t?.canPractice && t.practiceCount === 0 && !t.repair;
}
function scheduledReview(task) {
  if (task.repair) return btn(task.repair.full || task.repair.whole ? "独立完成完整新题" : "补习模考错步", "lab:repair", task.page);
  if (task.ready>Date.now()) return "<em>"+when(task.ready)+" 后复测</em>";
  const t=c.topics.find(item=>item.id===task.topic);
  return Number.isInteger(t?.repairPage) ? btn("按错步补习","repairTopic",t.repairPage) : btn("换题复测","train",task.page);
}
function starter(t, name = "开始学习") {
  if (t.missing) return "<em>请先补齐必要前置</em>";
  return btn(name, "startTask", t.page);
}
function rankBadge(t) {
  return `<span class="tier tier-${t.rank}">${t.rank}</span>`;
}
function paperView() {
  if (!c.papers?.length) return "";
  const byId = new Map(c.topics.map(t => [t.id,t]));
  const targets = q => (q.targets || []).map(id => byId.get(id)).filter(Boolean);
  function practiceLinks(q) {
    const ts = targets(q);
    if (!ts.length) return "<em>训练方法待核对</em>";
    return ts
      .map(
        (t) =>
          `<div class="row paper-target" data-training="${t.id}"><span>${h(t.name)} · ${t.abilities.join(" / ")}</span>${starter(t, t.canPractice ? "练习同类题" : "阅读材料")}</div>`,
      )
      .join("");
  }
  return `<details class="paper-list"><summary>试卷分析 · ${c.papers.length} 套</summary>
  <p>只汇总已纳入、可核验的段落。综合题有总分时只计一次，未知分值不参与合计。</p>
  ${c.papers
    .map(
      (
        paper,
      ) => `<article><h3>${h(paper.name)} · ${paper.year || "年份待核对"}</h3>
    <em>已识别 ${paper.knownPoints} 分 · ${paper.unknownPoints} 题分值未知</em>
    ${paper.questions
      .map(
        (
          q,
        ) => `<details class="paper-question"><summary>${h(q.section || "")} ${q.number ? "第 " + h(q.number) + " 题" : "题号待核对"} · ${h(q.type || "题型待核对")} · ${q.points === null ? "分值待核对" : q.points + " 分"}</summary>
    <p>${h(q.stem)}</p>${q.children.map((s) => "<p>（" + h(s.number) + "）" + h(s.stem) + (s.points === null ? "" : " · " + s.points + " 分") + "</p>").join("")}
    ${practiceLinks(q)}
    ${q.refs.map((r) => ref(c.pages[r.page])).join("")}</details>`,
      )
      .join("")}</article>`,
    )
    .join("")}</details>`;
}
function mapView() {
  const ts = c.topics;
  const numbers = new Map(ts.map((t, i) => [t.id, i + 1]));
  return `<div class="box study"><small>从资料到考点</small><h2>考点地图</h2>
    <p>仅统计范围内的材料。优先级依据原文强调、来源种类和练习线索，出现次数不代表命题概率。</p>
    ${basisPanel()}
    ${paperView()}
    <details><summary>分级规则 · 第 ${c.priority.version} 版</summary>
    <p>原文强调或来源种类达到门槛时标 S。其余考点有作业、多份资料（至少一份非试卷）或达到试卷门槛时标 A。拓展和选读标 C，其余标 B。手动调整优先，选择「自动」可撤销。</p>
    <form class="row" id="priority"><label>S 级最少来源种类<input required type="number" name="roles" min="2" max="6" value="${c.priority.roles}"></label>
    <label>A 级最少试卷套数<input required type="number" name="papers" min="1" max="99" value="${c.priority.papers}"></label><button class="ghost">保存分级规则</button></form>
    <em>本课默认值为 3 类来源、1 套试卷。修改会同步更新复习计划。</em></details>
    <div class="row">${btn("导出方法手册（Markdown）", "manual", "", "ghost")}<em>包含范围内的本地方法和例题。导出后，相关在答题目记为已借助手册。</em></div>
    <details id="exchange"><summary>离线归类 · 导出与导入 JSON</summary>
    <p>展开下方考点的来源，勾选 1～100 处。仅导出匿名编号和来源类型，不含原文。填写 candidates 的 name，将 refs 分组：同名合并，异名拆分。仅保留最近 10 批，导入前可预览。</p>
    <div class="row">${btn("导出所选引用", "exportEvidence", "", "ghost")}
    <input type="file" id="evidenceFile" accept=".json">${btn("预览归类", "previewEvidence", "", "ghost")}</div>
    <div id="evidencePreview"></div></details>
    ${c.canUndoLabels ? btn("撤销上次归类", "undoEvidence", "", "ghost") : ""}
    <div class="filterbar"><input type="search" id="topicSearch" aria-label="搜索考点" placeholder="搜索考点或资料名">
    <select id="ability" aria-label="能力筛选"><option value="">全部能力</option>${["记忆", "理解", "计算", "应用", "综合"].map((a) => "<option>" + a + "</option>").join("")}</select>
    <select id="tier" aria-label="按优先级筛选"><option value="">全部优先级</option>${[..."SABC"].map((a) => "<option>" + a + "</option>").join("")}</select></div>
    <div id="topicCount" role="status">共 ${ts.length} 个考点</div>
    ${ts
      .map(
        (t, i) => `<section class="part topic" data-topic="${i}">
      <div class="row"><h3>${rankBadge(t)}${h(t.name)} <em> #${i + 1}</em></h3>${starter(t, t.canPractice ? "学习与练习" : "阅读材料")}</div>
      <p>${h(t.reason)} · ${t.abilities.join(" / ")} · ${t.minutes} 分钟</p>
      <div class="tags">${t.roles.map((x) => "<span>" + h(x) + "</span>").join("")}<span>${t.totalPapers ? "试卷 " + t.papers + " 套 / 共 " + t.totalPapers + " 套" : "暂无试卷证据"}</span><span>${t.state}</span></div>
      ${topicComparison(t)}
      ${t.needed.length ? '<p class="muted">必要前置 · ' + t.needed.map((k) => h(ts[numbers.get(k) - 1].name)).join("、") + "</p>" : ""}
      ${t.missing ? '<p class="warn">' + h(t.blockReason || "一个前置已离开当前范围，请重新设置。") + '</p>' : ""}
      ${bridgeNote(t)}
      <details><summary>核对 ${t.refs.length} 处来源与分级</summary>
        ${t.adjustments.map((x) => `<p><em>${when(x.at)} · 第 ${x.version} 版自动 ${h(x.auto)} · 人工调整 ${h(x.from || "自动")} → ${h(x.to || "自动")}</em></p>`).join("")}
        <div class="row"><label>调整优先级 <select data-rank="${t.id}"><option value="">自动 · ${t.auto}</option>${[..."SABC"].map((a) => `<option ${a === t.rank && t.reason.startsWith("手动") ? "selected" : ""}>${a}</option>`).join("")}</select></label></div>
        <form class="row prereq" data-topic-id="${t.id}"><label>必要前置编号 · ${t.manual ? "手动" : "自动建议"}<input name="required" value="${t.needed.map((k) => numbers.get(k)).join(",")}" placeholder="多个用逗号分隔，留空移除"></label><button class="ghost">更新前置</button></form>
        <p>按方法或章内标题归组。给不同资料填入相同名称可归到一起，留空恢复自动归类。</p>
        ${t.refs
          .map(
            (r) => `<div class="source"><label><input type="checkbox" name="evidence" value="${r.id}">选入 · ${r.role}</label> ${ref(c.pages[r.id])}
          <form class="row rename" data-id="${r.id}"><input name="title" maxlength="48" placeholder="手动设置考点名" value="${h(c.pages[r.id].label)}"><button class="ghost">保存归类</button></form></div>`,
          )
          .join("")}
      </details></section>`,
      )
      .join("")}
    </div>`;
}
function filterTopics() {
  const q = $("#topicSearch").value.trim().toLowerCase(),
    ability = $("#ability").value,
    rank = $("#tier").value;
  let count = 0;
  const selected = new Set();
  for (const row of document.querySelectorAll("[data-topic]")) {
    const t = c.topics[row.dataset.topic];
    row.hidden = !!(
      (rank && rank !== t.rank) ||
      (ability && !t.abilities.includes(ability)) ||
      (q &&
        ![t.name, ...t.refs.map((r) => c.pages[r.id].name)].some((x) =>
          x.toLowerCase().includes(q),
        ))
    );
    if (!row.hidden) {
      count++;
      selected.add(t.id);
    }
  }
  const filtering = !!(q || rank || ability);
  for (const row of document.querySelectorAll(".paper-question")) {
    const links = [...row.querySelectorAll("[data-training]")];
    for (const link of links)
      link.hidden = !selected.has(link.dataset.training);
    row.hidden = filtering && !links.some((link) => !link.hidden);
  }
  for (const paper of document.querySelectorAll(".paper-list article"))
    paper.hidden =
      filtering && !paper.querySelector(".paper-question:not([hidden])");
  $("#topicCount").textContent = count
    ? "共 " + count + " 个考点"
    : "没有匹配的考点，请调整筛选条件。";
}
function strategyView(s) {
  if (!s) return "";
  const { target, coverage, calibration, mock } = s;
  const goal = target.required == null ? "卷面要求待确认" : `卷面至少 ${target.required} 分`;
  const line = (v, unit) => `已安排 ${v.scheduled}${unit} · 已练习 ${v.practiced}${unit} · 独立通过 ${v.independent}${unit} · 未验证 ${v.unverified}${unit} · 遗漏风险 ${v.omitted}${unit}`;
  return `<section class="box study"><h3>${goal}${target.reachable === false ? " · 总评目标不可达" : ""}</h3>
    <p>${h(target.basis)}${target.required == null ? "。暂按保底策略安排练习。" : ""}</p>
    <p>时段内可用 ${s.capacity} 分钟 · 计划练习 ${s.practiceCount} 题次（含复测） · ${calibration.samples ? `最近 ${calibration.samples} 次实耗校准 × ${calibration.factor}，不缩短必要推导` : "暂无实耗样本，按基础时长安排"}</p>
    ${mock.minutes || mock.completed ? `<p>模考已考 ${mock.completed} 场 · 本次预留 ${mock.scheduled} 场${mock.scheduled ? ` × ${mock.minutes} 分钟` : ""}。${h(mock.reason)}。</p>` : "<p>默认不安排模考。先学方法，再独立换题，隔天复测。</p>"}
    <p>${h(s.rationale || "")}</p>
    ${s.skipped?.length ? `<h3>跳过重学的依据</h3>${s.skipped.map(x => `<p>${h(x.title)} · ${h(x.why)}</p>`).join("")}` : ""}
    <h3>证据覆盖 · ${coverage.topics.total} 个考点</h3><p>${line(coverage.topics, "项")}</p>
    ${coverage.papers.length ? `<details><summary>历史分值 · ${coverage.papers.length} 套卷，分卷统计</summary>${coverage.papers.map((p) => `<div class="part"><b>${h(p.name)} · 已识别 ${p.known} 分 · ${p.unknown} 项分值待核</b><p>${line(p, "分")}</p></div>`).join("")}</details>` : "<p>暂无范围内可用的历史试卷，无法估算卷面分值或频次。可按教材与重点继续学习。</p>"}
    <em>各列可以重叠。历史分值按评分点去重，按关联考点的练习证据统计，无法对应或未通过且未排入的列为遗漏风险。不是本次预测得分，不代表整道原题已做对。</em></section>`;
}
function taskRow(t) {
  if (t.mock)
    return `<li class="task"><time>${fmtTime(t.start)}<br><em>${fmtTime(t.end)}</em></time><div><h3>限时模考 · ${t.minutes} 分钟</h3><p>按预留时长交卷，再复查失分。</p></div>${btn("进入模考", "lab")}</li>`;
  if (t.rest)
    return `<li class="break"><time>${fmtTime(t.start)}</time>${h(t.title || "休息与机动")} · ${t.minutes} 分钟</li>`;
  return `<li class="task"><time>${fmtTime(t.start)}<br><em>${fmtTime(t.end)}</em></time>
    <div><h3>${rankBadge(t)}${h(t.title)}</h3>
    ${t.depth ? `<b>${h(t.tier)} · ${h(t.depth)}</b>` : ""}
    <p>${h(t.reason)}</p>${t.focus?compactReading(t.focus.pages):""}${bridgeNote(t)}<em>${t.minutes} 分钟 · ${h(t.finish)}</em></div>
    <div>${t.locked ? `<p>暂未解锁 · 先完成 ${h(t.waitFor)}</p>${t.canPractice && !t.extra ? btn("仅试做，不完成计划任务", "startTask", t.page, "ghost") : ""}` : repeatTask(t) ? btn("重练旧题", "train", t.page) : t.extra ? btn("换题练习", "train", t.page) : t.review ? scheduledReview(t) : starter(t)}
    ${t.locked || t.canPractice ? "" : btn("已复述", "finish", t.topic, "link")}</div></li>`;
}
function planView() {
  const settings = c.exam || {
    exam: Date.now() + 3 * 86400000,
    goal: 60,
    daily: 300,
    budget: 240,
    start: 480,
    end: 1380,
  };
  const plan = c.plan,
    days = Map.groupBy(plan?.tasks || [], (t) => fmtDay(t.start));
  return `${plan ? nextStep(true) : ""}<section class="box study"><div class="row"><div><small>按可用时间安排</small><h2>突击计划</h2></div>
    ${plan ? `<em>第 ${plan.version} 版 · ${when(plan.created)} 更新</em>` : ""}</div>
    ${settings.exam <= Date.now() ? '<p class="warn">考试时间已过。下方为上次计划，请更新考试时间后重排。</p>' : plan?.tasks.some((t) => t.end < Date.now() && !t.rest) ? '<p class="warn">有未完成任务已过预定时间。请确认剩余分钟后重排。</p>' : ""}
    ${basisSummary(true)}
    <form id="schedule"><div class="fields">
      <label>考试时间<input required type="datetime-local" name="exam" value="${inputDate(settings.exam)}"></label>
      <label>今年卷面满分（选填）<input type="number" min="1" max="10000" name="paperMax" placeholder="${c.basis?.scale ? `往年参考 ${c.basis.scale}` : "暂无整卷依据"}" value="${settings.paperMax ?? ""}"></label>
      <label>学习方式<select name="level"><option value="">自由复习</option>${levelOptions(settings.level)}</select></label>
      <label>目标类型<select name="goalType"><option value="paper">卷面</option><option value="overall" ${settings.goalType === "overall" ? "selected" : ""}>总评</option></select></label>
      <label>目标分（百分制）<input type="number" required min="1" max="100" name="goal" list="scoreOptions" value="${settings.goal}"><datalist id="scoreOptions">${[60,75,85,90].map(n => `<option value="${n}"></option>`).join("")}</datalist></label>
      <label>平时分（百分制，总评用）<input type="number" min="0" max="100" step="0.01" name="coursework" placeholder="未知留空" value="${settings.coursework ?? ""}"></label>
      <label>卷面权重（%，总评用）<input type="number" min="0" max="100" step="0.01" name="examWeight" placeholder="例如 60" value="${settings.examWeight ?? ""}"></label>
      <label>卷面最低线（可选）<input type="number" min="0" max="100" step="0.01" name="paperMinimum" value="${settings.paperMinimum ?? ""}"></label>
      <label>可选模考 · 每场分钟（0 不安排）<input type="number" required min="0" max="180" name="mockMinutes" value="${settings.mockMinutes ?? 0}"></label>
      <label>剩余总分钟<input type="number" required min="0" max="100000" name="budget" value="${settings.budget}"></label>
      <label>本课每日上限（分钟）<input type="number" required min="1" max="1440" name="daily" value="${settings.daily}"></label>
      <label>全课程每日共享上限（分钟）<input type="number" min="1" max="1440" name="sharedDaily" placeholder="留空不限制" value="${c.sharedDaily ?? ""}"></label>
      <label>每天可用时段 · 开始<input type="time" required name="start" value="${timeInput(settings.start)}"></label>
      <label>结束<input type="time" required name="end" value="${timeInput(settings.end)}"></label>
    </div>
    <label><input type="checkbox" name="focus" ${settings.focus?"checked":""}> 零基础突击：合并同义标题，按卷面、作业、重点和错题证据优先精读</label>
    <p class="muted">按每分钟相对收益安排，先补必要前置，时间包含精读、练习与休息。不是成绩预测。未纳入的材料仍可在整章复习中查看。</p>
    <div class="row"><div class="tools">${[90, 240, 900].map((n) => btn(n === 900 ? "15 小时" : n + " 分钟", "budget", n, "ghost")).join("")}</div><button>${plan ? "按剩余时间重排" : "生成复习路线"} →</button></div></form>
    <p class="muted">共享上限对本机所有课程生效，保存后优先排较早考试的课程。已用时间和休息都占用当日额度。练习按打开题目至提交的时间向上取整到分钟，离开过页面时可手动填写。</p>
  </section>
  ${
    !plan
      ? ""
      : `<section class="hero summary"><div><small>${when(settings.exam)} 考试 · 目标 ${settings.goal} 分</small>
    <h2>已安排 ${plan.used} / ${settings.budget} 分钟</h2>
    <div class="meter"><span style="width:${(100 * plan.used) / Math.max(1, settings.budget)}%"></span></div>
    <p>${plan.tasks.filter((x) => !x.rest || x.mock).length} 项任务 · ${plan.deferred.length} 项延期 · 余量 ${plan.remaining} 分钟</p></div>
    ${btn("查看考点", "map", "", "ghost")}</section>
    ${strategyView(plan.strategy)}
    ${plan.tasks.length ? "" : `<div class="box">${settings.exam <= Date.now() ? "考试时间已过，请调整日期。" : !settings.budget ? "可用时间为零，已保留完成记录。" : plan.deferred.length ? "当前时段放不下完整任务，请调整预算或可用时段。" : "本轮任务已完成。可到盲区复习查看后续安排。"}</div>`}
    ${[...days].map(([day, tasks]) => `<section class="box study"><div class="row"><h3>${day}</h3><b>${tasks.reduce((s, x) => s + x.minutes, 0)} 分钟</b></div><ol class="timeline">${tasks.map(taskRow).join("")}</ol></section>`).join("")}
    ${plan.deferred.length ? `<section class="box study"><h3>延期与风险</h3>${plan.deferred.map((t) => `<div class="part">${rankBadge(t)}<b>${h(t.title)}</b><p>${t.why}。${t.review ? "可能无法验证之前的薄弱点。" : "该考点本轮可能未覆盖。"}</p></div>`).join("")}</section>` : ""}
    ${c.completed.length ? `<section class="box study"><h3>用时记录 · ${c.completed.length} 项</h3>${c.completed.map((d) => `<p>${d.attemptOnly ? "试做（未完成任务） · " : ""}${h(d.title)} · ${d.minutes} 分钟 · ${when(d.at)}</p>`).join("")}</section>` : ""}`
  }`;
}
function repairRecord(t) {
  const a = t.attemptId && c.history.find(x=>x.valid && x.attemptId===t.attemptId);
  if(!a) return "";
  const d=a.diagnosis;
  return `<details><summary>查看诊断依据与作答</summary><p>${h(a.prompt)}</p>
    <p>提交：${h(a.answers.join(" / "))} · 参考：${h(a.correct.join(" / "))}</p>
    <p>${h(attemptLabel(a))} · 提示 ${a.hintStep||0} 步${a.hintsUsed?.length?"（"+h(a.hintsUsed.map(x=>x.title).join("、"))+"）":""} · 把握：${["未记录","猜测","不确定","比较确定","非常确定"][a.confidence||0]}</p>
    ${d?`<p>${h(d.field)} · ${d.corrected?"自评":"推测"}：${h(d.corrected||d.cause)}。下一步：${h(d.advice)}</p>`:""}
    ${d?.proof?`<p>错因小测：${h(d.probe.question)} · 你的选择：${h(d.probe.choices[d.proof.choice])}。 ${h(d.proof.why)}</p>`:""}
    <em>${h(a.source.name)} · ${h(a.source.loc)}</em></details>`;
}
function confidenceMatrix() {
  const attempts=c.history.filter(x=>x.verified && x.valid && x.confidence &&
    !x.repeat && !x.promptSeen && !x.answerSeen && !x.helpLevel);
  const items=[
    ["有把握却答错","先排查理解偏差"],["没把握且答错","先补基础"],
    ["没把握但答对","换题排除猜对"],["有把握且答对","等待间隔验证"]
  ];
  const counts=[0,0,0,0];
  for (const a of attempts) counts[a.errors.length?(a.confidence>=3?0:1):(a.confidence>=3?3:2)]++;
  return `<section class="box"><h3>认知四象限 · ${attempts.length} 次</h3><p>仅统计范围内有把握记录的首次无帮助作答，包含猜测；不含重练及已见题。</p>
    <div class="cols">${items.map(([title,action],i)=>`<div class="part"><b>${title} · ${counts[i]}</b><p>${action}</p></div>`).join("")}</div></section>`;
}
function radarView() {
  const ts = c.topics,
    all = ts.reduce((n, t) => n + t.independent, 0),
    passed = ts.reduce((n, t) => n + t.passed, 0);
  const due = ts.filter((t) => t.due && t.due <= Date.now()),
    waiting = ts.filter((t) => t.due && t.due > Date.now());
  function group(title, items) {
    return `<section class="box study"><h3>${title} · ${items.length}</h3>
      ${
        items
          .map(
            (
              t,
            ) => `<div class="part"><div class="row"><b>${h(t.name)} · ${t.state}</b>
      ${t.due > Date.now() ? "" : t.canPractice ? btn("换题练习", "train", t.page) : starter(t)}</div>
      ${Number.isInteger(t.repairPage)?btn("按错步补习","repairTopic",t.repairPage,"ghost"):""}
      ${repairRecord(t)}
      <p>${h(t.reminder || "间隔复测已通过，后续可继续抽查。")}</p>
      <em>${t.independent ? "独立答对 " + t.passed + " / " + t.independent : "尚无独立作答"} · 总作答 ${t.attempts} · 高自信答错 ${t.highErrors} 次${t.due && t.due > Date.now() ? " · " + when(t.due) + " 到期" : ""}</em>
      ${t.hint ? `<details><summary data-hint="${t.page}">补一下基础</summary><p>${h(t.hint)}</p>${starter(t, "回到讲义")}</details>` : ""}</div>`,
          )
          .join("") || "<p>当前没有此类记录。</p>"
      }</section>`;
  }
  return `<section class="hero summary"><div><small>基于已核验的作答</small><h2>${due.length} 项需要再练</h2>
    <p>${all ? "首次无帮助答对 " + passed + " / " + all + " 题" : "尚无独立作答记录"} · ${ts.filter((t) => !t.attempts).length} 个考点未验证</p>
    <p>提示后答对 ${ts.reduce((n, t) => n + t.hinted, 0)} 次 · 看答案或解析后答对 ${ts.reduce((n, t) => n + t.explained, 0)} 次</p>
    ${due.length ? btn("开始复习 →", "train", due[0].page) : btn("去考点地图", "map")}</div></section>
    <p>答错、猜对或借助提示后答对，先用另一题核对。独立答对后间隔 24 小时再测。题库轮完的重练不计为首次通过。</p>
    ${confidenceMatrix()}
    ${group("优先复习", due)}${group("等待复测", waiting)}${group(
      "已通过间隔复测",
      ts.filter((t) => t.state === "已复测"),
    )}`;
}
function planConfig(f) {
  return {
    ...(f.get("level")?{level:f.get("level")}:{}),
    focus:f.has("focus"),
    exam: new Date(f.get("exam")).getTime(),
    budget: +f.get("budget"),
    goal: +f.get("goal"),
    goalType: f.get("goalType") || "paper",
    ...Object.fromEntries(["coursework", "examWeight", "paperMinimum", "mockMinutes", "paperMax"]
      .filter((k) => f.has(k) && f.get(k) !== "").map((k) => [k, Number(f.get(k))])),
    daily: +f.get("daily"),
    sharedDaily: f.get("sharedDaily") ? +f.get("sharedDaily") : null,
    start: asMinutes(f.get("start")),
    end: asMinutes(f.get("end")),
  };
}
