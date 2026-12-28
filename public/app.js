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
  `<details><summary data-source="${p.id}">查阅原文 · ${src(p)}</summary><pre>${h(p.text)}</pre><a href="/api/file?course=${c.id}&id=${p.file}">下载原始文件 ↓</a> · <a href="/library?id=${c.id}&file=${p.file}&part=${p.partIndex || 0}">去资料中心核对原页 →</a></details>`;
let pending = Promise.resolve();
function background(params) {
  const course = c;
  const write = pending.then(async () => {
    const result = await api("action", {
      course: course.id,
      version: course.version,
      ...params,
    });
    course.version = result.version;
  });
  pending = write.catch((e) => {
    $("#notice").textContent = e.message;
    $("#notice").hidden = false;
  });
  return write;
}
async function api(path, body) {
  let res = await fetch(
    "/api/" + path,
    body
      ? {
          method: "POST",headers:{"X-Provider":list?.provider?.epoch||""},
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
    await pending;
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
  clearInterval(labClock);clearTimeout(labAuto);
  tab = next;
  history.replaceState(null, "", c ? "/?course=" + c.id : "/");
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
  document.querySelector("header").hidden=!!c?.lab;
  if(c?.lab){
    $("#nav").innerHTML="";
    $("#main").innerHTML=labRoom(c.lab);
    watchLab();
    return;
  }
  $("#nav").innerHTML = c
    ? `<div class="row"><b>${h(c.name)}</b><nav>${[
        ["scope", "资料与范围"],
        ["guide", "课程导读"],
        ["lab","独立挑战"],["reader","整章复习"],["tutor","速成教材"],
        ["map", "考点地图"],
        ["plan", "突击计划"],
        ["radar", "盲区复习"],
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
    lab:labHome,
    reader:readerView,
    tutor: tutorView,
    map: mapView,
    plan: planView,
    radar: radarView,
    learn: learn,
    history: historyView,
  }[tab]();
  if (!c?.practicing && c?.groups?.length && ["guide","learn","plan"].includes(tab)) {
    const due=c.topics.filter(t=>t.due && t.due<=Date.now());
    if (due.length) {
      const repair=due.filter(t=>t.state==="需补习").length;
      $("#main").insertAdjacentHTML("afterbegin",`<aside class="tip row"><b>今日待办 · 补习 ${repair} 项，换题或复测 ${due.length-repair} 项</b>${btn("查看待办","radar","","link")}</aside>`);
    }
  }
  if ($("#answer")) {
    const item = sessionStorage.getItem(draftId());
    const saved = item ? JSON.parse(item) : c.lesson;
    $("#answer [name=confidence]").value = saved.confidence || "0";
    $("#answer [name=reason]").value = saved.reason ?? c.lesson.reason ?? "";
    showReasonPrompt();
    document
      .querySelectorAll("#answer [name=answers]")
      .forEach((field, i) => (field.value = saved.draft[i] ?? ""));
    if (
      item &&
      (JSON.stringify(saved.draft) !== JSON.stringify(c.lesson.draft) ||
        (saved.reason||"") !== (c.lesson.reason||"") ||
        saved.confidence !== (c.lesson.confidence || 0))
    )
      background({ ...draft(), action: "draft" });
  }
}
function create() {
  return `<section class="hero">
<div><small>期末突击学习空间</small><h1>从一份课件，<br>到独立做对一道题<span>。</span></h1>
<p>圈定考点，安排剩余时间，再用新题检验自己。</p>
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
  return `<div class="box"><small>01 / 核对输入</small><h2>资料与范围</h2>${c.files.map((f) => `<details ${f.warnings.length ? "open" : ""}><summary>${h(f.name)} · ${h(f.report.status)} · ${c.pages.filter((p) => p.file === f.id).length} 段</summary><p class="warn">${h([f.report.reason, ...f.warnings].join("；"))}</p></details>`).join("")}
<form id="scope" class="row"><input name="scope" value="${h(c.scope)}" placeholder="第1～6章，第4章不考浮点数"><button class="ghost">重新识别</button></form>
<p>可填写「只考 3.2」或「第1～6章，第4章不考浮点数」。排除标题会沿用到下一处章节标题，请核对未标明小节的续页。</p></div>
<form id="confirm" class="box"><div class="row"><h2>确认纳入内容</h2><div>${btn("全选", "all", "", "link") + btn("清空", "none", "", "link")}</div></div>
${c.pages.map((p) => `<div class="part"><label><input type="checkbox" name="ids" value="${p.id}" ${p.unverified ? "disabled" : ""} ${p.on ? "checked" : ""}><b>${p.section || (p.ch ? "第 " + p.ch + " 章" : "章号未知")}</b> · ${h(p.reason)}${p?.chapterAuto ? " · 自动归章（题型特征与 " + p.chapterAuto.count + " 份同类资料一致，可手动校准）" : ""}${p.chapterHint ? " · 同类考法候选（未自动纳入）：" + p.chapterHint.map(x => "第" + x.ch + "章 " + x.count + "份来源").join("、") : ""}${p.unverified ? " · 待校对，仅阅读" : ""}</label><p>${p.hidePreview ? "含练习原题，展开后将记录查看。" : h(p.text.slice(0, 90))}</p>${ref(p)}</div>`).join("")}
<div class="row sticky"><b id="count">已选 ${c.pages.filter((p) => p.on).length} 段</b><button>确认范围，生成导读 →</button></div></form>`;
}
function firstUnit(topics) {
  const byId = new Map(topics.map(t => [t.id,t]));
  const visited = new Set();
  function ready(t) {
    if (!t || t.missing || visited.has(t.id)) return null;
    visited.add(t.id);
    for (const id of t.needed) {
      const pre = byId.get(id);
      if (pre?.state !== "已复测") return ready(pre);
    }
    return t;
  }
  for (const t of topics.filter(t=>t.method && t.canPractice && t.state !== "已复测")) {
    const next = ready(t);
    if (next) return next;
  }
  return topics.find(t=>!t.missing && !t.needed.length) || topics[0];
}
function courseThread() {
  const byPage = new Map(c.topics.flatMap(t => t.refs.map(r=>[r.id,t])));
  const methods = new Set(c.topics.map(t => t.method));
  const connections = [];
  if (methods.has("nfa"))
    connections.push("词法分析要把字符识别成一个个单词。把 NFA 的多种可能位置合成一个 DFA 状态，就能按输入字符一步步确定下一站。");
  if (methods.has("ll") && methods.has("first"))
    connections.push("语法分析要判断符号序列能否按文法组成句子。先算 FIRST 和 FOLLOW，再用它们决定 LL(1) 分析表的每个格子填哪条产生式。");
  if (methods.has("nfa") && methods.has("ll"))
    connections.push("两者的接口是词法分析产生的单词序列：前一步切分，后一步检查结构。");
  if (methods.has("cacheHit") && methods.has("cacheTime"))
    connections.push("先由访问记录算出未命中比例，再用未命中代价解释平均访问时间。");
  if (methods.has("ohm") && methods.has("series"))
    connections.push("串联时先把电阻相加，再用欧姆定律把总电压和总电阻换成电流。");
  const byId = new Map(c.topics.map(t => [t.id,t]));
  const rows = c.groups.map(g=>{
    const topics = [...new Set(g.cards.map(x=>byPage.get(x.id)).filter(Boolean))];
    const main = topics.filter(t=>t.method && t.hint).slice(0,2);
    const line = main.length ? main.map(t=>{
      const needs=t.needed.map(id=>byId.get(id)).filter(Boolean);
      const before=needs.length ? "（先学"+needs.map(x=>h(x.name)).join("、")+"）" : "";
      return h(t.name)+before+"："+h(t.blockReason || t.hint);
    }).join(" ") :
      "先读「"+h(g.cards[0].title)+"」，对照原文复述它的用途和成立条件。";
    return "<li><b>"+h(g.name)+"</b> · "+line+"</li>";
  });
  return '<section class="box"><small>本地导读 · 按当前范围整理</small><h2>这门课怎么学</h2><p>'+connections.map(h).join(" ")+'</p><ol>'+rows.join("")+'</ol><p>每节先看例题，再合上讲义独立做一道不同的题。重做原题只用于纠错。</p></section>';
}
function overview() {
  const task = nextTask(),
    top = c.topics.find((t) => t.id === task?.topic) || firstUnit(c.topics);
  if (!top) return '<section class="box">请先确认范围。</section>';
  const active = c.lesson && c.lesson.stage !== "result";
  return `<section class="hero course-intro"><div><small>${task ? "计划中的下一项" : "课程导读 · " + c.groups.length + " 组资料"}</small>
  <h2>${active ? "继续「" + h(c.lesson.concept) + "」" : "从「" + h(top.name) + "」开始"}</h2>
  <p>${active ? "上次的学习位置已保留。" : h(task?.reason || top.reason) + " · 预计 " + (task?.minutes || top.minutes) + " 分钟"}</p>
  ${active ? btn("继续上次学习 →", "learn") : top.missing ? btn("核对缺少的前置", "map") : task?.review ? btn("开始复测 →", "train", task.page) : btn(task ? "开始任务 →" : "开始第一节 →", "startTask", top.page)}
  </div><div class="course-score"><strong>${stats().done}<span> / ${stats().all}</span></strong><em>曾独立答对的考点</em></div></section>
  ${shortcuts()}
  ${courseThread()}
<section class="box"><div class="row"><small>课前准备</small>${btn("从第一节开始系统复习","readPart",0)}${list.ai ? btn("生成 AI 导读与首章精讲", "overview", "", "ghost") : ""}</div>${c.overview ? `<h2>课程导读</h2><p>${h(c.overview.orientation)}</p><ol>${c.overview.route.map((x) => "<li>" + h(x) + "</li>").join("")}</ol><h3>首章精讲</h3><p>${h(c.overview.chapter)}</p><ul>${c.overview.essentials.map((x) => "<li>" + h(x) + "</li>").join("")}</ul><em>AI 依据章节标题与首章摘要生成，请对照下方原文。</em>` : "<p>下方为原文自动摘录，顺序参考重点词与练习线索，不代表考试概率。</p>"}</section>${c.groups
    .map(
      (
        g,
      ) => `<section class="box"><small>${h(g.name)} · 速成讲义</small><h2>${h(g.cards[0].title)}</h2><p>${h(g.summary)}</p><ol>${g.notes.map((x) => `<li>${h(x.body)} <em>来源 #${x.id + 1}</em></li>`).join("")}</ol>
${g.cards.map((k) => `<div class="part"><div class="row"><div><em>#${k.id + 1} · ${k.reason}</em><h3>${h(k.title)}</h3></div>${btn("学习这一段 →", "open", k.id, "ghost")}</div>${ref(c.pages[k.id])}</div>`).join("")}</section>`,
    )
    .join("")}`;
}
// Only the current lesson gets this self-check. Reopening recomputes the
// evidence from the current scope, without creating a practice attempt.
function prerequisitePanel(lesson) {
  if (lesson.method !== "ll") return "";
  const target = c.topics.find(t => t.method === "ll" && t.refs.some(r => r.id === c.active));
  if (!target) return "";
  const base = c.topics.find(t => t.method === "first" && target.needed.includes(t.id));
  if (!base && !target.bridge)
    return target.blockReason ? `<aside class="tip">${h(target.blockReason)}</aside>` : "";
  const page = c.pages[base?.page ?? target.bridge.page];
  if (!page || page.unverified) return "";
  const reason = base?.state === "已复测" ? "独立答对后已通过间隔复测，可跳过本次补课。"
    : base?.state === "待复测" ? "已独立答对，可暂跳本次补课，仍需间隔复测。" : "";
  if (reason) return `<aside class="tip">FIRST / FOLLOW · ${reason}${ref(page)}</aside>`;
  return `<section class="box" id="precheck"><small>填表前先试一题 · 不计入独立成绩</small>
    <p>${target.bridge ? "仅为理解，不计考点。短测包含在 5 分钟补课内。" : "先判断候选式能否推出空串，再选填表的列。"}</p>
    <div class="part">${preQuestion(0)}</div>
    <details class="reminder"><summary>补习 FIRST / FOLLOW</summary>
      <p>${h(target.bridge?.text || "从左往右找可能的首终结符。遇到可空符号要继续向后看。只有整个候选式可空，才把左部 FOLLOW 中的符号也作为填表列。")}</p>
      ${ref(page)}</details></section>`;
}
const preChecks = [
  {prompt:"A → a | ε，b 是终结符。FIRST(A b) 是什么？", choices:["{a, ε}", "{a, b}"], answer:1,
    why:"A 可消失，后面的 b 就能打头。b 不能消失，所以整个串不可空。"},
  {prompt:"A → c | ε，FOLLOW(A) = {d}。A → ε 填入哪一列？", choices:["d 列", "ε 列"], answer:0,
    why:"ε 不占输入列。这个候选式可空，要看 FOLLOW(A)，因此选 d 列。"},
];
function preQuestion(i) {
  const item = preChecks[i];
  return `<b>${h(item.prompt)}</b><div class="row">${item.choices.map((v,j) =>
    btn(v,"preAnswer",i+":"+j,"ghost")).join("")}</div><p role="status"></p>`;
}
function checkpoint(path) {
  if (!path) return "";
  return `<article><small>跟做自检 · 可反复试，不计入独立成绩</small>
    ${path.checks.map((item,i)=>`<div class="part"><b>${h(item.question)}</b>
      <div class="row">${item.choices.map((choice,j)=>btn(choice,"checkpoint",i+":"+j,"ghost")).join("")}</div>
      <p role="status"></p></div>`).join("")}</article>`;
}
function diagnosisPanel(r) {
  const d = r.diagnosis;
  if (!d) return "";
  return `<aside class="tip"><b>${d.repeated?"同一步再次出错 · 换一种讲法":"疑似错因 · 可更正"}</b>
    <p>依据：${h(d.field)} 出错，${r.confidence>=3?"提交时较有把握":r.confidence?"提交时把握不足":"未记录把握"}。系统推测：${h(d.cause)}。</p>
    ${d.probe?`<div class="part"><strong>错因小测 · 不计独立成绩</strong><p>${h(d.probe.question)}</p>
      ${d.proof?`<p>你选了：${h(d.probe.choices[d.proof.choice])} · ${d.proof.pass?"规则判断正确，回查原题条件。":"这条规则还需补习。"}${h(d.proof.why)}</p>`:d.probe.choices.map((v,i)=>btn(v,"probe",i,"ghost")).join("")}</div>`:""}
    <label>我的判断 <select id="cause">${d.options.map(v=>`<option ${v===(d.corrected||d.cause)?"selected":""}>${h(v)}</option>`).join("")}</select></label>
    ${btn("更新错因","diagnosis","","ghost")}
    <p>${d.corrected?"已更正为 "+h(d.corrected)+"。":""}下一步：${h(d.advice)}</p></aside>`;
}
function notationView(notes) {
  if (!notes?.length) return "";
  return `<section class="part notation"><small>课程原文 · 本章术语和符号</small>
    <p>课件释义排在前面。不同资料的用法请分别核对，作答时按题干约定。</p>
    ${notes.map(n=>`<details ${n.conflict || n.direct ? "open" : ""}>
      <summary>${h(n.term)} · ${n.conflict ? "释义有差异，请核对" : h(n.refs[0].meaning)}</summary>
      ${n.refs.map(r=>{
        const p=c.pages[r.id];
        return `<p>「${h(r.quote)}」${r.local && r.local!==n.term ? "　同一含义在本地文法练习中记作 "+h(r.local) : ""}<br>
        <a href="/library?id=${c.id}&file=${p.file}&part=${r.part}">${h(r.role)} · ${h(p.name)} · ${h(r.loc)} ↗</a></p>`;
      }).join("")}
      ${n.total>n.refs.length ? "<em>共 "+n.total+" 处，列出前 10 处。</em>" : ""}
    </details>`).join("")}</section>`;
}
function showReasonPrompt(){
  const confidence=+$("#answer [name=confidence]").value;
  $("#reasonPrompt").textContent = confidence >= 3 ? "哪条条件让你有把握？" : confidence ? "最不确定的是哪一步？" : "写下你的判断依据";
}
function reflectionSummary(r) {
  const s=r.reflection;
  const reason=r.reasoning?.reason;
  return (reason ? `<p>提交或查看解析前的理由　${h(reason)}</p>` : "") + (!s?"":`<div class="part">
    <p>我的复述　${h(s.text)}</p><em>${h(s.coverage)}</em>
    ${s.followup?`<p>AI 追问　${h(s.followup)}</p>${s.reply?`<p>我的回应　${h(s.reply)}</p>`:""}`:s.fallback?"<p>模型未返回可用追问，继续使用本地题。</p>":""}
    ${s.turns.map(t=>`<p><b>${h(t.type)} · ${t.pass?"判断正确":"再想想"}</b>　${h(t.question)}</p>
      <p>我选了「${h(t.choice)}」，理由是「${h(t.text)}」</p><p>${h(t.why)}</p>`).join("")}
    ${s.summary?`<p class="tip">${h(s.summary)}</p><b>${s.validation?(s.validation.correct?"后续独立新题答对":"后续独立新题仍需补习"):"待有把握地独立完成同一段的新题"}</b>`:""}
  </div>`);
}
function reflectionPanel(l){
  const r=l.result,s=r.reflection;
  if(!l.reflectPrompt)return reflectionSummary(r);
  return `<details class="reflect" ${s?"open":""}><summary>反向课堂 · 讲给我听</summary>
    <p>${h(l.reflectPrompt)}</p>${reflectionSummary(r)}
    ${s?.summary?"":`<form id="reflect">
      ${s?.followup && !s.turns.length?'<label>回应 AI 追问（选填，仅保存在本机）<textarea name="reply" rows="2" maxlength="600"></textarea></label>':""}
      ${s?`<h3>${h(s.next.type)}</h3><p>${h(s.next.question)}</p>
      ${s.next.choices.map((x,i)=>`<label><input type="radio" name="choice" required value="${i}"> ${h(x)}</label>`).join("")}`:""}
      <label>${s?"说说你为什么这样判断":"用自己的话讲一遍"}<textarea rows="3" name="text" required maxlength="600"></textarea></label>
      ${!s&&list.ai?'<label><input type="checkbox" name="ai"> 额外请 AI 追问。会把本次复述和讲解主题发送到已配置的模型，请勿填写隐私信息。</label>':""}
      <div class="row"><button>${s?"提交判断和理由":"开始追问"}</button><em>只核对选项。复述和追问不改变成绩。</em></div>
    </form>`}
  </details>`;
}
function learn() {
  const l = c.lesson,
    p = c.pages?.[c.active],
    q = l.question;
  let content = "";
  if (l.stage === "lesson") {
    const ex = l.example;
    const f = l.foundation;
    const foundation = prerequisitePanel(l) + notationView(l.reading) + (f ? `<section class="box"><small>零基础起步 · 本地讲解</small><p>${h(f.plain)}</p>
      ${l.path?`<p>为什么先学：${h(l.path.need)}</p>
      <details><summary>换个讲法 · 类比与推导</summary><p>${h(l.path.contrast)}</p><p>${h(l.path.deep)}</p><b>不能照搬的情况</b><p>${h(l.path.boundary)}</p></details>
      ${l.path.notation.map(n=>'<p class="tip">'+h(n)+'</p>').join("")}`:""}
      <details><summary>读懂符号和术语</summary><p>${h(f.terms)}</p></details>
      <details><summary>什么时候用，第一步做什么</summary><p>${h(f.use)}</p><p>${h(f.inputs)}</p><ol>${f.steps.map(s=>"<li>"+h(s)+"</li>").join("")}</ol><p>自查：${h(f.check)}</p></details></section>` : "");
    content = `${foundation}${l.remedy ? `<aside class="tip"><strong>补习错步 · ${h(l.remedy.field)}</strong>${l.remedy.alternate?`<p><b>换一种方法：</b>${h(l.remedy.alternate)}</p>`:""}<p>${h(l.remedy.advice)}</p><p>${h(l.remedy.rule)}</p><p>${h(l.remedy.check)}</p><em>原答案已保留。此次重做单独记录，下一道新题再验证。</em></aside>` : ""}${l.explanation ? `<aside class="ai-note"><small>AI 补充讲解 · 请对照原文</small><h3>${h(l.explanation.title)}</h3><p>${h(l.explanation.intro)}</p><ul>${l.explanation.points.map((t) => "<li>" + h(t) + "</li>").join("")}</ul></aside>` : ""}<small>${l.method==="recall"?"原文提炼":"本地补充讲义 · 与课程出处分列"}</small><p class="intro">${h(l.intro)}</p><ol>${l.points.map((s) => `<li>${h(s)}</li>`).join("")}</ol>${ref(p)}
 ${
   ex
     ? `<article><small>例题拆解</small><h3>${h(ex.prompt)}</h3><ol>${[
         ...(l.method === "cache" ? [...ex.steps].reverse() : ex.steps),
       ]
         .map((x) => `<li>${h(x)}</li>`)
         .join(
           "",
         )}</ol><strong>${ex.fields.map((f, i) => h(f) + "：" + h(ex.answers[i])).join("　")}</strong></article>`
     : ""
 }
 ${checkpoint(l.path)}
 <div class="row">${btn("本段教材与变式","tutor",p.id,"ghost")}${list.ai ? btn("生成本段 AI 精讲", "ai", p.id, "ghost") : btn("换一段资料", "guide", "", "link")}${ex ? btn(l.resume ? "回到原题 →" : l.freshCount ? "独立做一道新题 →" : "新题已用完，重练旧题", "practice") : btn("查看复习计划", "plan")}</div>`;
  } else if (l.stage === "practice")
    content = `<article><small>${l.answerSeen ? "已看同题答案 · 仅作练习" : l.repeat || l.promptSeen ? "已见题 · 本次重练" : l.helpLevel ? "已使用帮助" : l.index ? "换题验证" : "独立练习"}</small><h3>${h(q.prompt)}</h3></article>
    ${
      l.hints.length && !l.hintsHidden
        ? `<aside class="tip">${l.hints.map((x) => `<p><strong>${h(x.title)}</strong>　${h(x.text)}</p>`).join("")}
      <div class="row">${l.nextHint ? btn("下一步 · " + l.nextHint, "hint", "", "ghost") : ""}${btn("收起提示，返回原题", "toggleHints", "", "link")}</div></aside>`
        : ""
    }
    ${l.solution ? `<article><strong>参考答案：${h(l.solution.answers.join(" / "))}</strong><ol>${l.solution.steps.map((s) => "<li>" + h(s) + "</li>").join("")}</ol></article>` : ""}
    ${l.canSwap ? btn("换一道未见题","swapUnseen","","ghost") : ""}
    <form id="answer"><div class="cols">${q.fields.map((f, i) => `<label>${h(f)}<input required name="answers" maxlength="300" autocomplete="off" value="${h(l.draft[i])}"></label>`).join("")}</div>
    <label>提交前有多大把握？ <select name="confidence"><option value="0">暂不记录</option><option value="1">完全靠猜</option><option value="2">不太确定</option><option value="3">比较确定</option><option value="4">非常确定</option></select></label>
    <label><span id="reasonPrompt"></span>（可选）<textarea rows="2" name="reason" maxlength="300" ${l.solution?"readonly":""}></textarea></label>
    ${l.planned ? '<label>本题实际用时（分钟）<input type="number" name="minutes" min="1" max="1440" placeholder="留空按打开题目至提交计时，含离开时间"></label>' : ""}
    <div class="row practice-actions"><div>${!l.hints.length ? btn("看不懂题 · 第一步", "hint", "", "ghost") : l.hintsHidden ? btn("展开提示", "toggleHints", "", "ghost") : ""}${btn("回看讲义", "review", "", "link")}${l.solution ? "" : btn("查看本题解析", "solution", "", "link")}</div><button>提交答案 →</button></div></form>`;
  else {
    const { errors, answers, correct, steps, independent, confidence } =
      l.result;
    content = `<article><small>${errors.length ? "需要补习 · " + errors.length + " 处待修正" : "本题答对 · 不等于长期掌握"}</small>
      <h3>${h(q.prompt)}</h3><p>你的答案：${h(answers.join(" / "))}　参考答案：${h(correct.join(" / "))}</p>
      ${errors.map((e) => `<h3>${h(e.name)}：${h(e.given)} → ${h(e.answer)}</h3><p>${h(e.help)}</p>`).join("")}
      ${steps?.length ? `<details><summary>查看完整步骤</summary><ol>${(l.method === "cache" ? [...steps].reverse() : steps).map((t) => "<li>" + h(t) + "</li>").join("")}</ol></details>` : ""}</article>
      ${diagnosisPanel(l.result)}
      ${reflectionPanel(l)}
      <p class="tip">${errors.length ? (confidence >= 3 ? "先核对自己选用的方法与适用条件，再做一题。" : "先回看出错的这一步，再独立换题验证。") : confidence === 2 && independent ? "答对但不太确定，先独立换题验证，不必重学整节。" : !independent || confidence === 1 ? "需要再用未见过的题目独立验证。" : l.result.delayed ? "本次间隔复测通过。" : c.exam && c.history.at(-1).at + 86400000 >= c.exam.exam ? "距考试不足一次完整的 24 小时间隔，考前无法完成延迟复测。" : "24 小时后可复测，具体安排请查看突击计划。"}</p>
      <div class="row">${(errors.length ? btn("补习错步并重做原题", "remedy", "", "ghost") : btn("回看讲义", "review", "", "ghost")) + btn("查看盲区", "radar", "", "link") + btn(!l.freshCount ? "新题已用完，重练旧题" : errors.length ? "已补习，换题验证 →" : "继续练习 →", "next")}</div>`;
  }
  return `<section class="box"><small>${l.stage === "practice" ? "使用提示、回看讲义或查看解析后，本题不计独立通过" : h(l.source)}</small><h2>${l.stage === "practice" ? "试着自己做一遍" : h(l.concept)}</h2>${content}</section>`;
}
function draftId() {
  return ["draft", c.id, c.lesson.started, c.lesson.key].join(":");
}
function draft() {
  const form = new FormData($("#answer"));
  return {
    draft: form.getAll("answers"),
    reason: form.get("reason"),
    confidence: +form.get("confidence"),
    key: c.lesson.key,
  };
}
function attemptLabel(r) {
  if (!r.verified) return "旧记录 · 未核验";
  return (
    [
      r.repeat ? "重练" : r.promptSeen ? "已见题" : "",
      r.hintUsed || r.helpLevel === 1 ? "提示" : "",
      r.manual ? "查阅手册" : "",
      r.reviewed ? "回看讲义" : "",
      r.answerSeen ? "已看答案或解析" : "",
      r.confidence === 1 ? "猜测" : "",
    ]
      .filter(Boolean)
      .join(" · ") || (r.helpLevel ? "借助帮助" : "首次作答")
  );
}
function historyView() {
  return `<section class="box"><small>04 / 本机学习档案</small><h2>练习记录</h2><p>${c.first ? "从导入到首次打开讲义：" + Math.round((c.first - c.start) / 1000) + " 秒 · " : ""}共 ${c.history.length} 次提交</p>${
    [...c.history]
      .reverse()
      .map(
        (r) =>
          `<div class="part"><em>${new Date(r.at).toLocaleString()} · ${attemptLabel(r)}</em><h3>${h(r.title)} · ${!r.verified ? "未核验" : r.errors.length ? "需补习" : "正确"}</h3><p>${h(r.prompt)}</p>${r.source ? `<em>${h(r.source.name)} · ${h(r.source.loc)} · ${r.valid ? '<a href="/library?id=' + c.id + "&file=" + r.source.file + "&part=" + (r.source.part || 0) + '">核对原文</a> · ' : "来源已变化或不在范围 · "}${r.confidence ? ["", "猜测", "不确定", "比较确定", "非常确定"][r.confidence] : "把握未记录"} · ${Math.round(r.elapsed / 1000)} 秒</em><br>` : ""}${r.firstAnswers ? "首次填写：" + h(r.firstAnswers.join(" / ")) + "<br>" : ""}你的答案：${h(r.answers.join(" / "))}　参考：${h(r.correct.join(" / "))}${reflectionSummary(r)}${r.hintsUsed?.length?`<details><summary>用过的提示 · ${r.hintsUsed.length} 步</summary>${r.hintsUsed.map(x=>"<p>"+h(x.title)+" · "+h(x.text || "仅记录已查看，不展示答案")+"</p>").join("")}</details>`:""}${r.diagnosis?`<p>错步：${h(r.diagnosis.field)} · ${r.diagnosis.corrected?"自评":"推测"}：${h(r.diagnosis.corrected||r.diagnosis.cause)}。下一步：${h(r.diagnosis.advice)}</p>`:""}${r.errors.map((x) => `<p>${h(x.help)}</p>`).join("")}</div>`,
      )
      .join("") || "完成一道独立练习后，这里会保留答案和补习记录。"
  }</section>`;
}
async function action(action, params = {}, next = "learn") {
  const previous = action === "answer" ? draftId() : null;
  c = await api("action", {
    course: c.id,
    version: c.version,
    action,
    ...params,
  });
  if (previous) sessionStorage.removeItem(previous);
  show(next);
}
async function load(id) {
  c = id ? await api("course?id=" + id) : null;
  show(
    c?.lab ? "lab" : !c
      ? "new"
      : c.practicing
        ? "learn"
        : !c.groups.length
          ? "scope"
          : c.lesson
            ? "learn"
            : "guide",
  );
}
async function upload(data) {
  c = await api("upload", data);
  list = await api("list");
  show("scope");
}
document.onclick = (e) => {
  const original=e.target.closest("summary[data-paper]");
  if(original && !original.parentElement.open){
    e.preventDefault();
    const [paper,question]=original.dataset.paper.split(":").map(Number);
    if(!busy) background({action:"paperSource",paper,question}).then(
      ()=>original.parentElement.open=true,()=>{});
    return;
  }
  const source = e.target.closest("summary[data-source],summary[data-hint]");
  if (source && !source.parentElement.open) {
    e.preventDefault();
    const hint = source.hasAttribute("data-hint");
    if (!busy)
      background({
        action: hint ? "topicHint" : "source",
        id: +(hint ? source.dataset.hint : source.dataset.source),
      }).then(
        () => (source.parentElement.open = true),
        () => {},
      );
    return;
  }
  let b = e.target.closest("[data-act]");
  if (!b) return;
  let a = b.dataset.act,
    id = Number(b.dataset.id);
  run(
    async () => {
      if (a === "preRetry") {
        b.closest(".part").innerHTML = preQuestion(id);
        return;
      }
      if (a === "preAnswer") {
        const [i,j] = b.dataset.id.split(":").map(Number);
        const item = preChecks[i], ok = item.answer === j;
        const part = b.closest(".part");
        part.querySelector('[role="status"]').textContent =
          (ok ? "这一步正确，可以继续看填表示例。" : "先补习再换题。") + item.why;
        part.querySelector(".row").innerHTML = btn("换一道短测","preRetry",(i+1)%preChecks.length,"ghost");
        if (!ok) $("#precheck .reminder").open = true;
        return;
      }
      if(await cloudAction(a,id))return;
      if(a==="lab")return show("lab");
      if(a.startsWith("lab:"))return labAction(a.slice(4),id);
      if(a==="transfer")return compareCourses();
      if(["readPart","writeOne","writeChapter","writeCourse","deepBook","groupMethods"].includes(a))return readerAction(a,id);
      if(a==="reader")return show("reader");
      if (a==="tutor"){
        if(c.practicing || c.lesson?.stage==="paused")throw Error("请先完成进行中的练习");
        if(b.dataset.id!==""){sectionId=id;tutorCourse=c.id;}
        return show("tutor");
      }
      if(tutorActions.includes(a))return tutorAction(a,id);
      if (a === "checkpoint") {
        const [i,j] = b.dataset.id.split(":").map(Number);
        const item=c.lesson.path.checks[i];
        b.closest(".part").querySelector('[role="status"]').textContent =
          (item.answer===j?"这一步对了。":"再试一次。")+item.why;
        return;
      }
      if (a === "probe") return action(a,{choice:id});
      if (a === "diagnosis") return action(a,{cause:$("#cause").value});
      if (a === "repairTopic") return action(a,{id,attemptId:c.topics.find(t=>t.repairPage===id)?.attemptId});
      if (a === "demo") {
        let f = new FormData();
        f.set("name", "示例 · 计算机组成原理");
        f.set("scope", "第1～3章");
        f.set("demo", "1");
        return upload(f);
      }
      if (a === "new") return load();
      if (a === "undoEvidence") return action(a, {}, "map");
      if (a === "exportEvidence") {
        const ids = Array.from(document.querySelectorAll('[name=evidence]:checked'), x => Number(x.value));
        const { version, data } = await api("action", { course: c.id, version: c.version, action: a, ids });
        c.version = version;
        const link = document.createElement("a");
        link.download = "考点引用.json";
        link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 10000);
        return;
      }
      if (a === "previewEvidence") {
        const panel = $("#evidencePreview");
        panel.replaceChildren();
        const file = $("#evidenceFile").files[0];
        if (!file || file.size > 256 * 1024) throw Error("请选择不超过 256 KB 的 JSON 文件");
        const data = JSON.parse(await file.text());
        const { rows } = await api("action", { course: c.id, version: c.version, action: a, data });
        panel.innerHTML = rows.map(r => `<p>${src(c.pages[r.page])} · ${h(r.current)} → ${h(r.name)}</p>`).join("") +
          btn("确认应用归类", "applyEvidence");
        panel.payload = data;
        return;
      }
      if (a === "applyEvidence") return action(a, { data: $("#evidencePreview").payload }, "map");
      if (a === "manual") {
        const { version, markdown } = await api("action", {
          course: c.id,
          version: c.version,
          action: a,
        });
        c.version = version;
        const link = document.createElement("a");
        link.download = "考试常见题型与解题方法手册.md";
        link.href = URL.createObjectURL(
          new Blob([markdown], { type: "text/markdown;charset=utf-8" }),
        );
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 10000);
        return;
      }
      if (a === "all" || a === "none") {
        document
          .querySelectorAll("[name=ids]:enabled")
          .forEach((x) => (x.checked = a === "all"));
        return count();
      }
      if (a === "budget") {
        $("#schedule [name=budget]").value = id;
        return;
      }
      if (a === "swapUnseen") {
        if (draft().draft.some(v => v.trim())) throw Error("已有作答，请先提交");
        return action(a,{key:c.lesson.key});
      }
      if (a === "startTask") return action("open", { id, restart: true });
      if (a === "finish") {
        const text = prompt("这次阅读和复述用了几分钟？请输入整数。");
        if (text === null) return;
        return action(
          "finish",
          { topic: b.dataset.id, minutes: Number(text) },
          "plan",
        );
      }
      if (["hint", "review", "solution", "toggleHints"].includes(a))
        return action(a, c.practicing ? draft() : {});
      if (
        ["scope", "guide", "history", "learn", "map", "plan", "radar"].includes(
          a,
        )
      ) {
        if (c.practicing)
          return a === "learn" ? undefined : action("browse", draft(), a);
        if (a === "learn" && c.lesson?.stage === "paused") return load(c.id);
        if (["map", "plan", "radar"].includes(a) && !c.groups?.length)
          throw Error("请先确认范围，再开始安排复习。");
        if ((a === "learn" && !c.lesson) || (a === "guide" && !c.groups.length))
          throw Error("请先确认范围，并在导读中选择学习内容。");
        return show(a);
      }
      if (
        a === "ai" &&
        !confirm(
          "将本段文字发至配置的模型服务生成补充讲解？评分仍使用本地规则。",
        )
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
    a === "lab:ai" || a === "transfer" || a === "overview" || a === "ai" || (list.ai && tutorActions.includes(a) && a!=="checkVariation"),
  );
};
document.onsubmit = (e) => {
  e.preventDefault();
  let f = new FormData(e.target);
  run(() => {
    if (e.target.matches(".prereq")) {
      const required = f
        .get("required")
        .split(/[,，、\s]+/)
        .filter(Boolean)
        .map((n) => c.topics[Number(n) - 1]?.id);
      return action(
        "require",
        { topic: e.target.dataset.topicId, required },
        "map",
      );
    }
    if (e.target.matches(".rename"))
      return action(
        "label",
        { id: Number(e.target.dataset.id), name: f.get("title") },
        "map",
      );
    switch (e.target.id) {
      case "reflect": {
        const r=c.lesson.result;
        return action(r.reflection?"challenge":"explainBack",{
          attemptId:r.attemptId, text:f.get("text"), ai:f.has("ai"),
          choice:+f.get("choice"), turn:r.reflection?.turns.length, reply:f.get("reply")
        });
      }
      case "priority":
        return action(
          "priority",
          { roles: Number(f.get("roles")), papers: Number(f.get("papers")) },
          "map",
        );
      case "schedule":
        return action("plan", { config: planConfig(f) }, "plan");
      case "upload":
        return upload(f);
      case "scope":
        return action("scope", { scope: f.get("scope") }, "scope");
      case "confirm":
        return action("confirm", { ids: f.getAll("ids").map(Number) }, "guide");
      case "answer":
        return action("answer", {
          answers: f.getAll("answers"),
          reason:f.get("reason"),
          minutes: f.get("minutes") ? Number(f.get("minutes")) : undefined,
          confidence: +f.get("confidence"),
          key: c.lesson.key,
        });
    }
  });
};
function count() {
  $("#count").textContent =
    "已选 " + document.querySelectorAll("[name=ids]:checked").length + " 段";
}
document.oninput = (e) => {
  if (e.target.name==="confidence") showReasonPrompt();
  if(e.target.closest("#labDraft"))saveLabSoon();
  if (e.target.closest("#answer"))
    sessionStorage.setItem(draftId(), JSON.stringify(draft()));
  if (e.target.id === "evidenceFile") $("#evidencePreview").replaceChildren();
  if (e.target.id === "topicSearch") filterTopics();
};
document.onchange = (e) => {
  if (e.target.closest("#answer"))
    return background({ action: "draft", ...draft() });
  if (e.target.dataset.rank)
    return run(() =>
      action(
        "rank",
        { topic: e.target.dataset.rank, rank: e.target.value },
        "map",
      ),
    );
  if (["ability", "tier"].includes(e.target.id)) return filterTopics();
  if(e.target.id==="readerIndex"&&!busy)return readerAction("readPart",Number(e.target.value));
  if (e.target.id==="tutorSection" && !busy) {
    sectionId=Number(e.target.value);
    show("tutor");
  }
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
  refreshProvider();
  await load(
    new URLSearchParams(location.search).get("course") || list.courses[0]?.id,
  );
});
