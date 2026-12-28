let labClock, labAuto;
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
 <label>卷源<select id="labPaper"><option value="">本地规则卷 · 每题等权</option>${info.papers.map((f) => `<option value="${h(f.id)}">预留 · ${h(f.name)}</option>`).join("")}</select></label>
 <div class="fields"><label>规则卷题数（1–10）<input id="labCount" type="number" value="3" min="1" max="10"></label><label>分钟（1–180）<input type="number" id="labMinutes" value="15" min="1" max="180"></label></div>
 ${btn("开始计时", "lab:exam")}<p>开卷后刷新不会重置时间。到时按服务器已收到的草稿交卷，提前结束也需交卷。</p></section>
 <section class="box"><h3>最近十场模拟</h3>${info.log.map((x) => `<p>${h(when(x.at))} · ${x.expired ? "到时" : "提交"} · ${x.auto ? "整题正确 " + x.passed + "/" + x.auto : "人工复核 " + x.total + " 大题 · 已批注 " + (x.notes || 0) + " 题"} · 空白 ${x.blank} 题 · ${h(x.losses.join("、"))}</p>`).join("") || "还没有模拟考试记录。"}</section>`;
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
        l.until ? "限时模拟 · " + l.items.length + " 题" : "第四步 · 独立验证",
        `<h2 id="labTime">独立作答</h2><p>${h(l.target)}</p><small id="labSave"></small><div id="labDraft">${l.items.map((q, i) => `<article><h3>第 ${i + 1} 题</h3><pre>${h(q.prompt)}</pre>${q.fields.map((f, j) => `<label>${h(f)}<textarea rows="${q.manual ? 6 : 2}" maxlength="${q.manual ? 4000 : 300}" id="ans-${i}-${j}">${h(l.draft[i][j])}</textarea></label>`).join("")}</article>`).join("")}</div>${btn(l.until ? "提交试卷" : "提交新题", "lab:submit")}${l.until ? "" : end}`,
      );
    case "report": {
      const manual = l.mode === "paper",
        passed = l.results.filter((x) => x.ok).length;
      return row(
        l.expired ? "已到时 · 仅计入此前保存的作答" : "本次报告",
        `<h2>${manual ? "待人工复核 · 不计分" : (l.items[0].partial ? "错步专项正确 " : "整题正确 ") + passed + " / " + l.items.length}</h2><p>${Math.ceil(l.elapsed / 1000)} 秒 · ${l.review ? "可能已接触过原卷 · " : ""}不计入正式掌握率</p>
 ${l.items
   .map((q, i) => {
     const r = l.results[i];
     return `<article><h3>第 ${i + 1} 题 · ${r.blank ? "未答" : manual ? "待核对" : r.ok ? "通过" : "需补习"}</h3><pre>${h(q.prompt)}</pre>
 ${q.fields.map((f, j) => `<p>${h(f)}：${h(r.answers[j] || "未填写")}${manual ? "" : " · 参考：" + h(q.answers[j])}</p>`).join("")}
 ${r.errors.map((e) => `<p class="warn">${h(e.name)}：${h(e.help)}</p>`).join("")}
 ${manual ? `<label>自查：条件、步骤、结论分别缺了什么？<textarea id="note-${i}" maxlength="300">${h(r.note || "")}</textarea></label>${btn(r.note ? "更新复核备注" : "保存复核备注", "lab:mark", i)}<small>备注仅在本次报告保留，退出后只保留数量。</small>` : btn(r.ok ? "再做一道未见题" : "针对错步换题", "lab:solve", i)}</article>`;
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
  if (op === "begin") params.id = id === -1 ? Number($("#labPage").value) : id;
  if (op === "exam") {
    params.paper = $("#labPaper").value;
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
  if (op === "solve") params.index = id;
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
