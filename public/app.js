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
  history.replaceState(null, "", c ? "/?course=" + c.id + (next === "reader" && !c.lab ? "&view=reader" : "") : "/");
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
    $("#moreTools").innerHTML="";
    $("#nav").innerHTML="";
    $("#main").innerHTML=labRoom(c.lab);
    watchLab();
    return;
  }
  const ready = c && (c.practicing || c.groups?.length);
  $("#nav").innerHTML = ready ? navigation() : "";
  $("#moreTools").innerHTML = ready ? toolLinks() : "";
  $("#main").innerHTML = {
    new: create,
    scope: scopeView,
    guide: overview,
    lab:labHome,
    sprint:sprintHome,
    reader:readerView,
    tutor: tutorView,
    map: mapView,
    plan: planView,
    radar: radarView,
    learn: learn,
    history: historyView,
  }[tab]();
  if (tab === "scope") count();
  if (["scope","new"].includes(tab)) previewTiming();
  if (["reader","tutor","learn"].includes(tab) && !c.practicing) $("#main").insertAdjacentHTML("afterbegin",lessonNav());
  if (!c?.practicing && c?.groups?.length && !c.exam?.level && ["guide","learn","plan"].includes(tab)) {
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
    document
      .querySelectorAll("#answer [name=answers]")
      .forEach((field, i) => (field.value = saved.draft[i] ?? ""));
    if (
      item &&
      (JSON.stringify(saved.draft) !== JSON.stringify(c.lesson.draft) ||
        saved.confidence !== (c.lesson.confidence || 0))
    )
      background({ ...draft(), action: "draft" });
  }
}
function create() {
  return `<section class="hero">
<div><small>期末突击学习空间</small><h1>从一份课件，<br>到独立做对一道题<span>。</span></h1>
<p>告诉我哪天考试，从第一道题开始练。</p>
<div class="tools welcome-actions"><a href="#upload">导入我的资料 ↓</a>${btn("体验示例课：Cache 地址划分 →", "demo", "", "ghost")}</div>
<p class="welcome-note">示例课自带讲义和练习，不需要配置 AI。</p></div>
<svg viewBox="0 0 300 245" aria-hidden="true"><g transform="translate(150 123)" fill="none" stroke="#829a90">
${[35, 68, 101, 133].map((r) => `<circle r="${r}" stroke-dasharray="${r === 133 ? "3 6" : "0"}"/>`).join("")}
<path d="M-152 0H152 M0-130V130 M-96 96L96-96 M-96-96L96 96" opacity=".5"/>
<path d="M0 0L-32-96A101 101 0 0 1 94-37Z" fill="#ccfa78" opacity=".22" stroke="none"/>
<path d="M0 0L124-49" stroke="#d5ff85" stroke-width="2"/>
<g fill="#d5ff85" stroke="none"><circle r="6"/><circle cx="64" cy="-25" r="6"/><circle cx="-65" cy="77" r="4"/></g><circle cx="64" cy="-25" r="13" stroke="#d5ff85"/>
</g></svg></section>
<form id="upload" class="box">${stepper(0)}<small>01 / 新建课程</small><h2>带上你手里的资料</h2><label id="drop"><strong>＋ 选择文件或拖到这里</strong><span>PDF、PPT、Word、图片、ZIP、TXT、MD</span><input id="files" name="files" required multiple type="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.txt,.md,.jpeg,.jpg,.png,.webp,.zip,.bspot"><em id="chosen">每次 1～40 个文件 · 普通文件每个 ≤ 50 MB · 采集包 ≤ 30 MB</em></label>
<a href="/library">批量导入文件夹、追加资料、粘贴截图或校对 OCR →</a><div class="cols"><label>课程名称<input name="name" required maxlength="90" placeholder="例如：计算机组成原理"></label><label>考试范围（选填，留空为全部）<input name="scope" maxlength="500" placeholder="第1–6章，第4章不考浮点数"></label></div>
${intakeForm()}<label><input type="checkbox" name="hold" value="1"> 整批预留为模考资料，不参与教学</label><p>未见卷和配套答案请先单独预留，再追加讲义。混合文件请分批导入。</p>
<div class="row"><p>资料保存在本机。仅主动选用 AI 时，将摘要或所选段落交给已配置的服务。</p><button>解析课程资料 →</button></div></form>`;
}
function scopePart(p){return `<div class="part"><label><input type="checkbox" name="ids" value="${p.id}" ${p.unverified ? "disabled" : ""} ${p.on && !p.unverified ? "checked" : ""}><b>${p.section || (p.ch ? "第 " + p.ch + " 章" : "章号未知")}</b> · ${h(p.reason)}${p?.chapterAuto ? " · 自动归章（题型特征与 " + p.chapterAuto.count + " 份同类资料一致，可手动校准）" : ""}${p.chapterHint ? " · 同类考法候选（未自动纳入）：" + p.chapterHint.map(x => "第" + x.ch + "章 " + x.count + "份来源").join("、") : ""}${p.unverified ? " · 待校对，仅阅读" : ""}</label><p>${p.hidePreview ? "含练习原题，展开后将记录查看。" : h(p.text.slice(0, 90))}</p>${ref(p)}</div>`;}
function scopeView() {
  const pending = c.pages.filter(p => p.unverified).length;
  const available = c.pages.length - pending;
  const library = `/library?id=${encodeURIComponent(c.id)}`;
  return `<div class="box">${!c.groups.length?stepper(1):""}<small>核对输入</small><h2>资料与范围</h2>
<div class="scope-summary"><span>${c.files.length} 份文件</span><span>可选 ${available} 段</span><b id="selectionTotal"></b><span>待校对 ${pending} 段</span></div>
${!available ? '<p class="warn">暂无可选资料。请先校对识别结果，或补充可读的教学资料。</p>' : ''}
<a href="${library}">去资料中心校对或追加资料 →</a>
${c.files.map((f) => `<details ${f.warnings.length ? "open" : ""}><summary>${h(f.name)} · ${h(f.report.status)} · ${c.pages.filter((p) => p.file === f.id).length} 段</summary><p class="warn">${h([f.report.reason, ...f.warnings].join("；"))}</p></details>`).join("")}
<form id="scope" class="row"><input name="scope" value="${h(c.scope)}" placeholder="第1～6章，第4章不考浮点数"><button class="ghost">重新识别</button></form>
<p>重新识别会重算范围，手动勾选可能改变。可填写「只考 3.2」或「第1～6章，第4章不考浮点数」。排除标题会沿用到下一处章节标题，请核对未标明小节的续页。</p></div>
<form id="confirm" class="box">${compactSettings()}<div class="row"><h2>确认纳入内容</h2><div>${btn("全选", "all", "", "link") + btn("清空", "none", "", "link")}</div></div>
${scopeSummary()}
<div class="row sticky"><b id="count" aria-live="polite"></b><button>确认范围，${c.intake?"安排今天的学习":"生成导读"} →</button></div></form>`;
}
function firstUnit(topics) {
  const byId = new Map(topics.map(t => [t.id,t]));
  const visited = new Set();
  function ready(t) {
    if (!t || t.missing || visited.has(t.id)) return null;
    visited.add(t.id);
    for (const id of t.needed) {
      const pre = byId.get(id);
      if (!["待复测", "已复测"].includes(pre?.state)) return ready(pre);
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
function practiceCoverage(sy) {
  if (!sy?.count) return '';
  const sections = sy.chapters.flatMap(ch => ch.sections);
  if (sy.pendingPractice) {
    const row = sections.flatMap(s => s.rows).find(r => r.practice === 'resume');
    return `<aside class="tip">有未完成的练习，交卷后再更新各节题源。${row ? btn('继续原题', 'train', row.id) : btn('返回课堂', 'learn')}</aside>`;
  }
  const labels = {fresh:'有未见题', review:'只能重练', recall:'仅能回忆', none:'暂无练习'};
  const counts = {fresh:0, review:0, recall:0, none:0};
  const items = sections.map(({rows}, index) => {
    const kind = Object.keys(labels).find(k => rows.some(r => r.practice === k)) || 'none';
    counts[kind]++;
    return `<li>${btn(`第 ${index+1} 节 · ${rows[0].title}`, 'readPart', index, 'link')}　${labels[kind]}</li>`;
  });
  return `<section class="box" id="practiceCoverage"><h2>哪些小节能独立练习？</h2>
    <p>${Object.entries(counts).map(([k,n]) => `${labels[k]} ${n} 节`).join(' · ')}</p>
    <small>按每节目前可做的最高一档统计。不同小节可能共用题目，节数不是题数。</small>
    ${counts.fresh < sections.length ? '<p>没有新题时，先对照原文复述方法，再补充范围内、非预留的例题和解题步骤。只有支持的题型才能自动核验。</p>' : ''}
    <details><summary>按小节查看并开始复习</summary><ul>${items.join('')}</ul></details></section>`;
}
function overview() {
  return `${nextStep()}
  ${todayRoute()}
  ${c.exam?.level ? `<details class="box route-details"><summary>查看课程导读、题源与掌握证据</summary>` : ""}
  ${shortcuts()}
  ${learningEvidence(c)}
  ${practiceCoverage(c.syllabus)}
  ${courseThread()}
<section class="box"><div class="row"><small>课前准备</small>${resumeReading()}${btn("从第一节开始系统复习","readPart",0)}${list.ai ? btn("生成 AI 导读与首章精讲", "overview", "", "ghost") : ""}</div>${c.overview ? `<h2>课程导读</h2><p>${h(c.overview.orientation)}</p><ol>${c.overview.route.map((x) => "<li>" + h(x) + "</li>").join("")}</ol><h3>首章精讲</h3><p>${h(c.overview.chapter)}</p><ul>${c.overview.essentials.map((x) => "<li>" + h(x) + "</li>").join("")}</ul><em>AI 依据章节标题与首章摘要生成，请对照下方原文。</em>` : "<p>下方为原文自动摘录，顺序参考重点词与练习线索，不代表考试概率。</p>"}</section>${c.groups
    .map(
      (
        g,
      ) => `<section class="box"><small>${h(g.name)} · 速成讲义</small><h2>${h(g.cards[0].title)}</h2><p>${h(g.summary)}</p><ol>${g.notes.map((x) => `<li>${h(x.body)} <em>来源 #${x.id + 1}</em></li>`).join("")}</ol>
${g.cards.map((k) => `<div class="part"><div class="row"><div><em>#${k.id + 1} · ${k.reason}</em><h3>${h(k.title)}</h3></div>${btn("学习这一段 →", "open", k.id, "ghost")}</div>${ref(c.pages[k.id])}</div>`).join("")}</section>`,
    )
    .join("")}${c.exam?.level?"</details>":""}`;
}
function guidedPanel(l) {
  if (!l.foundation || l.resume || !(l.example?.fields?.length>1)) return "";
  const g=l.guided;
  if(!g && c.exam?.level)return "";
  if(!g)return `<article><h3>想先试一小步？</h3><p>每次只做一步，卡住可以单独看这一步。本次跟做不计入独立成绩。</p>${btn("带我一步步做","guided:start","","ghost")}</article>`;
  return `<article id="guidedPanel"><small>第 ${g.round} 轮 · ${g.example?"重练示范":"分步带做"} · 不计独立成绩</small>
    <h3>${h(g.prompt)}</h3>${coachGuidedPanel(g)}
    ${g.done.map((d,i)=>`<p><b>${i+1}. ${h(d.name)}：${h(d.answer)}</b> · ${d.helped?"已看本步":d.mistakes?"订正":"答对"}<br>${h(d.why)}</p>`).join("")}
    ${g.complete?`<p>已走完 ${g.total} 步。累计试错 ${g.errors} 次。${l.freshCount?"下一步合上示范，换一道题独立做。":"未见题已用完，可以再练步骤。"}</p>
    ${btn("重新跟做","guided:retry","","ghost")}${l.freshCount?btn("独立试试","practice"):""}`:
    `<form id="guidedForm"><label>第 ${g.done.length+1}/${g.total} 步 · ${h(g.field)}<input name="value" autocomplete="off" required maxlength="300"></label>
    <p role="status">${h(g.feedback)}</p>${coachCue(l)}<div class="row"><button>核对这一步</button>${btn("只看本步","guided:show","","ghost")}</div></form>`}
    </article>`;
}
async function guidedAction(op,value) {
  await action("guided",{op,value});
  $("#guidedPanel")?.scrollIntoView({block:"center"});
  $("#guidedForm input")?.focus({preventScroll:true});
}
function checkpoint(path) {
  if (!path?.checks.length) return "";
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
    ${coachDiagnosisPanel(d)}
    ${d.probe?`<div class="part"><strong>错因小测 · 不计独立成绩</strong><p>${h(d.probe.question)}</p>
      ${d.proof?`<p>你选了：${h(d.probe.choices[d.proof.choice])} · ${d.proof.pass?"规则判断正确，回查原题条件。":"这条规则还需补习。"}${h(d.proof.why)}</p>`:d.probe.choices.map((v,i)=>btn(v,"probe",i,"ghost")).join("")}</div>`:""}
    <label>我的判断 <select id="cause">${d.options.map(v=>`<option ${v===(d.corrected||d.cause)?"selected":""}>${h(v)}</option>`).join("")}</select></label>
    ${btn("更新错因","diagnosis","","ghost")}
    <p>${d.corrected?"已更正为 "+h(d.corrected)+"。":""}下一步：${h(d.advice)}</p></aside>`;
}
function learn() {
  const l = c.lesson,
    p = c.pages?.[c.active],
    q = l.question;
  let content = "";
  if (l.stage === "lesson") {
    const flow=c.exam?.level;
    const ex = l.example;
    const f = l.foundation;
    const foundation = f ? `<section class="box"><small>零基础起步 · 本地讲解</small><p>${h(f.plain)}</p>
      ${l.path?`<p>为什么先学：${h(l.path.need)}</p>
      <details><summary>换个讲法 · 类比与推导</summary><p>${h(l.path.contrast)}</p><p>${h(l.path.deep)}</p><b>不能照搬的情况</b><p>${h(l.path.boundary)}</p></details>
      ${l.path.notation.map(n=>'<p class="tip">'+h(n)+'</p>').join("")}`:""}
      <details><summary>读懂符号和术语</summary><p>${h(f.terms)}</p></details>
      <details><summary>什么时候用，第一步做什么</summary><p>${h(f.use)}</p><p>${h(f.inputs)}</p><ol>${(l.method==="cache"?f.steps.toReversed():f.steps).map(s=>"<li>"+h(s)+"</li>").join("")}</ol><p>自查：${h(f.check)}</p></details></section>` : "";
    const remedial=l.remedy ? `<aside class="tip"><strong>补习错步 · ${h(l.remedy.field)}</strong>${l.remedy.alternate?`<p><b>换一种方法：</b>${h(l.remedy.alternate)}</p>`:""}<p>${h(l.remedy.advice)}</p><p>${h(l.remedy.rule)}</p><p>${h(l.remedy.check)}</p><em>原答案已保留。此次重做单独记录，下一道新题再验证。</em></aside>` : "";
    const focused=flow && (l.remedy||l.guided||l.resume);
    const revisit=flow&&l.remedy?`<div class="route-action">只修改出错的步骤。${btn("回到原题 →","practice")}</div>${coachCue(l)}`:"";
    content = `${entryPanel(l)}${remedial}${revisit}${flow?guidedPanel(l):""}
    ${focused?"<details><summary>需要时回看讲义和示范</summary>":""}
    ${foundation}${l.explanation ? `<aside class="ai-note"><small>AI 补充讲解 · 请对照原文</small><h3>${h(l.explanation.title)}</h3><p>${h(l.explanation.intro)}</p><ul>${l.explanation.points.map((t) => "<li>" + h(t) + "</li>").join("")}</ul></aside>` : ""}<small>${l.method==="recall"?"原文提炼":"本地补充讲义 · 与课程出处分列"}</small><p class="intro">${h(l.intro)}</p><ol>${l.points.map((s) => `<li>${h(s)}</li>`).join("")}</ol>${ref(p)}
 ${
   ex
     ? `<article id="worked"><small>例题拆解</small><h3>${h(ex.prompt)}</h3><ol>${[
         ...(l.method === "cache" ? [...ex.steps].reverse() : ex.steps),
       ]
         .map((x) => `<li>${h(x)}</li>`)
         .join(
           "",
         )}</ol><strong>${ex.fields.map((f, i) => h(f) + "：" + h(ex.answers[i])).join("　")}</strong></article>`
     : ""
 }
 ${!ex ? '<p class="tip">本段暂无可验证的练习题，阅读后可对照原文复述。</p>' : l.method === "recall" ? '<p class="tip">本段仅有原文回忆，不计入独立解题验证。</p>' : ''}
 ${focused?"</details>":""}
 ${readingExit(l)}
 ${flow?dockLesson(l):guidedPanel(l)}
 ${flow && l.path?"<details class='more-rehearsal'><summary>更多讲法与自检</summary>":""}
 ${coachPathPanel(l.path)}
 ${checkpoint(l.path)}
 ${flow && l.path?"</details>":""}
 <div class="row">${btn("本段教材与变式","tutor",p.id,"ghost")}${list.ai ? btn("生成本段 AI 精讲", "ai", p.id, "ghost") : btn("换一段资料", "guide", "", "link")}${ex ? btn(l.resume ? "回到原题 →" : l.method === "recall" ? "开始原文回忆" : l.freshCount ? "独立做一道新题 →" : "新题已用完，重练旧题", "practice","",flow?"link":"") : btn("查看复习计划", "plan","","ghost")}</div>`;
  } else if (l.stage === "practice")
    content = `<article><small>${l.recall ? "原文回忆 · 不计独立解题验证" : l.answerSeen ? "已看同题答案 · 仅作练习" : l.repeat || l.promptSeen ? "已见题 · 本次重练" : l.coached ? "已使用课堂求助 · 不计独立通过" : l.helpLevel ? "已使用帮助" : l.index ? "换题验证" : "独立练习"}</small><h3>${h(q.prompt)}</h3></article>
    ${
      l.hints.length && !l.hintsHidden
        ? `<aside class="tip">${l.hints.map((x) => `<p><strong>${h(x.title)}</strong>　${h(x.text)}</p>`).join("")}
      <div class="row">${l.nextHint ? btn("下一步 · " + l.nextHint, "hint", "", "ghost") : ""}${btn("收起提示，返回原题", "toggleHints", "", "link")}</div></aside>`
        : ""
    }
    ${l.solution ? `<article><strong>参考答案：${h(l.solution.answers.join(" / "))}</strong><ol>${l.solution.steps.map((s) => "<li>" + h(s) + "</li>").join("")}</ol></article>` : ""}
    ${l.canSwap ? btn("换一道未见题","swapUnseen","","ghost") : ""}
    ${coachPanel()}
    <form id="answer"><div class="cols">${q.fields.map((f, i) => `<label>${h(f)}<input required name="answers" maxlength="300" autocomplete="off" value="${h(l.draft[i])}"></label>`).join("")}</div>
    <label>提交前有多大把握？ <select name="confidence"><option value="0">暂不记录</option><option value="1">完全靠猜</option><option value="2">不太确定</option><option value="3">比较确定</option><option value="4">非常确定</option></select></label>
    ${l.planned ? '<label>本题实际用时（分钟）<input type="number" name="minutes" min="1" max="1440" placeholder="留空按打开题目至提交计时，含离开时间"></label>' : ""}
    <div class="row practice-actions"><div>${!l.hints.length ? btn("看不懂题 · 第一步", "hint", "", "ghost") : l.hintsHidden ? btn("展开提示", "toggleHints", "", "ghost") : ""}${btn("回看讲义", "review", "", "link")}${l.solution ? "" : btn("查看本题解析", "solution", "", "link")}</div><button>提交答案 →</button></div></form>`;
  else {
    const { errors, answers, correct, steps, independent, confidence } =
      l.result;
    content = `<article><small>${errors.length ? "需要补习 · " + errors.length + " 处待修正" : "本题答对 · 不等于长期掌握"}</small>
      <h3>${h(q.prompt)}</h3><p>你的答案：${h(answers.join(" / "))}　参考答案：${h(correct.join(" / "))}</p>
      ${firstCorrection(errors)}
      ${steps?.length ? `<details><summary>查看完整步骤</summary><ol>${(l.method === "cache" ? [...steps].reverse() : steps).map((t) => "<li>" + h(t) + "</li>").join("")}</ol></details>` : ""}</article>
      ${resultAction(l)}
      ${diagnosisPanel(l.result)}
      <p class="tip">${l.method === "recall" ? "本次只核对原文记忆，不计入独立解题验证。" : errors.length ? (confidence >= 3 ? "先核对自己选用的方法与适用条件，再做一题。" : "先回看出错的这一步，再独立换题验证。") : confidence === 2 && !l.result.helpLevel && !l.result.repeat ? "答对但不太确定，先独立换题验证，不必重学整节。" : !independent || confidence === 1 ? "需要再用未见过的题目独立验证。" : l.result.delayed ? "本次间隔复测通过。" : c.exam && c.history.at(-1).at + 86400000 >= c.exam.exam ? "距考试不足一次完整的 24 小时间隔，考前无法完成延迟复测。" : "24 小时后可复测，具体安排请查看突击计划。"}</p>
      <div class="row">${(errors.length ? btn("补习错步并重做原题", "remedy", "", "ghost") : btn("回看讲义", "review", "", "ghost")) + btn("查看盲区", "radar", "", "link") + btn(l.method === "recall" ? "继续原文回忆" : !l.freshCount ? "新题已用完，重练旧题" : errors.length ? "已补习，换题验证 →" : "继续练习 →", "next","",c.exam?.level?"link":"")}</div>
      ${c.plan ? `<div class="result-route">以上练习针对当前考点。${btn("返回计划看下一项 →", "plan", "", "ghost")}</div>` : ""}`;
  }
  return `<section class="box">${lessonSteps(l)}<small>${l.stage === "practice" ? "课堂求助、使用提示、回看讲义或查看解析后，本题不计独立通过" : h(l.source)}</small><h2>${l.stage === "practice" ? "试着自己做一遍" : h(l.concept)}</h2>${l.stage === "practice" ? "" : coachPanel()}${content}</section>`;
}
function draftId() {
  return ["draft", c.id, c.lesson.started, c.lesson.key].join(":");
}
function draft() {
  const form = new FormData($("#answer"));
  return {
    draft: form.getAll("answers"),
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
      r.coached ? "课堂求助" : "",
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
  return outcomesView(c.outcomes) + `<section class="box"><small>04 / 本机学习档案</small><h2>练习记录</h2><p>${c.first ? "从导入到首次打开讲义：" + Math.round((c.first - c.start) / 1000) + " 秒 · " : ""}共 ${c.history.length} 次提交</p>${
    [...c.history]
      .reverse()
      .map(
        (r) =>
          `<div class="part"><em>${new Date(r.at).toLocaleString()} · ${attemptLabel(r)}</em><h3>${h(r.title)} · ${!r.verified ? "未核验" : r.errors.length ? "需补习" : "正确"}</h3><p>${h(r.prompt)}</p>${r.source ? `<em>${h(r.source.name)} · ${h(r.source.loc)} · ${r.valid ? '<a href="/library?id=' + c.id + "&file=" + r.source.file + "&part=" + (r.source.part || 0) + '">核对原文</a> · ' : "来源已变化或不在范围 · "}${r.confidence ? ["", "猜测", "不确定", "比较确定", "非常确定"][r.confidence] : "把握未记录"} · ${Math.round(r.elapsed / 1000)} 秒</em><br>` : ""}${r.firstAnswers ? "首次填写：" + h(r.firstAnswers.join(" / ")) + "<br>" : ""}你的答案：${h(r.answers.join(" / "))}　参考：${h(r.correct.join(" / "))}${r.hintsUsed?.length?`<details><summary>用过的提示 · ${r.hintsUsed.length} 步</summary>${r.hintsUsed.map(x=>"<p>"+h(x.title)+" · "+h(x.text || "仅记录已查看，不展示答案")+"</p>").join("")}</details>`:""}${r.diagnosis?`<p>错步：${h(r.diagnosis.field)} · ${r.diagnosis.corrected?"自评":"推测"}：${h(r.diagnosis.corrected||r.diagnosis.cause)}。下一步：${h(r.diagnosis.advice)}</p>`:""}${r.errors.map((x) => `<p>${h(x.help)}</p>`).join("")}</div>`,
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
async function load(id, restoreReader = false) {
  c = id ? await api("course?id=" + id) : null;
  show(
    c?.lab ? "lab" : !c
      ? "new"
      : c.practicing
        ? "learn"
        : !c.groups.length
          ? "scope"
          : restoreReader ? "reader"
          : c.lesson
            ? "learn"
            : "guide",
  );
}
async function upload(data) {
  c = await api("upload", data);
  list = await api("list");
  if(data.get("hold")==="1") {
    location.assign("/library?id="+encodeURIComponent(c.id));
    return;
  }
  show("scope");
}
async function snapshots(action, button) {
  if (!$("#snapshots")) {
    document.body.append($("#backupTemplate").content.cloneNode(true));
    const popup = $("#snapshots");
    popup.addEventListener("close",()=>popup.remove(),{once:true});
  }
  const dialog = $("#snapshots"), status = $("#backupStatus");
  if (action === "backupOpen") {
    dialog.close();
    list = await api("list");
    return load(button.dataset.course);
  }
  if (action === "backupRestore" && !confirm("将此备份中的所有课程恢复为副本？原课保留，副本的预留卷不能用于独立盲测。")) return;
  if (!dialog.open) dialog.showModal();
  const op = action === "backups" ? "list" : action === "backupCreate" ? "create" : "restore";
  status.textContent = "正在处理本机数据，请稍候…";
  const controls = [...dialog.querySelectorAll("button")];
  controls.forEach(el => el.disabled = true);
  const keepOpen = e => e.preventDefault();
  dialog.addEventListener("cancel", keepOpen);
  try {
    const response = await fetch("/api/backups", {
      method:"POST", headers:{"X-Radar":"backups","Content-Type":"application/json"},
      body:JSON.stringify({op,id:button.dataset.snapshot}),
    });
    const result = await response.json();
    if (!response.ok) {
      status.textContent = result.error;
      return;
    }
    $("#backupList").innerHTML = result.items.map(row =>
      `<article class="row"><span>${h(new Date(row.at).toLocaleString())}<br>${row.courses} 门课 · ${row.files} 份文件 · ${(row.bytes/1048576).toFixed(2)} MB</span>
      <button class="ghost" data-act="backupRestore" data-snapshot="${h(row.id)}">恢复为副本</button></article>`
    ).join("") || "<p>还没有本机备份。</p>";
    status.textContent = op === "list" ? "" : op === "create" ? "备份已完成。" : "恢复完成，新增 "+result.restored+" 门课程。";
    if (result.ids?.length) {
      const open = document.createElement("button");
      open.dataset.act = "backupOpen";
      open.dataset.course = result.ids[0];
      open.textContent = "打开恢复的课程";
      status.append(open);
      list = await api("list");
      for (const item of list.courses)
        if (![...$("#switch").options].some(o=>o.value===item.id))
          $("#switch").add(new Option(item.name,item.id));
    }
  } catch {
    status.textContent = "未能确认操作结果，请检查本机服务，重新打开列表核对后再操作。";
  } finally {
    controls.forEach(el => el.disabled = false);
    dialog.removeEventListener("cancel", keepOpen);
  }
}
document.onclick = (e) => {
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
  const toggle=e.target.closest("[data-expand]");
  if(toggle){
    const parts=toggle.closest(".chapter-group").querySelector(".parts");
    parts.hidden=!parts.hidden;
    toggle.textContent=parts.hidden?"查看明细":"收起明细";
    toggle.setAttribute("aria-expanded",String(!parts.hidden));
    return;
  }
  let b = e.target.closest("[data-act]");
  if (!b) return;
  let a = b.dataset.act,
    id = Number(b.dataset.id);
  run(
    async () => {
      if(["simplify","askStep"].includes(a))return stepHelp(b);
      if(["entry","showExample","classroom"].includes(a))return journeyAction(a,id);
      if(["backups","backupCreate","backupRestore","backupOpen"].includes(a))return snapshots(a,b);
      if(a.startsWith("coach:"))return coachAction(a.slice(6));
      if(a.startsWith("guided:"))return guidedAction(a.slice(7));
      if(await cloudAction(a,id))return;
      if(a==="lab"||a==="sprint")return show(a);
      if(a.startsWith("lab:"))return labAction(a.slice(4),id);
      if(a==="transfer")return compareCourses();
      if(["readPart","writeOne","writeChapter","writeCourse","deepBook","groupMethods"].includes(a))return readerAction(a,id);
      if(a==="reader") {
        if (c.practicing || c.lesson?.stage === "paused") throw Error("请先完成独立练习，或在原题中选择回看讲义");
        return show("reader");
      }
      if (a === "readerPractice") {
        const part = c.syllabus.chapters.flatMap(ch => ch.sections)[Number($("#readerIndex").value)];
        rememberSection(part.key);
        return action(a, {id, section: part.key});
      }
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
      if (a.startsWith("basis:")) return basisAction(a.slice(6),id,b);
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
  if(e.target.method==="dialog")return;
  e.preventDefault();
  let f = new FormData(e.target);
  run(() => {
    if(e.target.id==="guidedForm")return guidedAction("try",f.get("value"));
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
      case "teacherList": return submitTeacher();
      case "priority":
        return action(
          "priority",
          { roles: Number(f.get("roles")), papers: Number(f.get("papers")) },
          "map",
        );
      case "schedule":
        return action("plan", { config: planConfig(f) }, "plan");
      case "upload": {
        const config=intakeConfig(e.target);
        if(config)f.set("intake",JSON.stringify(config));
        return upload(f);
      }
      case "readDone":
        return action("finish",{topic:lessonTask().topic,minutes:+f.get("actual")||Math.max(1,Math.min(1440,Math.ceil((Date.now()-(c.lesson.openedAt||Date.now()))/60000)))},"guide");
      case "scope":
        return action("scope", { scope: f.get("scope") }, "scope");
      case "confirm":
        return action("confirm", { ids: f.getAll("ids").map(Number), ...(c.intake?{intake:intakeConfig(e.target)}:{}) }, "guide");
      case "answer":
        return action("answer", {
          answers: f.getAll("answers"),
          minutes: f.get("minutes") ? Number(f.get("minutes")) : undefined,
          confidence: +f.get("confidence"),
          key: c.lesson.key,
        });
    }
  });
};
function count() {
  countChapters();
  const n = document.querySelectorAll("#confirm [name=ids]:enabled:checked").length;
  const summary = `已选 ${n} 段`;
  $("#selectionTotal").textContent = summary;
  $("#count").textContent = n ? summary : $("#confirm [name=ids]:enabled")
    ? "请勾选至少一段，或点全选" : "请先校对或补充资料";
  $("#confirm button:not([type])").disabled = !n;
}
document.oninput = (e) => {
  if(e.target.closest(".timing"))e.target.closest(".timing").dataset.edited="1";
  if(e.target.closest(".setup"))previewTiming();
  if(e.target.closest("#labDraft"))saveLabSoon();
  if (e.target.closest("#answer"))
    sessionStorage.setItem(draftId(), JSON.stringify(draft()));
  if (e.target.id === "evidenceFile") $("#evidencePreview").replaceChildren();
  if (e.target.id === "topicSearch") filterTopics();
};
document.onchange = (e) => {
  if(e.target.matches("[data-chapter]")){
    for(const box of e.target.closest(".chapter-group").querySelectorAll("[name=ids]:enabled"))box.checked=e.target.checked;
    return count();
  }
  if (e.target.matches(".teacher-topic")) return teacherSources(e.target);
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
  if (e.target.closest(".review-settings")) {
    const form=$("#confirm");
    const stamp=form.querySelector("[name=deadline]").value;
    const goal=form.querySelector("[name=target]").value;
    const daily=form.querySelector("[name=limit]").value;
    form.querySelector(".review-settings span").textContent=stamp?`${when(new Date(stamp).getTime())} · 目标 ${goal} 分 · 每天 ${daily} 分钟`:"暂不排课";
    form.querySelector("button:not([type])").textContent=stamp?"确认范围，安排今天的学习 →":"确认范围，生成导读 →";
  }
  if (e.target.id === "files") {
    let fs = [...e.target.files];
    $("#chosen").textContent = fs.map((f) => f.name).join(" · ");
    if (fs.length && !$("[name=name]").value)
      $("[name=name]").value = fs[0].name.replace(/\.[^.]+$/, "").slice(0, 90);
  }
};
run(async () => {
  list = await api("list");
  if (list.development && $("#devBadge").hidden) {
    $("#devBadge").hidden = false;
    document.title = "开发版 · " + document.title;
  }
  refreshProvider();
  const query = new URLSearchParams(location.search);
  await load(
    query.get("course") || list.courses[0]?.id,
    query.get("view") === "reader",
  );
});
