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
function settings() {
  const p = list.provider;
  const d = document.createElement("dialog");
  d.style.cssText =
    "max-width:min(92vw,490px);border:0;border-radius:16px;padding:24px;color:inherit";
  d.innerHTML = `<h2>教学模型</h2>
 <p>当前：${h(p.model || "未配置")} · ${p.hasKey ? "DeepSeek 密钥已就绪" : "未配置 DeepSeek 密钥"}</p>
 <label>服务<select id="provider"><option value="deepseek">DeepSeek 云端</option><option value="ollama">本机 Ollama</option><option value="environment">启动配置（.env）</option><option value="off">关闭教学模型</option></select></label>
 <div id="cloudOpts"><label>模型<select id="cloudModel"><option>deepseek-flash</option><option>deepseek-v4-pro</option></select></label>
 <label>API Key<input type="password" autocomplete="off" maxlength="210" id="secret" placeholder="${p.hasKey ? "留空沿用当前密钥" : "sk-…"}"></label>
 <small>输入的密钥仅保留在本机服务内存，重启失效。云端生成会发送所选正文，搜索只发送确认的查询词，可能产生费用。</small></div>
 <div id="localOpts"><label>本机端口<select id="localPort"><option>11485</option><option>11434</option></select></label>
 <label>已安装模型<input id="localName" value="${h(p.native ? p.model : "qwen2.5:7b-instruct")}"></label><small>需先启动对应端口的 Ollama 服务。</small></div>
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
 ${btn("查本课资料", "findKnowledge")}${list.ai ? btn("按本课资料讲解", "courseExplain", "", "ghost") : ""}${list.provider?.provider === "deepseek" ? btn("联网找教学资料", "findWeb", "", "ghost") : "<small>选择 DeepSeek 后可单独联网检索。</small>"}<div id="knowledgeHits" aria-live="polite"></div></section>`;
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
  if (a === "settings") {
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
  if (a !== "findKnowledge" && a !== "findWeb" && a !== "courseExplain")
    return false;
  const query = $("#knowledgeQuery").value.trim(),
    out = $("#knowledgeHits");
  if (!query) throw Error("请输入知识点");
  out.textContent = "";
  if (a === "findWeb") {
    if (
      !confirm("只将以下查询词发给 DeepSeek 联网检索，可能产生费用：\n" + query)
    )
      return true;
    const hits = await providerCall("web", { query });
    out.innerHTML =
      "<p>外部检索 · 仅供补充，以老师资料为准。</p>" +
      (hits
        .map(
          (r) =>
            `<article><a target="_blank" rel="noreferrer noopener" href="${h(r.url)}">${h(r.title)}</a><p>${h(r.summary)}</p></article>`,
        )
        .join("") || "没有找到资源");
  } else {
    const explain = a === "courseExplain";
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
            `<article><b>${r.exact ? "原词命中" : "相关线索"} · ${src(c.pages[r.id])}</b><p>${h(r.quote)}</p>${ref(c.pages[r.id])}${btn("进入学习", "tutor", r.id, "link")}</article>`,
        )
        .join("") || "未找到可用资料");
  }
  return true;
}
