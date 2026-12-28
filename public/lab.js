let labClock, labAuto;
function simulationSummary(options) {
  if (!options.length) return '<p>仿真卷：暂无可用历史卷。请先导入未预留的历史试卷，核对原文并确认范围。</p>';
  return `<p>仿真卷按历史卷逐题选取本地未见题。原卷须标明总分、各题分值和难度。新题难度按所需运算和步骤估计，未做实测等难校准。缺项不缩卷。</p>
    ${options.map(o => `<details ${o.gaps.length ? 'open' : ''}><summary>${h(o.name)} · ${o.gaps.length ? '不可组卷' : `${o.structure.length} 题 · ${o.total} 分`}</summary>
    ${o.sections?.length ? `<p>已识别 ${o.structure.length} 题 · 小计 ${o.subtotal} 分 · ${o.total == null ? '未标明总分' : `原卷总分 ${o.total} 分`}</p>
      ${o.sections.map(s=>`<p>${h(s.no)}、${h(s.type)} · ${s.count} 题${s.each == null ? '，共' : ` × ${s.each} 分 =`} ${s.mark} 分</p>`).join('')}` : ''}
    ${o.gaps.length ? simulationWarnings(o.gaps) : o.structure.map(q=>`<p>${questionTitle(q)}</p>`).join('')}</details>`).join('')}`;
}
function simulationWarnings(gaps) {
  const difficulty = gaps.filter(g=>g.includes('难度依据缺失'));
  const warnings = difficulty.length > 1 ? gaps.filter(g=>!difficulty.includes(g)) : gaps;
  const render = list => list.map(g=>`<p class="warn">${h(g)}</p>`).join('');
  return render(warnings) + (difficulty.length > 1 ? `<details><summary>${difficulty.length} 题难度依据缺失、冲突或与新题步骤不符</summary>${render(difficulty)}</details>` : '');
}
function questionTitle(q, i) {
  return q.section && q.level ? `${h(q.section)}、${h(q.type)} · 第 ${q.number} 题 · ${h(q.level)} · ${q.max} 分` : `第 ${i+1} 题`;
}
const paperLabels = {mock:'规则卷', paper:'预留卷', weak:'漏洞卷（不抵整卷）', simulation:'仿真卷'};
function labHome() {
  const info = c.practiceLab;
  if (!info) return '<section class="box">请先完成正在进行的练习。</section>';
  const pages = (c.syllabus?.chapters || []).flatMap((ch) =>
    ch.sections.flatMap((s) => s.rows),
  );
  const first = c.plan?.tasks.find((t) => !t.rest)?.page;
  return `<section class="box"><small>读懂 → 合上资料 → 教给别人 → 换题验证</small><h2>互动课堂</h2>
 <p>复述和原文填空只能检查理解线索。只有新题才检查迁移，课堂和模拟卷均与正式掌握率分开。</p>
 ${pages.length ? `<label>本次学习材料<select id="labPage">${pages.map((p) => `<option value="${p.id}" ${first === p.id ? "selected" : ""}>#${p.id + 1} · ${h(p.title)}</option>`).join("")}</select></label>${btn("开始互动课", "lab:begin", -1)}` : "请先确认范围并核对资料。"}</section>
 <section class="box"><h2>限时模拟考试</h2><p>规则卷从范围内抽取未见的可验算题，题量不够则按实际数量开卷。预留卷按文件原文分大题，图片和排版可能缺失，仅供作答复核，不自动评分。</p>
 ${basisSummary()}
 <p>${c.basis?.recommended ? '已默认选择最接近往年平均题型和难度分布的可用仿真卷，可自行更换。按所选卷实际分值计分。' : '暂无符合往年基准的可用仿真卷，默认使用规则卷练习，不代表往年卷分值或难度。'}</p>
 ${simulationSummary(info.simulations || [])}
 <label for="labPaper">卷源</label><select id="labPaper"><option value="">本地规则卷 · 每个作答栏 1 分</option>${info.papers.map((f) => `<option value="${h(f.id)}">${f.review ? "复练（可能已见）" : "预留"} · ${h(f.name)}</option>`).join("")}<option value="weak">个人漏洞卷 · 模考失分、练习错题、猜对、低把握与隔日失误</option>${(info.simulations || []).map(o=>`<option value="sim:${h(o.id)}" ${o.id===c.basis?.recommended?'selected':''} ${o.gaps.length?'disabled':''}>仿真卷 · ${h(o.name)} · ${o.gaps.length?'不可组卷':`${o.structure.length} 题 / ${o.total} 分`}</option>`).join('')}</select>
 <div class="fields"><label>规则卷、漏洞卷题数（1–10）<input id="labCount" type="number" value="3" min="1" max="10"></label><label>分钟（1–180）<input type="number" id="labMinutes" value="${c.plan?.strategy?.mock?.minutes || c.exam?.mockMinutes || 15}" min="1" max="180"></label></div>
 ${btn("开始计时", "lab:exam")}<p>开卷后刷新不会重置时间。到时按服务器已收到的草稿交卷，提前结束也需交卷。</p></section>
 <section class="box"><h3>模拟考试记录</h3><p>${Object.entries(paperLabels).map(([mode,name])=>`${name} ${info.log.filter(x=>x.mode===mode).length} 场`).join(' · ')}</p>${info.log.map((x) => `<p>${h(when(x.at))} · ${paperLabels[x.mode] || "规则卷"} · ${x.expired ? "到时" : "提交"} · ${x.mode === "simulation" ? `共 ${x.total} 题 · 已批注 ${x.notes || 0} 题` : x.auto ? "整题正确 " + x.passed + "/" + x.auto : "人工复核 " + x.total + " 大题 · 已批注 " + (x.notes || 0) + " 题"} · 空白 ${x.blank} 题 · ${h(x.losses.join("、"))} · ${x.review ? "复练" : ""}${pointsText(x.points)} ${btn("打开报告", "lab:report", x.index, "ghost")}</p>`).join("") || "暂无可重开的报告。"}${info.unavailable ? `<small>${info.unavailable} 场旧记录缺少明细或来源已变，未纳入复核。</small>` : ""}</section>`;
}
function pointsText(p) {
  if (!p) return "分值缺失或冲突，不估算总分";
  const upper = Number((p.earned + p.pending).toFixed(2));
  return `已得 ${p.earned} · 已失 ${p.lost} · 待复核 ${p.pending} · ${p.pending ? `可能区间 ${p.earned}–${upper}` : `合计 ${p.earned}`} / ${p.max}`;
}
function reviewControls(l, q, r, i) {
  if (!l.archived) return "旧报告缺少版本依据，无法改判。";
  const g = r.grade;
  return `${q.max ? `<label>复核得分（满分 ${q.max}）<input type="number" min="0" max="${q.max}" step="0.01" id="grade-${i}" value="${g?.value ?? ""}"></label>
    <label>评分依据与各步得失分<textarea id="basis-${i}" maxlength="500" placeholder="按教师量表逐步列分；无依据请留待复核">${h(g?.basis)}</textarea></label>
    <label>主要失分原因<select id="cause-${i}"><option value="">请选择</option>${l.causes.map(x=>`<option ${g?.cause===x?"selected":""}>${h(x)}</option>`).join("")}</select></label>
    ${l.mode === "simulation" ? `<label>复核失分步骤（可选）<select id="field-${i}">
      <option value="">${r.errors.length ? '按首个未通过的步骤补习' : '未定位具体错步，安排完整新题'}</option>
      ${q.fields.map(field=>`<option ${g?.field===field?'selected':''}>${h(field)}</option>`).join('')}
    </select></label>` : `<label>关联失分步骤（可选，仅在扣分时安排补习）<select id="target-${i}">
      <option value="">不关联 · 没有可靠对应步骤时留空</option>
      ${l.targets.map(t => `<option value="${h(t.id)}" ${g?.target?.id===t.id?"selected":""}>#${t.page+1} · ${h(t.title)} · ${h(t.field)}</option>`).join("")}
    </select></label>
    ${g?.target && !l.targets.some(t=>t.id===g.target.id) ? "<p>原关联已变化或无可用新题，请重新核对。</p>" : ""}` }
    ${btn(g ? "保存改判" : "保存评分", "lab:grade", i)}${g ? btn("撤销上次评分", "lab:undoGrade", i, "ghost") : ""}` : "未找到可信大题分值，只保留备注。"}
    <label>自查：条件、步骤、结论分别缺了什么？<textarea id="note-${i}" maxlength="300">${h(r.note)}</textarea></label>${btn(r.note ? "更新复核备注" : "保存复核备注", "lab:mark", i, "ghost")}`;
}
function labRoom(l) {
  const end = btn("退出本次课堂", "lab:leave", "", "ghost");
  const row = (title, body) =>
    `<section class="box"><small>${h(c.name)} · ${h(title)}</small>${body}</section>`;
  switch (l.phase) {
    case "read":
    case "repair":
      return row(
        "第一步 · 理解",
        `<h2>${l.tip ? "回到出错的原句" : "先弄懂这个问题"}</h2><p>${h(l.lesson)}</p><pre>${h(l.text)}</pre>${l.tip ? `<p class="warn">${h(l.tip)}</p>` : ""}${btn("合上资料，自检", "lab:hide")}${end}`,
      );
    case "check":
      return row(
        "第二步 · 回忆",
        `<h3>${h(l.question)}</h3><input id="labValue" maxlength="120" autocomplete="off">${btn("核对关键词", "lab:check")}${end}`,
      );
    case "retell":
      return row(
        "第三步 · 反向课堂",
        `<h2>把它教给没上过课的同学</h2><p>${h(l.challenge || "")} 请给一个不适用的反例。它解决什么问题？从哪一步开始？什么情况下不能照搬？</p><textarea id="labValue" rows="6" maxlength="800"></textarea>${list.ai ? btn("请老师点评", "lab:ai") : ""}${btn("对照原句自查", "lab:retell", "", "ghost")}${end}`,
      );
    case "feedback":
      return row(
        "第三步 · 查漏",
        `<h3>你的解释</h3><p>${h(l.reply)}</p><h3>原文对照</h3><pre>${h(l.feedback.quote)}</pre>${l.feedback.covered ? `<p>辅助反馈，非判分：${h(l.feedback.covered)}</p><p>${h(l.feedback.repair)}</p>` : ""}<h3>${h(l.feedback.probe)}</h3>${btn("重新讲一遍", "lab:again", "", "ghost")}${l.canSolve ? btn("合上资料做新题", "lab:solve", 0) : "<p>本段没有可验算的新题，复述不算掌握。请换一段或从规则卷验证其他知识点。</p>"}${end}`,
      );
    case "exam":
    case "solve":
      return row(
        l.until ? paperLabels[l.mode] + " · 限时模拟 · " + l.items.length + " 题" : "第四步 · 独立验证",
        `<h2 id="labTime">独立作答</h2><p>${h(l.target)}</p><small id="labSave"></small><div id="labDraft">${l.items.map((q, i) => `<article><h3>${questionTitle(q,i)}</h3><pre>${h(q.prompt)}</pre>${q.fields.map((f, j) => `<label>${h(f)}<textarea rows="${q.manual ? 6 : 2}" maxlength="${q.manual ? 4000 : 300}" id="ans-${i}-${j}">${h(l.draft[i][j])}</textarea></label>`).join("")}</article>`).join("")}</div>${btn(l.until ? "提交试卷" : "提交新题", "lab:submit")}${l.until ? "" : end}`,
      );
    case "report": {
      const manual = l.mode === "paper", simulation = l.mode === "simulation",
        passed = l.results.filter((x) => x.ok).length;
      return row(
        l.expired ? "已到时 · 仅计入此前保存的作答" : "本次报告",
        `<h2>${l.mode === "weak" ? "漏洞卷 · 不代表整卷水平 · " : ""}${simulation ? "仿真卷 · 逐题计分" : manual ? "原卷 · 人工复核" : (l.items[0].partial ? "错步专项正确 " : "整题正确 ") + passed + " / " + l.items.length}</h2><p>${Math.ceil(l.elapsed / 1000)} 秒 · ${l.review ? "可能已接触过原卷 · " : ""}不计入正式掌握率</p>
 ${l.archived ? `<p class="tip">${pointsText(l.points)}</p><p>${simulation ? "按历史题分值计分。整题核对通过给满分，空白或单栏错误记零分。多步骤未全对待复核，不猜过程分。可据量表改判。" : manual ? "按大题明示分值，人工记录不代表独立核准。" : "本地练习分：每个作答栏 1 分，不代表教师量表或真实成绩。"}每题评分和备注请分别保存。</p>` : ""}
 ${l.gap ? `<p>开考时目标折合 ${l.gap.target} 分，尚差 ${l.gap.low === l.gap.high ? l.gap.high : `${l.gap.low}–${l.gap.high}`} 分。</p>` : ""}
 ${l.items
   .map((q, i) => {
     const r = l.results[i];
     return `<article><h3>${questionTitle(q,i)} · ${simulation ? (r.grade ? '已人工记录' : r.points.earned == null ? '待复核' : r.blank ? '未答' : r.ok ? '通过' : '需补习') : r.blank ? "未答" : manual ? (r.grade ? "已人工记录" : "待核对") : r.ok ? "通过" : "需补习"}${r.points?.max ? ` · ${r.points.earned ?? "待复核"} / ${r.points.max}` : ""}</h3><pre>${h(q.prompt)}</pre>
 ${l.mode === "weak" && q.weakReason ? `<p>入卷原因：${h(q.weakReason)}</p>` : ""}
 ${q.fields.map((f, j) => `<p>${h(f)}：${h(r.answers[j] || "未填写")}${manual ? "" : " · 参考：" + h(q.answers[j])}</p>`).join("")}
 ${r.errors.map((e) => `<p class="warn">${h(e.name)}：${h(e.help)}</p>`).join("")}
 ${r.repair ? `<p>${r.repair.complete ? "完整新题已通过，保留原场失分" : r.repair.full ? "错步专项通过，仍需完整新题" : "错步仍需补习"}</p>` : ""}
 ${simulation ? `<details><summary>步骤依据与人工复核</summary>${q.steps.map((step,j)=>`<p>${h(q.fields[j])}：${h(step)}</p>`).join('')}${reviewControls(l,q,r,i)}</details>` : ''}
 ${manual ? reviewControls(l,q,r,i) : simulation && r.points.earned == null ? "" : btn((r.repair?.full && !r.repair.complete) || (simulation && r.ok && r.points.earned < q.max && !r.grade?.field && !r.repair) ? "独立完成完整新题" : (simulation ? r.points.earned === q.max : r.ok) || r.repair?.complete ? "再做一道未见题" : "针对错步换题", "lab:solve", i)}</article>`;
   })
   .join("")}${btn("结束并返回", "lab:leave")}`,
      );
    }
  }
}
function labAnswers() {
  return c.lab.items.map((q, i) =>
    q.fields.map((_, j) => $("#ans-" + i + "-" + j).value),
  );
}
function saveLabSoon() {
  clearTimeout(labAuto);
  labAuto = setTimeout(() => {
    if (!$("#labDraft") || busy) return;
    const current = c,
      answers = labAnswers();
    pending = pending
      .then(async () => {
        if (current !== c) return;
        const r = await api("action", {
          course: c.id,
          version: c.version,
          action: "lab",
          op: "save",
          answers,
        });
        if (c !== current) return;
        if (r.lab) {
          c = r;
          show("lab");
          return;
        }
        c.version = r.version;
        $("#labSave").textContent = "服务器已保存草稿";
      })
      .catch(() => {
        if ($("#labSave"))
          $("#labSave").textContent = "草稿未能保存，请检查连接和版本";
      });
  }, 350);
}
function watchLab() {
  const l = c.lab;
  if (l.phase !== "exam") return;
  const deadline = performance.now() + l.until - l.now;
  const tick = () => {
    const seconds = Math.max(
      0,
      Math.ceil((deadline - performance.now()) / 1000),
    );
    $("#labTime").textContent =
      "剩余 " +
      Math.floor(seconds / 60) +
      ":" +
      String(seconds % 60).padStart(2, "0");
    if (!seconds && !busy) {
      clearInterval(labClock);
      run(async () => {
        if (c.lab?.phase === "exam") await labAction("timeout");
      });
    }
  };
  labClock = setInterval(tick, 500);
  tick();
}
async function labAction(op, id) {
  const params = {};
  if (op === "repair") {
    const hole = c.plan?.tasks.find(t => !t.locked && t.page === id && t.repair)?.repair;
    if (!hole) throw Error("请刷新补习计划");
    Object.assign(params, {page:id, id:hole.id, index:hole.index});
  }
  if (op === "begin") params.id = id === -1 ? Number($("#labPage").value) : id;
  if (op === "exam") {
    const source = $("#labPaper").value;
    if (source.startsWith("sim:")) params.simulation = source.slice(4);
    else if (source === "weak") params.weak = true;
    else if (source) params.paper = source;
    params.count = +$("#labCount").value;
    params.minutes = +$("#labMinutes").value;
    if (!confirm("开始后会记录本次题目，不能暂停。确认开始？")) return;
  }
  if (["check", "retell", "ai"].includes(op))
    params.value = $("#labValue").value;
  if (op === "ai") {
    if (!confirm("将本段正文、上轮追问和你的复述发送给配置的模型进行点评？"))
      return;
    op = "retell";
    params.ai = true;
  }
  if (op === "mark") {
    params.index = id;
    params.value = $("#note-" + id).value;
  }
  if (["solve", "grade", "undoGrade", "report"].includes(op)) params.index = id;
  if (op === "grade") {
    params.value = $("#grade-" + id).valueAsNumber;
    params.basis = $("#basis-" + id).value;
    params.cause = $("#cause-" + id).value;
    if ($("#field-" + id)) params.field = $("#field-" + id).value;
    if ($("#target-" + id)) params.target = $("#target-" + id).value;
  }
  if (op === "submit" || op === "timeout") {
    if (c.lab?.phase === "report") return;
    params.answers = labAnswers();
    if (
      op === "submit" &&
      params.answers.flat().some((x) => !x.trim()) &&
      !confirm("还有空白，仍然提交？")
    )
      return;
    op = "submit";
  }
  await action("lab", { op, ...params }, "lab");
}
