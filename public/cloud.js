function refreshProvider() {
  const p = list.provider;
  $("#providerLabel").textContent =
    (p.provider === "deepseek"
      ? "DeepSeek"
      : p.provider === "ollama"
        ? "Ollama"
        : p.ready
          ? p.native
            ? "本机模型"
            : "环境模型"
          : "教学模型") + " · 设置";
}
function providerCall(op, params = {}) {
  return fetch("/api/provider", {
    method: "POST",
    headers: { "X-Radar": "settings", "Content-Type": "application/json" },
    body: JSON.stringify({ ...params, op, epoch: list.provider.epoch }),
  }).then(async (r) => {
    const data = await r.json();
    if (!r.ok) throw Error(data.error);
    return data;
  });
}
function usageText(p) {
  const u = p.usage;
  return u
    ? `今日 ${u.calls} 次模型 · 输入 ${u.input} / 输出 ${u.output} token · ${u.searches} 次搜索 · 估算 ¥${u.cost.toFixed(4)} · 预留 ¥${u.reserved.toFixed(4)}`
    : "";
}
function settings() {
  const p = list.provider;
  const d = document.createElement("dialog");
  d.style.cssText =
    "max-width:min(92vw,490px);border:0;border-radius:16px;padding:24px;color:inherit";
  d.innerHTML = `<h2>教学模型</h2>
 <p>当前：${h(p.model || "未配置")} · ${p.hasKey ? "DeepSeek 密钥已就绪" : "未配置 DeepSeek 密钥"}</p>
 <label>服务<select id="provider"><option value="deepseek">DeepSeek 云端</option><option value="ollama">本机 Ollama</option><option value="environment">启动配置（.env）</option><option value="off">关闭教学模型</option></select></label>
 <div id="cloudOpts"><label>每日云端估算上限（元，北京时间）<input id="dailyCap" type="number" min="0" max="1000" step="0.01" value="${p.cap ?? 3}"></label><label><input type="checkbox" id="autoRoute" ${p.auto ? "checked" : ""}>自动分配：解法归纳用 Pro，其他用 Flash（覆盖下方选择）</label><label>模型<select id="cloudModel"><option>deepseek-flash</option><option>deepseek-v4-pro</option></select></label>
 <label>API Key<input type="password" autocomplete="off" maxlength="210" id="secret" placeholder="${p.hasKey ? "留空沿用当前密钥" : "sk-…"}"></label>
 <small>输入的密钥仅保留在本机服务内存，重启失效。云端生成会发送所选正文，搜索只发送确认的查询词，可能产生费用。</small></div>
 <div id="localOpts"><label>本机端口<select id="localPort"><option>11485</option><option>11434</option></select></label>
 <label>已安装模型<input id="localName" value="${h(p.native ? p.model : "qwen2.5:7b-instruct")}"></label><small>需先启动对应端口的 Ollama 服务。</small></div>
 <p>${usageText(p)}</p><small>按峰时未命中价估算，非账单。含搜索，超预算会停止；仅统计内置 DeepSeek。</small>
 <p id="providerFeedback" role="status"></p>
 <div class="row"><button data-act="saveProvider">应用</button><button data-act="probeProvider" class="ghost">测试已应用模型</button><button id="dismissProvider" class="ghost">关闭</button></div>
 <button class="link" data-act="forgetProvider">清除会话密钥并关闭教学模型</button>`;
  document.body.append(d);
  const pick = $("#provider");
  pick.value = p.provider;
  if (p.provider === "deepseek") $("#cloudModel").value = p.model;
  if (p.port) $("#localPort").value = p.port;
  pick.onchange = () => {
    $("#cloudOpts").hidden = pick.value !== "deepseek";
    $("#localOpts").hidden = pick.value !== "ollama";
  };
  pick.onchange();
  $("#dismissProvider").onclick = () => d.close();
  d.onclose = () => d.remove();
  d.showModal();
}
function knowledgePanel() {
  return `<section class="box"><h3>课程知识库</h3><label>知识点或疑问<input maxlength="160" id="knowledgeQuery" placeholder="输入术语，例如：左递归"></label>
 ${btn("查本课资料", "findKnowledge")}${list.ai ? btn("按本课资料讲解", "courseExplain", "", "ghost") : ""}${list.provider?.provider === "deepseek" ? btn("联网找教学资料", "findWeb", "", "ghost") : "<small>选择 DeepSeek 后可单独联网检索。</small>"}${list.provider?.provider === "deepseek" ? `<label><input type="checkbox" id="recentOnly">仅近 90 天（版本、政策、最新类问题自动启用）</label>${btn("按需联网补课", "webTutor", "", "ghost")}<small>优先查本课。证据不足时先确认关键词，再联网检查不同站点正文。</small>` : ""}<div id="knowledgeHits" aria-live="polite"></div></section>`;
}
function downloadBook() {
  const rows = [
    "# " + c.name + " · 速成教材",
    "AI 讲义须核对原文。未生成的小节保留资料索引。",
  ];
  const safe = (x) =>
    String(x ?? "")
      .replace(/[<>&]/g, (k) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[k])
      .replace(/([\[\]])/g, "\\$1");
  const heading = (text) =>
    text
      .trim()
      .split(/\r?\n/)[0]
      .replace(/^[，、,：: ]+|[，、,：: ]+$/g, "");
  const labels = {
    goal: "学习目标",
    basics: "先弄懂",
    steps: "解题与推导",
    example: "跟做示例",
    pitfall: "易错与边界",
    recall: "闭卷自检",
  };
  for (const ch of c.syllabus.chapters) {
    rows.push("## " + ch.name);
    for (const s of ch.sections) {
      const titles = s.rows
        .map((r) => heading(r.title))
        .filter((t) => t.length > 1);
      rows.push("### " + (titles[0] || s.lesson?.goal || "知识单元"));
      if (s.lesson) {
        for (const [k, label] of Object.entries(labels))
          rows.push("**" + label + "** · " + s.lesson[k]);
        if (s.lesson.deep) for (const q of s.citations ?? []) {
          const sources = q.ids.map(id => c.pages[id].name + " · " + c.pages[id].loc);
          rows.push("- 第 " + q.chunk + " 块引文（" + sources.join("、") + "） “" + q.quote + "”");
        }
      } else rows.push("尚未精讲");
      for (const r of s.rows) {
        const p = c.pages[r.id];
        rows.push(
          "- 来源：" +
            p.name +
            " · " +
            p.loc +
            (heading(r.title).length > 1 ? " — " + heading(r.title) : ""),
        );
      }
    }
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([rows.map(safe).join("\n\n")], {
      type: "text/markdown;charset=utf-8",
    }),
  );
  link.download = "速成教材.md";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1500);
}
async function cloudAction(a) {
  if (a === "todayTeacher") {
    const item = todayItem(c.syllabus.chapters.flatMap((x) => x.sections));
    if (!item) return true;
    sectionId = item.id;
    tutorCourse = c.id;
    show("tutor");
    if (item.pending) return true;
    if (
      list.ai &&
      confirm(
        "向当前模型发送本段前1600字、上次追问、反馈和已核实原理，生成讲解后出本地练习？取消则只做本地练习。",
      )
    ) {
      await action(
        "explain",
        {
          id: item.id,
          mode: "adaptive",
          doubt: "从零讲到能独立做题，列出步骤并演示一个不同的例子。",
        },
        "tutor",
      );
    }
    await action(
      item.started
        ? "followTask"
        : item.row.canVerify
          ? "verifiedTask"
          : "compound",
      { id: item.id },
      "tutor",
    );
    document.querySelector("#dialogue, #variants")?.scrollIntoView();
    return true;
  }
  if (a === "settings") {
    list.provider = await providerCall("meter");
    settings();
    return true;
  }
  if (a === "downloadBook") {
    downloadBook();
    return true;
  }
  if (["probeProvider", "saveProvider", "forgetProvider"].includes(a)) {
    const status = $("#providerFeedback");
    status.textContent = "处理中…";
    try {
      if (a === "probeProvider") {
        await providerCall("test");
        status.textContent = "已应用模型连接成功，JSON 验证通过。";
      } else {
        const provider = a === "forgetProvider" ? "off" : $("#provider").value;
        const p = await providerCall("save", {
          provider,
          model:
            provider === "deepseek"
              ? $("#cloudModel").value
              : $("#localName").value,
          cap: Number($("#dailyCap").value),
          auto: $("#autoRoute").checked,
          port: Number($("#localPort").value),
          key: provider === "deepseek" ? $("#secret").value.trim() : "",
          forget: a === "forgetProvider",
        });
        list.provider = p;
        list.ai = p.ready;
        refreshProvider();
        $("#secret").value = "";
        $("#provider").value = p.provider;
        $("#provider").onchange();

        status.textContent =
          "已应用：" + (p.model || "未启用") + "。关闭后刷新当前页面。";
        $("#dismissProvider").closest("dialog").onclose = () =>
          location.reload();
      }
    } catch (e) {
      status.textContent = e.message;
    }
    return true;
  }
  if (
    a !== "findKnowledge" &&
    a !== "findWeb" &&
    a !== "courseExplain" &&
    a !== "webTutor"
  )
    return false;
  const query = $("#knowledgeQuery").value.trim(),
    out = $("#knowledgeHits");
  if (!query) throw Error("请输入知识点");
  out.textContent = "";
  let local;
  const recent = $("#recentOnly")?.checked;
  if (a === "webTutor")
    local = await api("action", {
      course: c.id,
      version: c.version,
      action: "knowledge",
      query,
    });
  if (
    a === "findWeb" ||
    (a === "webTutor" &&
      (recent ||
        /最新|当前|今年|现行|政策|版本|价格|截至|更新|报名|截止|新规|today|latest/i.test(query) ||
        local.hits.filter((x) => x.exact).length < 2))
  ) {
    if (
      !confirm(
        "仅将下列公开查询词发往 DeepSeek；联网上的摘要和页面日期可能有误。" +
          (a === "webTutor"
            ? "读取候选网页片段后可额外调用一次模型对照两个来源。"
            : "") +
          "可能产生费用。\n" +
          query,
      )
    )
      return true;
    const r = await providerCall("web", {
      query,
      recent,
      teach: a === "webTutor",
    });
    out.innerHTML = `<p>检索日 ${h(r.checked)} · ${r.strict ? "近90天，排除无日期结果" : "基础知识允许旧资料，未知日期需核实"} · 日期由搜索服务提供，非真实性认证。</p>
    ${r.copies ? "<p>已合并疑似转载或重复片段 " + h(r.copies) + " 条。</p>" : ""}
    ${r.conflict ? `<article><h3>请核对来源 · ${h(r.conflict.reason)}</h3>${r.conflict.quotes.map(q=>`<blockquote><a href="${h(q.url)}" target="_blank" rel="noopener noreferrer">${h(q.site)}</a> · ${h(q.text)}</blockquote>`).join("")}</article>` : ""}
    ${r.lesson ? `<article><h3>外部补讲 · 双站引文已定位，结论仍需核对</h3><p>${h(r.lesson.text)}</p><p>${h(r.lesson.boundary)}</p>${r.lesson.quotes.map((x) => `<blockquote>${h(x.site)} · ${h(x.text)}</blockquote>`).join("")}</article>` : h(r.note)}
    ${r.hits.map((x) => `<article><a href="${h(x.url)}" target="_blank" rel="noopener noreferrer">${h(x.title)}</a><small>${h(x.site)} · ${h(x.date || "日期未知")} · ${x.hasText ? "有网页片段" : "仅摘要"}</small><p>${h(x.summary)}</p></article>`).join("") || "无符合日期和来源条件的结果，不使用过期内容替代。"}`;
  } else {
    const explain = a === "courseExplain" || a === "webTutor";
    if (
      explain &&
      !confirm(
        "向 " +
          list.provider.model +
          " 发送问题和本课前四条匹配片段（每条不超过240字符）进行讲解？",
      )
    )
      return true;
    const data = await api("action", {
      action: "knowledge",
      explain,
      course: c.id,
      version: c.version,
      query,
    });
    out.innerHTML =
      (data.summary
        ? `<article><h3>基于本课的 AI 讲解</h3><p>${h(data.summary.intro)}</p><p>${h(data.summary.practice)}</p><small>原句定位，不代表整段解释已核实</small><blockquote>${h(data.summary.quote)}</blockquote>${ref(c.pages[data.summary.id])}</article>`
        : "") +
      `<p>本地索引 ${data.count} 句${data.truncated ? " · 已达索引上限" : ""}，最多展示 8 条。</p>` +
      (data.hits
        .map(
          (r) =>
            `<article><b>${r.exact ? "原词命中" : r.alias ? "别名：" + h(r.alias) : "相关线索"} · ${src(c.pages[r.id])}</b><p>${h(r.quote)}</p>${ref(c.pages[r.id])}${r.also?.length?`<details class="also-quoted"><summary>同一引文的其他出处 · ${r.also.length} 处</summary>${r.also.map(id=>ref(c.pages[id])).join("")}</details>`:""}${btn("进入学习", "tutor", r.id, "link")}</article>`,
        )
        .join("") || "未找到可用资料");
  }
  return true;
}
function todayItem(sections) {
  const planned = c.plan?.tasks?.find(
    (x) => !x.rest && x.ready <= Date.now(),
  )?.page;
  const units = new Map((c.tutorials || []).map((x) => [x.id, x]));
  const candidates = sections
    .flatMap((s) => s.rows)
    .map((row) => {
      const id = row.id,
        u = units.get(id),
        last = u?.exercises.at(-1);
      const pending = last && !last.submission;
      const reason = pending
        ? "继续未交练习"
        : last && !last.submission.match
          ? "优先修复上次错项"
          : id === planned
            ? "当前计划任务"
            : !last
              ? "学习新内容"
              : "换题复测";
      return {
        id,
        row,
        reason,
        pending,
        started: !!last,
        score:
          u?.exercises.length >= 10 && !pending
            ? -1
            : pending
              ? 5
              : last && !last.submission.match
                ? 4
                : id === planned
                  ? 3
                  : !last
                    ? 2
                    : 1,
      };
    });
  return candidates
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)[0];
}
function todayPanel(sections) {
  const item = todayItem(sections);
  return item
    ? `<section class="box"><h3>今日私人课堂 · ${h(item.reason)}</h3><p>${h(item.row.title)}</p>${btn("开始今天的复习", "todayTeacher", item.id)}<small>优先续答与补错，再看计划。自测不计入独立掌握。</small></section>`
    : "";
}
