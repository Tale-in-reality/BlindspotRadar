const $ = (q) => document.querySelector(q);
let c,
  list,
  tab = "new",
  busy = false;
const h = (v) =>
  String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
const btn = (text, act, id = "", cls = "") =>
  `<button type="button" class="${cls}" data-act="${act}" data-id="${id}">${h(text)}</button>`;
const src = (p) =>
  `${h(p.name)} · ${h(p.loc)}${p.end ? " 至 " + h(p.end) : ""}`;
const ref = (p) =>
  `<details><summary>查阅原文 · ${src(p)}</summary><pre>${h(p.text)}</pre><a href="/api/file?course=${c.id}&id=${p.file}">下载原始文件 ↓</a> · <a href="/library?id=${c.id}&file=${p.file}&part=${p.partIndex || 0}">去资料中心核对原页 →</a></details>`;
async function api(path, body) {
  let res = await fetch(
    "/api/" + path,
    body
      ? {
          method: "POST",
          body: body instanceof FormData ? body : JSON.stringify(body),
        }
      : {},
  );
  let result = await res.json();
  if (!res.ok) throw Error(result.error);
  return result;
}
async function run(fn, ai = false) {
  if (busy) return;
  busy = true;
  $("#busy").textContent = ai
    ? "模型正在备课，首次加载可能需要几分钟，请勿刷新…"
    : "正在处理，请稍候…";
  $("#notice").hidden = true;
  $("#busy").hidden = false;
  try {
    await fn();
  } catch (e) {
    $("#notice").textContent = e.message;
    $("#notice").hidden = false;
  } finally {
    busy = false;
    $("#busy").hidden = true;
  }
}
function show(next) {
  tab = next;
  $("#lib").href = "/library" + (c ? "?id=" + c.id : "");
  window.scrollTo(0, 0);
  $("#switch").innerHTML =
    '<option value="">选择课程</option>' +
    list.courses
      .map(
        (x) =>
          `<option value="${x.id}" ${x.id === c?.id ? "selected" : ""}>${h(x.name)}</option>`,
      )
      .join("");
  $("#mode").textContent = list.ai ? "AI 精讲已配置" : "本地学习";
  $("#nav").innerHTML = c
    ? `<div class="row"><b>${h(c.name)}</b><nav>${[
        ["scope", "资料与范围"],
        ["guide", "课程导读"],
        ["learn", "速成课堂"],
        ["history", "练习记录"],
      ]
        .map(([id, t]) => btn(t, id, "", tab === id ? "selected" : "link"))
        .join("")}</nav></div>`
    : "";
  $("#main").innerHTML = {
    new: create,
    scope: scopeView,
    guide: overview,
    learn: learn,
    history: historyView,
  }[tab]();
}
function create() {
  return `<section class="hero">
<div><small>期末突击学习空间</small><h1>从一份课件，<br>到独立做对一道题<span>。</span></h1>
<p>圈定考点，跟着例题走一遍，再用新题检验自己。</p>
${btn("体验示例课：Cache 地址划分 →", "demo", "", "ghost")}</div>
<svg viewBox="0 0 300 245" aria-hidden="true"><g transform="translate(150 123)" fill="none" stroke="#829a90">
${[35, 68, 101, 133].map((r) => `<circle r="${r}" stroke-dasharray="${r === 133 ? "3 6" : "0"}"/>`).join("")}
<path d="M-152 0H152 M0-130V130 M-96 96L96-96 M-96-96L96 96" opacity=".5"/>
<path d="M0 0L-32-96A101 101 0 0 1 94-37Z" fill="#ccfa78" opacity=".22" stroke="none"/>
<path d="M0 0L124-49" stroke="#d5ff85" stroke-width="2"/>
<g fill="#d5ff85" stroke="none"><circle r="6"/><circle cx="64" cy="-25" r="6"/><circle cx="-65" cy="77" r="4"/></g><circle cx="64" cy="-25" r="13" stroke="#d5ff85"/>
</g></svg></section>
<form id="upload" class="box"><small>新建课程</small><h2>带上你手里的资料</h2><a href="/library">批量导入文件夹、追加资料、粘贴截图或校对 OCR →</a><div class="cols"><label>课程名称<input name="name" required maxlength="90" placeholder="例如：计算机组成原理"></label><label>考试范围（留空为全部）<input name="scope" maxlength="500" placeholder="第1–6章，第4章不考浮点数"></label></div>
<label id="drop"><strong>＋ 选择文件或拖到这里</strong><span>PDF、PPT、Word、图片、ZIP、TXT、MD</span><input id="files" name="files" required multiple type="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.txt,.md,.jpeg,.jpg,.png,.webp,.zip,.bspot"><em id="chosen">单个 ≤ 50 MB · 文件夹、ZIP、粘贴截图请用资料中心</em></label>
<div class="row"><p>资料保存在本机。仅主动选用 AI 时，将摘要或所选段落交给已配置的服务。</p><button>解析课程资料 →</button></div></form>`;
}
function scopeView() {
  return `<div class="box"><small>01 / 核对输入</small><h2>资料与范围</h2>${c.files.map((f) => `<details ${f.warnings.length ? "open" : ""}><summary>${h(f.name)} · ${c.pages.filter((p) => p.file === f.id).length} 段</summary><p class="warn">${h(f.warnings.join("；") || "已读取文本，图片与公式请核对原文。")}</p></details>`).join("")}
<form id="scope" class="row"><input name="scope" value="${h(c.scope)}" placeholder="第1～6章，第4章不考浮点数"><button class="ghost">重新识别</button></form>
<p>用逗号分开条件。按文字匹配的排除项会排除整段，复杂范围请手动核对。可先点文件名读原文。</p></div>
<form id="confirm" class="box"><div class="row"><h2>确认纳入内容</h2><div>${btn("全选", "all", "", "link") + btn("清空", "none", "", "link")}</div></div>
${c.pages.map((p) => `<div class="part"><label><input type="checkbox" name="ids" value="${p.id}" ${p.on ? "checked" : ""}><b>${p.ch ? "第 " + p.ch + " 章" : "章号未知"}</b> · ${h(p.reason)}</label><p>${h(p.text.slice(0, 90))}</p>${ref(p)}</div>`).join("")}
<div class="row sticky"><b id="count">已选 ${c.pages.filter((p) => p.on).length} 段</b><button>确认范围，生成导读 →</button></div></form>`;
}
function overview() {
  let cards = c.groups.flatMap((g) => g.cards),
    top =
      cards.find((k) => /直接映[射像]|入栈|出栈/.test(c.pages[k.id].text)) ||
      cards.find((k) => c.pages[k.id].text.length > 45) ||
      cards[0];
  return `<section class="hero"><div><small>02 / 课程导读 · ${cards.length} 段资料</small><h2>从「${h(top.title)}」开始</h2><p>先了解 ${h(
    c.groups
      .slice(0, 5)
      .map((g) => g.cards[0].title)
      .join(" → "),
  )}。<br>每学一段，先看例题，再合上资料自己做。</p>${c.lesson ? btn("继续上次学习 →", "learn") : btn("开始第一节 →", "open", top.id)}</div></section>
<section class="box"><div class="row"><small>课前准备</small>${list.ai ? btn("生成 AI 导读与首章精讲", "overview", "", "ghost") : ""}</div>${c.overview ? `<h2>课程导读</h2><p>${h(c.overview.orientation)}</p><ol>${c.overview.route.map((x) => "<li>" + h(x) + "</li>").join("")}</ol><h3>首章精讲</h3><p>${h(c.overview.chapter)}</p><ul>${c.overview.essentials.map((x) => "<li>" + h(x) + "</li>").join("")}</ul><em>AI 依据章节标题与首章摘要生成，请对照下方原文。</em>` : "<p>下方为原文自动摘录，顺序参考重点词与练习线索，不代表考试概率。</p>"}</section>${c.groups
    .map(
      (
        g,
      ) => `<section class="box"><small>${h(g.name)} · 速成讲义</small><h2>${h(g.cards[0].title)}</h2><p>${h(g.summary)}</p><ol>${g.notes.map((x) => `<li>${h(x.body)} <em>来源 #${x.id + 1}</em></li>`).join("")}</ol>
${g.cards.map((k) => `<div class="part"><div class="row"><div><em>#${k.id + 1} · ${k.reason}</em><h3>${h(k.title)}</h3></div>${btn("学习这一段 →", "open", k.id, "ghost")}</div>${ref(c.pages[k.id])}</div>`).join("")}</section>`,
    )
    .join("")}`;
}
function learn() {
  const l = c.lesson,
    p = c.pages[c.active],
    q = l.question;
  let content = "";
  if (l.stage === "lesson") {
    const ex = l.example;
    content = `<p class="intro">${h(l.intro)}</p><ol>${l.points.map((s) => `<li>${h(s)}</li>`).join("")}</ol>${ref(p)}
 ${
   ex
     ? `<article><small>例题拆解</small><h3>${h(ex.prompt)}</h3><ol>${[
         ...ex.steps,
       ]
         .reverse()
         .map((x) => `<li>${h(x)}</li>`)
         .join(
           "",
         )}</ol><strong>${ex.fields.map((f, i) => h(f) + "：" + h(ex.answers[i])).join("　")}</strong></article>`
     : ""
 }
 <div class="row">${list.ai ? btn("生成本段 AI 精讲", "ai", p.id, "ghost") : btn("换一段资料", "guide", "", "link")}${ex ? btn("独立做一道新题 →", "practice") : ""}</div>`;
  } else if (l.stage === "practice")
    content = `<article><small>${l.repeat ? "题库已轮完 · 本题为重练" : l.index ? "换题验证" : "独立练习"}</small><h3>${h(q.prompt)}</h3></article>
 <form id="answer"><div class="cols">${q.fields.map((f) => `<label>${h(f)}<input required name="answers" maxlength="300" autocomplete="off"></label>`).join("")}</div><div class="row">${btn("回看讲义", "review", "", "link")}<button>提交答案 →</button></div></form>`;
  else {
    const { errors, answers, correct } = l.result;
    content = `<article><small>${errors.length ? "需要补习 · " + errors.length + " 处待修正" : "本题答对 · 不等于长期掌握"}</small><h3>${h(q.prompt)}</h3><p>你的答案：${h(answers.join(" / "))}　参考答案：${h(correct.join(" / "))}</p>
 ${errors.map((e) => `<h3>${h(e.name)}：${h(e.given)} → ${h(e.answer)}</h3><p>${h(e.help)}</p>`).join("") || "可以再用一道题检查自己，或回到课程导读。"}</article>
 <div class="row">${btn("回看讲义", "review", "", "ghost") + btn(errors.length ? "已补习，换题验证 →" : "继续练习 →", "next")}</div>`;
  }
  return `<section class="box"><small>03 / ${h(l.source)}</small><h2>${h(l.concept)}</h2>${content}</section>`;
}
function historyView() {
  return `<section class="box"><small>04 / 本机学习档案</small><h2>练习记录</h2><p>${c.first ? "从导入到首次打开讲义：" + Math.round((c.first - c.start) / 1000) + " 秒 · " : ""}共 ${c.history.length} 次提交</p>${
    [...c.history]
      .reverse()
      .map(
        (r) =>
          `<div class="part"><em>${new Date(r.at).toLocaleString()} · ${r.repeat ? "重练" : "首次作答"}</em><h3>${h(r.title)} · ${r.errors.length ? "需补习" : "正确"}</h3><p>${h(r.prompt)}</p>你的答案：${h(r.answers.join(" / "))}　参考：${h(r.correct.join(" / "))}${r.errors.map((x) => `<p>${h(x.help)}</p>`).join("")}</div>`,
      )
      .join("") || "完成一道独立练习后，这里会保留答案和补习记录。"
  }</section>`;
}
async function action(action, params = {}, next = "learn") {
  c = await api("action", {
    course: c.id,
    version: c.version,
    action,
    ...params,
  });
  show(next);
}
async function load(id) {
  c = id ? await api("course?id=" + id) : null;
  show(!c ? "new" : !c.groups.length ? "scope" : c.lesson ? "learn" : "guide");
}
async function upload(data) {
  c = await api("upload", data);
  list = await api("list");
  show("scope");
}
document.onclick = (e) => {
  let b = e.target.closest("[data-act]");
  if (!b) return;
  let a = b.dataset.act,
    id = Number(b.dataset.id);
  run(
    async () => {
      if (a === "demo") {
        let f = new FormData();
        f.set("name", "示例 · 计算机组成原理");
        f.set("scope", "第1～3章");
        f.set("demo", "1");
        return upload(f);
      }
      if (a === "new") return load();
      if (a === "all" || a === "none") {
        document
          .querySelectorAll("[name=ids]")
          .forEach((x) => (x.checked = a === "all"));
        return count();
      }
      if (["scope", "guide", "history", "learn"].includes(a)) {
        if ((a === "learn" && !c.lesson) || (a === "guide" && !c.groups.length))
          throw Error("请先确认范围，并在导读中选择学习内容。");
        return show(a);
      }
      if (
        a === "ai" &&
        !confirm("将本段文字发至配置的模型服务，并替换本段讲义。保留历史记录。")
      )
        return;
      if (a === "overview") {
        if (
          !confirm(
            "向已配置的 AI 服务发送已选章节标题与首章摘录，生成导读和首章讲义？",
          )
        )
          return;
        return action(a, {}, "guide");
      }
      return action(a, { id });
    },
    a === "overview" || a === "ai",
  );
};
document.onsubmit = (e) => {
  e.preventDefault();
  let f = new FormData(e.target);
  run(() => {
    switch (e.target.id) {
      case "upload":
        return upload(f);
      case "scope":
        return action("scope", { scope: f.get("scope") }, "scope");
      case "confirm":
        return action("confirm", { ids: f.getAll("ids").map(Number) }, "guide");
      case "answer":
        return action("answer", { answers: f.getAll("answers") });
    }
  });
};
function count() {
  $("#count").textContent =
    "已选 " + document.querySelectorAll("[name=ids]:checked").length + " 段";
}
document.onchange = (e) => {
  if (e.target.id === "switch") run(() => load(e.target.value));
  if (e.target.name === "ids") count();
  if (e.target.id === "files") {
    let fs = [...e.target.files];
    $("#chosen").textContent = fs.map((f) => f.name).join(" · ");
    if (fs.length && !$("[name=name]").value)
      $("[name=name]").value = fs[0].name.replace(/\.[^.]+$/, "").slice(0, 90);
  }
};
run(async () => {
  list = await api("list");
  await load(
    new URLSearchParams(location.search).get("course") || list.courses[0]?.id,
  );
});
