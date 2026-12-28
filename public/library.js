const $ = (id) => document.getElementById(id);
const h = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const button = (name, id) =>
  `<button class="ghost" id="${id}">${name}</button>`;
let c,
  f,
  idx = 0,
  files = [],
  image,
  cut,
  active = false,
  recvPacket = null,
  recvBusy = false;
async function api(path, data) {
  let r = await fetch(
    path,
    data
      ? {
          method: "POST",
          body: data instanceof FormData ? data : JSON.stringify(data),
        }
      : {},
  );
  if (!r.ok) throw Error((await r.json()).error);
  return r.headers.get("Content-Type").startsWith("image")
    ? r.blob()
    : r.json();
}
async function run(fn) {
  if (active) return;
  active = true;
  $("status").textContent = "正在处理…";
  document.body.style.cursor = "progress";
  try {
    const message = await fn();
    $("status").textContent = typeof message === "string" ? message : "";
  } catch (e) {
    $("status").textContent = e.message;
    alert(e.message);
  } finally {
    active = false;
    document.body.style.cursor = "";
  }
}
const previewUrls = [];
function orderImages() {
  for (const url of previewUrls) URL.revokeObjectURL(url);
  previewUrls.length = 0;
  const panel = $("imageQueue");
  panel.replaceChildren();
  panel.hidden =
    !files.length ||
    !files.every((file) => /\.(png|jpe?g|webp)$/i.test(file.name));
  if (panel.hidden) return;
  panel.innerHTML =
    '<p>请核对截图顺序和缺页。导入按以下顺序保存，每张图保留原件，完全重复的图片只收录一次。</p><div class="thumbnails"></div>';
  const grid = panel.querySelector(".thumbnails");
  files.forEach((file, i) => {
    const url = URL.createObjectURL(file);
    previewUrls.push(url);
    const card = document.createElement("section");
    card.innerHTML =
      '<img loading="lazy" alt="待导入截图"><b>' +
      (i + 1) +
      " · " +
      h(file.name) +
      "</b><div><button " +
      (!i ? "disabled" : "") +
      ">前移</button><button " +
      (i === files.length - 1 ? "disabled" : "") +
      '>后移</button><button class="link">移除</button></div>';
    card.querySelector("img").src = url;
    card.querySelector("img").onerror = () =>
      card.querySelector("b").append(" · 无法预览，请核对");
    card.querySelectorAll("button").forEach(
      (b, j) =>
        (b.onclick = () => {
          if (active) return;
          files.splice(i, 1);
          if (j < 2) files.splice(i + (j ? 1 : -1), 0, file);
          enqueue([]);
        }),
    );
    grid.append(card);
  });
}
function enqueue(add) {
  files.push(...add);
  orderImages();
  $("pending").textContent = files.length
    ? "待导入 " +
      files.length +
      " 份：" +
      files
        .slice(0, 6)
        .map((x) => x.name)
        .join("、")
    : "";
  if (!c && !$("course").value && files.length)
    $("course").value =
      files[0].webkitRelativePath?.split("/")[0] || files[0].name.split(".")[0];
}
for (let id of ["files", "folder"])
  $(id).onchange = (e) => {
    enqueue([...e.target.files]);
    e.target.value = "";
  };
document.onpaste = (e) => {
  if (e.clipboardData.files.length) {
    e.preventDefault();
    enqueue([...e.clipboardData.files]);
  }
};
$("upload").onclick = () =>
  run(async () => {
    if (!files.length || (!c && !$("course").value.trim()))
      throw Error("请填写课程名并选择文件");
    const progress = $("progress");
    progress.hidden = false;
    progress.max = files.length;
    progress.value = 0;
    const beforeCount = c?.files?.length || 0;
    while (files.length) {
      let bytes = 0,
        batch = [];
      for (let x of files) {
        if (batch.length >= 20 || (bytes + x.size > 95000000 && batch.length))
          break;
        batch.push(x);
        bytes += x.size;
      }
      const form = new FormData();
      form.set("name", c?.name || $("course").value);
      form.set("scope", $("range").value);
      form.set("source", $("source").value);
      form.set("library", "1");
      form.set("role", $("role").value);
      form.set("hold", $("holdBatch").checked ? "1" : "0");
      form.set("bundle", $("bundle").value);
      if (c) {
        form.set("course", c.id);
        form.set("version", c.version);
      }
      for (let x of batch) {
        if (x.size > 50000000)
          throw Error("文件超过 50 MB：" + x.name + "。请刷新后分拆导入。");
        form.append("files", x);
      }
      form.set(
        "paths",
        JSON.stringify(batch.map((x) => x.webkitRelativePath || x.name)),
      );
      $("status").textContent =
        "已导入 " +
        progress.value +
        " / " +
        progress.max +
        "，正在处理 " +
        batch[0].name +
        " 等。扫描件 OCR 可能需要数分钟。";
      c = await api("/api/upload", form);
      files.splice(0, batch.length);
      progress.value += batch.length;
      enqueue([]);
      history.replaceState(null, "", "/library?id=" + c.id);
    }
    $("role").selectedIndex = 0;
    $("bundle").value = "";
    $("holdBatch").checked = false;
    await init(c.id);
    const failedNew = c.files.slice(beforeCount).filter((x) => x.failed);
    if (failedNew.length)
      return (
        "导入完成：" +
        failedNew.length +
        " 份失败。原因：" +
        failedNew
          .slice(0, 3)
          .map((x) => x.name + "：" + (x.warnings || []).join("；"))
          .join(" | ")
      );
  });
$("courses").onchange = (e) => {
  if (!e.target.value) {
    c = null;
    $("evidence").hidden = true;
    $("evidence").innerHTML = "";
    $("workspace").hidden = true;
    $("quality").innerHTML = "";
    $("newfields").style.display = "";
    $("newfields").hidden = false;
    $("title").textContent = "建立资料库";
    $("home").href = "/";
    history.replaceState(null, "", "/library");
    return;
  }
  const id = e.target.value;
  history.replaceState(null, "", "/library?id=" + id);
  run(() => init(id));
};
async function init(id) {
  const list = await api("/api/list");
  $("courses").innerHTML =
    '<option value="">＋ 新建课程</option>' +
    list.courses
      .map((x) => `<option value="${x.id}">${h(x.name)}</option>`)
      .join("");
  if (!id) return;
  c = await api("/api/course?id=" + id + "&view=library");
  $("courses").value = id;
  $("title").textContent = "追加至 " + c.name;
  $("newfields").hidden = true;
  $("newfields").style.display = "none";
  $("workspace").hidden = false;
  $("home").href = "/?course=" + id;
  $("reader").textContent = "选择文件查看原页、识别结果及题库。";
  f = null;
  report();
}
function renderEvidence(openId) {
  const root = $("evidence"),
    items = c.homework || [],
    review = c.reviewQueue || [],
    labs = c.labs || [];
  const keepOpen = openId && root.querySelector("#reviewList")?.open;
  const kind = (openId && $("reviewKind")?.value) || "";
  if (!items.length && !labs.length && !review.length) {
    root.hidden = true;
    root.innerHTML = "";
    return;
  }
  root.hidden = false;
  const source = (r) =>
    `<button class="link" data-file="${h(r.file)}" data-part="${r.part}">核对 ${h(r.loc)}</button>`;
  const labList = labs
    .map(
      (
        l,
      ) => `<details><summary>${h(l.name)} · ${h(l.kind)}</summary><p>输出与结论只在此供核对，不作为标准答案。点击来源可校对文本。</p>
    ${
      Object.entries(l.fields)
        .map(
          ([key, rows]) =>
            `<h4>${h(key)}</h4>${rows.map((r) => `<p>${h(r.text)} ${r.unverified ? " · 待校对" : ""} ${source(r)}</p>`).join("")}`,
        )
        .join("") || "没有可识别的实验字段，请在下方选择原件核对。"
    }</details>`,
    )
    .join("");
  const pending=items.filter(q=>!q.confirmed);
  const conflicts=pending.filter(q=>q.conflict);
  const filter=$("conflictOnly")?.checked,queueOnly=$("reviewQueue")?.checked;
  const questions = items
    .map(
      (
        q,
      ) => `<details data-review-id="${h(q.id)}" data-stamp="${q.fingerprint}" data-conflict="${!!q.conflict}" data-review="${q.confirmed?"done":"pending"}" ${q.id === openId ? "open" : ""}><summary>${h(q.name)} · ${q.number ? "第 " + h(q.number) + " 题" : "题号待核对"} · ${h(q.status)}</summary>
    <pre>${h(q.stem)}</pre>${q.refs.map(source).join("")}
    ${q.mine ? "<p>我的作答　" + h(q.mine) + "</p>" : ""}${q.comment ? "<p>批注　" + h(q.comment) + "</p>" : ""}
    ${q.conflict?`<p class="warn">候选不同、题号重复或来源变化。对照题干、单位和原页；无法判断时保留待复核。</p><label>复核依据（仅本地）<input class="reviewNote" maxlength="240" value="${h(q.review?.note||"")}" placeholder="例如：已核对原卷第 3 页单位"></label>`:""}
    ${q.review?`<p>上次核对：${h(new Date(q.review.at).toLocaleString())} ${h(q.review.note)}</p>`:""}
    ${q.candidates
      .map(
        (
          a,
        ) => `<article><small>${h(a.name)}</small><pre>${h(a.answer)}</pre>${a.refs.map(source).join("")}
    ${q.unsafe ? "<strong>请先校对题干和答案来源</strong>" : a.id === q.confirmed ? "<strong>已选用</strong>" : `<button class="ghost" data-question="${q.id}" data-choice="${a.id}">确认此答案</button>`}</article>`,
      )
      .join("")}
    ${q.candidates.length ? `<button class="link" data-question="${q.id}">解除关联</button>` : ""}</details>`,
    )
    .join("");
  root.innerHTML =
    `<details id="reviewList" ${keepOpen?"open":""}><summary>统一待复核 · ${review.length} 项</summary>
      <p>先核对原件再保存校对。选择参考答案仅供复习，原题不会因此成为判分题。缺图时请补齐资料。</p>
      <label>筛选问题 <select id="reviewKind"><option value="">全部问题</option>${["原文校对","题目核对","答案冲突","练习校验"].map(k=>`<option ${k===kind?"selected":""}>${k}</option>`).join("")}</select></label>
      <div class="scroll" id="reviewEntries"></div></details>`+
    (labs.length
      ? `<details><summary>实验记录 · ${labs.length} 份</summary>${labList}</details>`
      : "") +
    (items.length
      ? `<details ${openId ? "open" : ""}><summary>作业与思考题 · ${items.length} 题</summary>
     <label><input type="checkbox" id="conflictOnly">仅未解决的冲突与歧义 · ${conflicts.length} 题</label>
     <label><input type="checkbox" id="reviewQueue">只看待复核 · ${pending.length} 题（含冲突、未确认和缺答案）</label>
     <p>同组同题号的答案只列为候选。请先核对来源，确认结果仅供复习，不参与自动判分。</p>${questions}</details>`
      : "");
  const kindFilter=$("reviewKind");
  kindFilter.onchange=()=>{
    $("reviewEntries").innerHTML=review.filter(r=>!kindFilter.value||r.kind===kindFilter.value).map(r=>
      `<p>${h(r.kind)} · ${h(r.reason)} · ${h(r.name)} ${source(r)}
      ${r.question?`<button class="ghost" data-open-review="${h(r.question)}">查看题目</button>`:""}</p>`).join("")||"<p>此类暂无待复核项。</p>";
  };
  kindFilter.onchange();
  const queue=$("reviewQueue"),conflict=$("conflictOnly");
  if(queue){
    queue.checked=!!queueOnly;conflict.checked=!!filter;
    conflict.onchange=queue.onchange=()=>{
      for(const row of root.querySelectorAll("[data-review]"))
       row.hidden=(queue.checked||conflict.checked)&&row.dataset.review==="done"||conflict.checked&&row.dataset.conflict!=="true";
    };
    queue.onchange();
  }
}
function report() {
  renderEvidence();
  let valid = c.files.filter((x) => !x.duplicate && !x.failed),
    sum = (k) => valid.reduce((n, x) => n + (x[k] || 0), 0);
  $("quality").innerHTML = [
    ["独立资料", valid.length],
    ["临时跳过", c.skipped || 0],
    ["OCR 页", sum("ocr")],
    ["原生表格", sum("tables")],
    ["重复", c.files.filter((x) => x.duplicate).length],
    ["失败", c.files.filter((x) => x.failed).length],
    ["已隔离", valid.filter((x) => x.hold).length],
    ["关联隔离", valid.filter((x) => x.overlap).length],
    ["章号待定段", c.pages.filter((p) => !p.ch).length],
  ]
    .map(([k, v]) => `<b><span>${v}</span>${k}</b>`)
    .join("");
  catalog();
  $("issues").innerHTML =
    c.files
      .map(
        (v) =>
          "<li>" +
          h(v.path || v.name) +
          " · " +
          h(v.report.status) +
          " · " +
          h(v.report.reason) +
          (v.warnings.length && v.report.status !== "失败"
            ? " · " + h(v.warnings.join("；"))
            : "") +
          (v.similar ? " · 近似 " + h(v.similar) : "") +
          "</li>",
      )
      .join("") || "未发现文件警告";
  $("clips").innerHTML =
    (c.clips || [])
      .filter((x) => valid.some((v) => v.id === x.file && !v.hold))
      .reverse()
      .map(
        (x) =>
          `<article><small>${h(x.type)}${x.stale ? " · 原文已修改，请复核" : ""} · ${h(x.source)} / ${h(x.loc)}${x.physical ? " · 原页 " + h(x.physical) : ""}</small><pre>${h(x.text)}</pre>${x.image ? '<img src="/api/media?op=clip&course=' + c.id + "&id=" + x.file + "&clip=" + x.image + '">' : ""}<details><summary>核对作答与解析</summary><pre>参考：${h(x.answer)}\n我的作答：${h(x.mine)}\n解析：${h(x.comment)}</pre></details></article>`,
      )
      .join("") || "框选题图或校对文本后，可以在此复习。";
  if (c.hiddenClips) {
    const notice = document.createElement("p");
    notice.className = "warn";
    notice.textContent = c.hiddenClips + " 张卡片因预留卷或来源与其重合而暂时隐藏，未删除。恢复对应预留组后可重新查看。";
    $("clips").prepend(notice);
  }
}
$("filter").oninput = catalog;
function catalog() {
  const files = c.files.filter(x => !x.duplicate &&
    [x.path,x.name,x.source].join(" ").toLowerCase().includes($("filter").value.toLowerCase()));
  const queue = files.filter(x=>!x.hold && !x.overlap && !x.failed)
    .flatMap(x=>(x.pendingOCR || []).map(r=>({x,r})))
    .sort((a,b)=>(a.r.uncertain || 0)-(b.r.uncertain || 0));
  const panel = $("ocrQueue"), pages = $("ocrPages");
  panel.hidden = !queue.length;
  panel.querySelector("summary").textContent = "待校对 OCR · " + queue.length + " 页";
  const top = pages.scrollTop;
  pages.innerHTML = queue.map(({x,r}) =>
    `<button class="${f?.id === x.id && idx === r.i ? "active" : ""}" data-file="${h(x.id)}" data-part="${r.i}">${h(x.name)} · ${h(r.loc)} · ${r.uncertain||0} 行待查</button>`
  ).join("");
  pages.scrollTop = top;
  $("catalog").innerHTML = files
    .map(
      (x) =>
        `<button class="${f?.id === x.id ? "active" : ""}" data-file="${x.id}">${h(x.name)}<em>${h(x.source)} · ${x.parts} 段 · ${h(x.report.status)} ${x.failed ? "读取失败" : x.hold || x.overlap ? "隔离" : x.main ? "主资料" : ""}</em></button>`,
    )
    .join("");
}
const media = (op, page = 1, id = f.id) =>
  "/api/media?course=" + c.id + "&id=" + id + "&op=" + op + "&page=" + page;
document.onclick = (e) => {
  const jump=e.target.closest("[data-open-review]");
  if(jump){
    const target=$("evidence").querySelector('[data-review-id="'+CSS.escape(jump.dataset.openReview)+'"]');
    if(target){
      if (target.hidden) {
        $("reviewQueue").checked = $("conflictOnly").checked = false;
        $("reviewQueue").onchange();
      }
      target.parentElement.open=true;
      target.open=true;
      target.scrollIntoView({block:"center"});
    }
    return;
  }
  const action = e.target.closest("[data-question]");
  if (action)
    return run(async () => {
      c = await api("/api/action", {
        course: c.id,
        version: c.version,
        action: "linkAnswer",
        question: action.dataset.question,
        choice: action.dataset.choice || null,
        fingerprint:action.closest("[data-stamp]").dataset.stamp,
        note:action.closest("[data-stamp]").querySelector(".reviewNote")?.value||"",
      });
      renderEvidence(action.dataset.question);
    });
  const id = e.target.closest("[data-file]")?.dataset.file;
  if (id)
    run(async () => {
      await openFile(
        id,
        Number(e.target.closest("[data-file]").dataset.part) || 0,
      );
      if (e.target.closest("#evidence"))
        $("reader").scrollIntoView({ block: "start" });
    });
};
async function manage(op, params = {}) {
  c = await api("/api/action", {
    course: c.id,
    version: c.version,
    action: "manage",
    file: f.id,
    index: idx,
    op,
    ...params,
  });
  report();
  if (op !== "card") await openFile(f.id, idx);
}
function grid(rows) {
  return (
    '<div class="scroll"><table>' +
    rows
      .map(
        (row) =>
          "<tr>" + row.map((v) => "<td>" + h(v) + "</td>").join("") + "</tr>",
      )
      .join("") +
    "</table></div>"
  );
}
function chapterReview(rows) {
  const items=rows.flatMap(row=>{
    if(row.chapterConflict){
      const {file,body}=row.chapterConflict;
      return [`<p class="warn">文件名指向第 ${file} 章，正文指向第 ${body} 章。请对照标题和前后页核实。</p>`];
    }
    if(row.hidePreview || !row.chapterSuggestion)return [];
    return row.chapterSuggestion.map(candidate=>{
      const links=candidate.refs.map(r=>{
        const file=c.files.find(x=>x.id===r.file);
        if(!file || file.hold || file.overlap || file.duplicate)return "";
        return `<a href="/library?id=${encodeURIComponent(c.id)}&file=${encodeURIComponent(r.file)}&part=${r.part}" target="_blank" rel="noopener">${h(file.name)} · ${h(r.loc)}</a>`;
      });
      if(links.some(x=>!x))return "";
      return `<div class="part"><b>第 ${candidate.ch} 章候选</b><p>两份资料也出现了「${h(candidate.term)}」。同一术语可能跨章使用。</p>
        <p>${links.join("　")}</p>
        <button type="button" class="ghost" data-suggest-chapter="${candidate.ch}">填入第 ${candidate.ch} 章</button></div>`;
    });
  });
  if(!items.length)return "";
  return `<section class="chapter-review"><h3>核对章节</h3>${items.join("")}
    <p>填入章号后核对起止条目，点击「应用上方章号到区间」才会保存。区间内同一条的所有片段一起更改。</p>
    <p role="status"></p></section>`;
}
async function openFile(id, i = 0) {
  f = await api(media("details", 1, id));
  idx = Math.min(i, Math.max(0, f.results.length - 1));
  catalog();
  if (f.overlap) {
    $("reader").innerHTML =
      `<h2>${h(f.name)}</h2><p class="warn">资料与预留题目或答案重复。已隐藏原件和命中段落，恢复对应预留组后可核对。</p>`;
    return;
  }
  let r = f.results[idx],
    pageRows = c.pages.filter((p) => p.file === id && p.partIndex === idx),
    current = pageRows[0],
    chapter = f.chapter || r?.manualChapter || current?.ch || "";
  const last = f.chapterRanges?.at(-1);
  const primary =
    f.match && c.pages.find((p) => p.file === f.match.id && p.ch)?.ch;
  $("reader").innerHTML =
    `<small>${h(f.title || f.path || f.name)}</small><h2>${h(f.name)}</h2><p class="warn">${h(f.warnings.join("\n"))}</p>
 ${
   f.failed
     ? button("重试读取", "retry")
     : `<p>${h(f.role || "自动识别")}${f.bundle ? " · 同组操作 " + h(f.bundle) : ""}${f.exposed ? " · 已进入过导读，不再作为未见试卷" : ""}</p>${!f.hold ? '<select id="setrole" aria-label="更正资料类别">' + [...$("role").options].map((o) => "<option " + (o.value === f.role ? "selected" : "") + ">" + h(o.value) + "</option>").join("") + "</select>" : ""}${button(f.main ? "取消主资料" : "设为主资料", "main")}${button(f.hold ? "恢复学习" : "隔离为预留卷", "hold")}
 <input type="number" id="chapter" min="1" max="999" placeholder="章号" value="${h(chapter)}">${button("校准整份", "align")}
 <p>${f.similar ? "近似版本：" + h(f.similar) : ""} ${f.match ? "主资料候选：" + h(f.match.name) + "，请核对后校准章号。" : ""}</p>${primary ? button("采用主资料第 " + primary + " 章", "match") : ""}
 ${(f.related || []).map((m) => `<button class="link" data-file="${m.id}">关联 · ${h(m.name)} · ${m.score}%</button>`).join("")}
 ${f.hold ? "<p>已从教学、导读和卡片中隔离。恢复后再查看。</p>" : `<div id="content"></div>`}`
 }`;
  if (f.failed) {
    $("retry").onclick = () => run(() => manage("retry"));
    return;
  }
  if ($("setrole"))
    $("setrole").onchange = () =>
      run(() => manage("role", { value: $("setrole").value }));
  if (!f.hold) {
    $("setrole").insertAdjacentHTML(
      "afterend",
      `<label>资料组 <input id="groupName" maxlength="64" placeholder="与作业或试卷的答案组名一致" value="${h(f.bundle)}"></label>${button("更新组名", "setgroup")}`,
    );
    $("setgroup").onclick = () =>
      run(() => manage("bundle", { value: $("groupName").value }));
  }
  for (let op of ["main", "hold"]) $(op).onclick = () => run(() => manage(op));
  if ($("match"))
    $("match").onclick = () =>
      run(() => manage("chapter", { value: String(primary) }));
  $("align").onclick = () =>
    run(() => manage("chapter", { value: $("chapter").value }));
  if (f.hold) {
    $("main").disabled = true;
    $("align").disabled = true;
    return;
  }
  if (!r) return;
  let page = r.page || idx + 1,
    visual = /^(pptx?|pdf|jpe?g|webp|png)$/.test(f.kind);
  const meta = await api(media("meta", page));
  $("content").innerHTML =
    `<div class="row">${button("上一段", "prev")}<select id="page">${f.results.map((v, j) => `<option value="${j}" ${idx === j ? "selected" : ""}>${h(v.loc)} ${v.checked ? "已校对" : v.ocr ? "OCR" : ""}</option>`).join("")}</select>${button("下一段", "next")}</div>
 <div class="row">第 ${idx+1} 条至 <input id="rangeEnd" type="number" min="${idx+1}" max="${f.results.length}" value="${idx+1}"> 条
 ${button("应用上方章号到区间","assignRange")}
 ${last ? button("撤销第 "+(last.index+1)+"–"+(last.end+1)+" 条校准","undoRange") : ""}
 ${h(current?.reason || "")}${current?.chapterAuto ? " · 自动归章（题型特征与 " + current.chapterAuto.count + " 份同类资料一致，可手动校准）" : ""} ${h(current?.chapterHint?.map(x=>"建议第 "+x.ch+" 章（同考法 "+x.count+" 份资料）").join("；") || "")}</div>
 ${chapterReview(pageRows)}
 ${f.pageLinks ? `<div class="row" id="wordLinks"><b>${f.kind==="pdf"?"对应 Word 原文":"固定版式 PDF"}</b>${f.pageLinks[idx].map(x=>`<button class="link" data-file="${h(x.file)}" data-part="${x.part}">${h(x.label)}</button>`).join("") || "未找到唯一匹配，请对照原件"}</div>` : ""}
 ${visual ? `${button("查看原页", "render")}<input type="number" min="1" id="physical" value="${page}"> ${f.kind === "ppt" ? "旧 PPT 文本段和物理页可能不一致，请核对。" : ""}${/^(pptx?|pdf)$/.test(f.kind) ? button("识别页面表格", "tabulate") + button("重新 OCR 本页", "rescan") : ""}` : ""}
 ${f.kind === "pdf" ? '<div id="slideTools"></div>' : ""}
 <div id="tables">${meta.tables
   .filter((t) => f.kind === "docx" || t.page === page)
   .map((t) => grid(t.grid))
   .join("")}</div>
 ${meta.images.length ? `<details><summary>内嵌图片 · ${meta.images.length}</summary>${meta.images.map((_, i) => `<img loading="lazy" src="${media("embedded", i + 1)}">`).join("")}</details>` : ""}
 <div id="cropper" hidden><p>拖框选择题图，或按打印布局分格。先核对页码，选区只保留图像。</p>
 <div id="imgwrap"><canvas id="canvas"></canvas></div><input id="rows" type="number" value="2" min="1" max="8"> 行 × <input id="cols" type="number" value="1" min="1" max="8"> 列 ${button("生成分格", "split")}<div id="cells"></div>
 <img id="clip"><div><button id="ocr">选区 OCR 与网格</button><select id="vision"><option value="graph">通用视觉：自动机与流程图</option><option value="binaryGraph">自动机专项（a,b；单个数字或 X/Y/Z 状态）</option><option value="tree">思维导图与语法树</option><option value="formula">公式转 LaTeX</option><option value="table">表格行列识别</option></select><button id="interpret">本地视觉解读</button></div><br>${button("复制选区", "copy")}${button("下载 PNG", "png")}${button("取消选区", "clear")}</div>
 ${r.question ? recordView(r.question) : ""}<h3>文字校对</h3><p id="cue">${r.ocr ? "OCR 低置信行：" + r.uncertain + "。箭头、上下标和空串 ε 需核对。" : "修改只写入课程副本，不覆盖原文件。"}</p>
 <textarea id="text">${h(r.text)}</textarea>${r.revisions?.length ? "<details><summary>修订记录 · " + r.revisions.length + " 次</summary>" + r.revisions.map((x) => "<pre>" + h(x.text) + "</pre>").join("") + button("恢复初始文本", "original") + "</details>" : ""}
 ${button("保存校对", "edit")}${button("按位置看层级", "tree")}${button("整理特殊符号", "symbols")}
 <pre id="lines"></pre>
 <h3>整理为题目或知识卡</h3><select id="questions"></select>
 <textarea id="question" placeholder="题干或摘录，保存前核对配图"></textarea>
 <input id="answer" placeholder="已公布的参考答案，不确定则留空"><input id="mine" placeholder="我的历史答案"><input id="comment" placeholder="教师批语、解析">
 <button id="card">加入知识卡</button><button id="exam">加入题库</button><p id="saved"></p>`;
  setupSlides(r);
  if (r.cell) {
    $("rescan").hidden = true;
    $("tree").hidden = true;
    $("physical").disabled = true;
    $("render").textContent = "查看原页并定位第 " + r.cell + " 格";
    if (!r.text)
      $("cue").textContent = "本格没有可读文字，请查看原图并手动补录。";
  }
  if ($("physical"))
    $("physical").onchange = () => {
      cut = null;
      $("cropper").hidden = true;
      $("tables").innerHTML = "";
    };
  for(const b of $("content").querySelectorAll("[data-suggest-chapter]")) {
    b.onclick=()=>{
      $("chapter").value=b.dataset.suggestChapter;
      b.closest(".chapter-review").querySelector('[role="status"]').textContent=
        "已填入第 "+b.dataset.suggestChapter+" 章，尚未保存。";
    };
  }
  $("assignRange").onclick = () => run(() => manage("chapterRange", {
    end: Number($("rangeEnd").value)-1, value: $("chapter").value,
  }));
  if ($("undoRange")) $("undoRange").onclick = () => run(() => manage("undoRange"));
  $("page").onchange = (e) => run(() => openFile(id, +e.target.value));
  $("prev").onclick = () => run(() => openFile(id, Math.max(0, idx - 1)));
  $("next").onclick = () => run(() => openFile(id, idx + 1));
  $("text").onchange = prepare;
  if ($("original"))
    $("original").onclick = () =>
      run(() => manage("edit", { text: r.revisions[0].text }));
  $("edit").onclick = () =>
    run(() => manage("edit", { text: $("text").value }));
  $("tree").onclick = () => {
    $("lines").textContent =
      meta.boxes
        .map(
          ([x, y, t, p]) =>
            "  ".repeat(Math.min(12, Math.floor(x / 130))) +
            (p < 0.84 ? "? " : "") +
            t,
        )
        .join("\n") || "当前资料无 OCR 坐标。缩进仅表示横向位置。";
  };
  $("symbols").onclick = () => {
    $("text").value = $("text")
      .value.replace(/[-—]\s*[>»]/g, "→")
      .replace(/\s*→\s*/g, " → ");
    $("cue").textContent = "已整理疑似箭头，请对照原图后再保存。";
  };
  cut = null;
  if (visual) {
    $("render").onclick = () => run(render);
    if ($("tabulate")) {
      $("tabulate").onclick = () =>
        run(async () => {
          $("tables").innerHTML =
            (await api(media("tables", physical()))).map(grid).join("") ||
            "未检测到原生表格。可框选保留原图。";
        });
      $("rescan").onclick = () =>
        run(async () => {
          const row = await api(media("rescan", physical()));
          $("text").value = row.text;
          $("cue").textContent =
            "新识别结果，待核对后保存。低置信行：" + row.uncertain;
          prepare();
        });
    }
  }
  prepare();
  for (let [id, type] of [
    ["card", "知识卡"],
    ["exam", "题目"],
  ])
    $(id).onclick = () =>
      run(async () => {
        await manage("card", {
          type,
          text: $("question").value,
          answer: $("answer").value,
          mine: $("mine").value,
          comment: $("comment").value,
          physical: $("physical") ? physical() : null,
          cell: r.cell || null,
          image: cut?.toDataURL(),
        });
        $("saved").textContent = "已保存至下方摘录与题库";
      });
}

function recordView(q) {
  const pic = q.images.filter((id) =>
    c.files.some((f) => f.id === id && !f.hold && !f.duplicate),
  );
  return `<article class="assignment"><small>原位置 ${q.position} · ${h(q.type)}题${q.partial ? " · 部分选区，请复核" : ""}</small>
    <h3>${h(q.stem)}</h3>${q.options.map((x) => "<p>" + h(x) + "</p>").join("")}
    ${pic.map((id) => '<img loading="lazy" alt="此题配图" src="' + media("render", 1, id) + '">').join("")}
    ${q.missing.map((m) => '<p class="warn">' + h(m) + "</p>").join("")}
    <details><summary>核对作答和参考答案</summary><pre>我的作答　${h(q.mine || "未提供")}\n参考答案　${h(q.answer || "未公布")}\n批注与解析　${h(q.comment || "未提供")}</pre></details></article>`;
}
function prepare() {
  const row = f.results[idx];
  const rawText = $("text").value;
  const parts = (
    row.question ? [rawText] : rawText.split(/\n(?=\s*\d{1,3}\s*[.、，．)）])/)
  ).filter((x) => x.trim());
  $("questions").innerHTML = parts
    .map((p, i) => `<option value="${i}">${h(p.slice(0, 48))}</option>`)
    .join("");
  $("questions").onchange = () => {
    if (row.question && row.text === rawText) {
      const q = row.question;
      $("question").value = [q.stem, ...q.options].join("\n");
      $("answer").value = q.answer || "";
      $("mine").value = q.mine;
      $("comment").value = q.comment;
      return;
    }
    let raw = parts[+$("questions").value] || "";
    let mine = raw.match(/(?:我的答案|我的作答|学生答案)[：: ]*([^\n]*)/)?.[1];
    const answer = raw
      .match(
        /(?:^|\s)(?:正确答案|参考答案|标准答案|答案)\s*[：:]\s*([^\n]*)/m,
      )?.[1]
      ?.trim();
    $("question").value = raw.split(
      /我的答案|我的作答|学生答案|正确答案|参考答案|标准答案|教师批语|答案解析|解析[:：]|\n答案[:：]/,
    )[0];
    $("answer").value =
      /^(?:未公布|未提供|暂无|无|未显示|未公开|待公布|暂未公布)[。.!！]?$/.test(
        answer,
      )
        ? ""
        : answer || "";
    $("mine").value = mine || "";
    $("comment").value =
      raw.match(/(?:教师批语|解析)[：: ]*([\s\S]*)/)?.[1] || "";
  };
  $("questions").onchange();
}
async function inspect(task) {
  const box = cut || $("canvas");
  let scaled = box;
  const scale = Math.min(1,1100 / Math.max(box.width, box.height),Math.sqrt(440000/(box.width*box.height)));
  if (task !== "ocr" && scale < 1) {
    scaled = document.createElement("canvas");
    scaled.width = box.width * scale;
    scaled.height = box.height * scale;
    scaled.getContext("2d").drawImage(box, 0, 0, scaled.width, scaled.height);
  }
  const pic = scaled.toDataURL();
  $("cue").textContent = "正在分析图片…";
  if (task === "table" && !cut && $("tabulate")) {
    const grids = await api(media("tables", physical()));
    if (grids.length) {
      $("tables").innerHTML = grids.map(grid).join("");
      $("cue").textContent = "已使用原生表格，请对照原图";
      $("lines").textContent = "";
      return;
    }
  }
  let result;
  try {
    result = await api("/api/action", {
      course: c.id,
      version: c.version,
      action: task === "ocr" ? "region" : "vision",
      task,
      image: pic,
    });
  } catch (error) {
    $("lines").textContent = "";
    $("cue").textContent = error.message + "，可对照原图手动校对或使用选区 OCR";
    return;
  }
  if (task !== "ocr") {
    $("lines").textContent = result.text +
      (result.comparison ? "\n\nOCR 对照（仅参考）\n" + result.comparison : "");
    $("cue").textContent = result.model + " · 待核对：" +
      (result.issues.join("；") || "结构通过，仍需核实方向、符号及内容");
    return;
  }
  $("cue").textContent = "选区 OCR，低置信行 " + result.uncertain + "，请校对";
  $("lines").textContent = result.text;
  if (result.grid?.length) $("tables").innerHTML = grid(result.grid);
  $("question").value = result.text;
  for (let field of ["mine", "answer", "comment"]) $(field).value = "";
}
function physical() {
  return Number($("physical").value);
}
async function render() {
  const blob = await api(media("render", physical()));
  $("ocr").onclick = () => run(() => inspect("ocr"));
  $("interpret").onclick = () => run(() => inspect($("vision").value));
  image?.close();
  image = await createImageBitmap(blob);
  cut = null;
  const canvas = $("canvas"),
    ctx = canvas.getContext("2d");
  canvas.width = image.width;
  canvas.height = image.height;
  const draw = () => ctx.drawImage(image, 0, 0);
  $("cropper").hidden = false;
  $("cells").replaceChildren();
  draw();
  let start;
  function point(e) {
    let r = canvas.getBoundingClientRect();
    return [
      Math.round(
        canvas.width * Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)),
      ),
      Math.round(
        canvas.height *
          Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)),
      ),
    ];
  }
  function crop(x, y, w, h) {
    if (w < 5 || h < 5) return;
    cut = document.createElement("canvas");
    cut.width = w;
    cut.height = h;
    cut.getContext("2d").drawImage(image, x, y, w, h, 0, 0, w, h);
    $("clip").src = cut.toDataURL();
    draw();
    ctx.lineWidth = 5;
    ctx.strokeStyle = "#3fa76a";
    ctx.strokeRect(x, y, w, h);
  }
  const row = f.results[idx];
  if (row.box && physical() === row.page) {
    const [x, y, x2, y2] = row.box.map((v, i) =>
      Math.round(v * (i % 2 ? image.height : image.width)),
    );
    crop(x, y, x2 - x, y2 - y);
    $("imgwrap").scrollTop = (y * canvas.clientWidth) / canvas.width;
  }
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    start = point(e);
  };
  canvas.onpointermove = (e) => {
    if (start) {
      const [x, y] = point(e);
      draw();
      ctx.lineWidth = 5;
      ctx.strokeStyle = "#3fa76a";
      ctx.strokeRect(...start, x - start[0], y - start[1]);
    }
  };
  canvas.onpointerup = (e) => {
    if (!start) return;
    const [x, y] = point(e),
      [a, b] = start;
    crop(Math.min(x, a), Math.min(y, b), Math.abs(x - a), Math.abs(y - b));
    start = null;
  };
  canvas.onpointercancel = () => {
    start = null;
    draw();
  };
  $("split").onclick = () => {
    const rows = +$("rows").value,
      cols = +$("cols").value;
    if (![rows, cols].every((v) => Number.isInteger(v) && v >= 1 && v <= 8))
      return alert("行列为 1 至 8 的整数");
    $("cells").replaceChildren();
    for (let i = 0; i < rows * cols; i++) {
      const b = document.createElement("button");
      b.textContent = "第 " + (i + 1) + " 格";
      b.onclick = () =>
        crop(
          ((i % cols) * image.width) / cols,
          (Math.floor(i / cols) * image.height) / rows,
          image.width / cols,
          image.height / rows,
        );
      $("cells").append(b);
    }
  };
  $("copy").onclick = async () => {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          "image/png": new Promise((r) => (cut || canvas).toBlob(r)),
        }),
      ]);
      $("cue").textContent = "已复制";
    } catch {
      alert("未允许复制，请下载 PNG");
    }
  };
  $("png").onclick = () => {
    let a = document.createElement("a");
    a.download = f.name + "-p" + physical() + ".png";
    a.href = (cut || canvas).toDataURL();
    a.click();
  };
  $("clear").onclick = () => {
    draw();
    cut = null;
    $("clip").removeAttribute("src");
  };
  if (!cut) $("clear").onclick();
}
function receiveBlocks(text) {
  return String(text || "")
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .map((s) => s.trim())
    .filter(Boolean);
}
function receiveCleanTitle(value) {
  return String(value || "")
    .replace(
      /(?:姓名|学号|账号|帐号|用户名|用户ID|登录名|工号|手机号|手机|电话|邮箱|email|student[ _-]?id|user[ _-]?id|username|login)\s*(?:[:：]\s*|\s+)[A-Za-z0-9_\-@.\u4e00-\u9fa5·]{2,20}/gi,
      "",
    )
    .replace(
      /(?:cookie|session(?:id)?|token|ticket|signature|authorization|password|passwd)\s*[:=]\s*[^\s,;，；]{3,}/gi,
      "",
    )
    .replace(/^[\s\-–—|·:：]+|[\s\-–—|·:：]+$/g, "")
    .trim();
}
function receiveFileName(p) {
  const safe =
    receiveCleanTitle(p.title)
      .replace(/[\\/:*?"<>|]/g, "_")
      .slice(0, 60) || "采集资料";
  return (p.platform || "采集") + "-" + safe + ".bspot";
}
function receiveDisplayUrl(value) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const u = new URL(value);
    if (!/^https?:$/.test(u.protocol)) return "";
    return u.origin + u.pathname.replace(/;[^/]*/g, "");
  } catch {
    return "";
  }
}
function syncReceiveFields() {
  const existing = !!$("recvCourse").value;
  $("recvName").hidden = existing;
  $("recvScope").hidden = existing;
  if (!existing && !$("recvName").value.trim() && recvPacket)
    $("recvName").value = String(recvPacket.title || "采集资料").slice(0, 80);
}
async function loadReceiveCourses(selected = "") {
  let list = { courses: [] };
  try {
    list = await api("/api/list");
  } catch {}
  $("recvCourse").innerHTML =
    '<option value="">＋ 新建课程</option>' +
    (list.courses || [])
      .map((x) => `<option value="${h(x.id)}">${h(x.name)}</option>`)
      .join("");
  $("recvCourse").value =
    selected && [...$("recvCourse").options].some((o) => o.value === selected)
      ? selected
      : "";
  syncReceiveFields();
}
function showReceive() {
  const p = recvPacket;
  const blocks = receiveBlocks(p.text);
  const images = Array.isArray(p.images) ? p.images : [];
  const missingItems = Array.isArray(p.missingItems) ? p.missingItems : [];
  const missing = Math.max(Number(p.missing) || 0, missingItems.length);
  const shownTitle = receiveCleanTitle(p.title) || "未命名";
  $("receive").hidden = false;
  $("recvMeta").textContent = [
    p.platform || "未知来源",
    shownTitle,
    "版本 v" + (p.version || 1),
    p.seq ? "序号 " + p.seq : "",
    p.collectedAt ? "采集于 " + p.collectedAt : "",
    receiveDisplayUrl(p.url),
  ]
    .filter(Boolean)
    .join(" · ");
  $("recvSummary").textContent =
    "题数 " + blocks.length + " · 图片 " + images.length + " · 缺失 " + missing;
  $("recvMissing").replaceChildren(
    ...missingItems.map((s) => {
      const li = document.createElement("li");
      li.textContent = s;
      return li;
    }),
  );
  $("recvMissing").hidden = !missingItems.length;
  $("recvName").value = (receiveCleanTitle(p.title) || "采集资料").slice(0, 80);
  $("recvStatus").textContent =
    "传输完成：已收到采集包。请选择课程后点击「导入到课程」写入资料库。";
  loadReceiveCourses("");
  $("receive").scrollIntoView({ block: "start" });
}
window.bspotReceive = (packet) => {
  try {
    if (!packet || typeof packet !== "object" || Array.isArray(packet))
      throw Error("采集包格式错误");
    if (!["学习通", "雨课堂"].includes(packet.platform))
      throw Error("采集包平台无效");
    if (typeof packet.text !== "string" || !packet.text.trim())
      throw Error("采集包正文为空");
    if (packet.images !== undefined && !Array.isArray(packet.images))
      throw Error("采集包图片字段无效");
    recvPacket = packet;
    showReceive();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e.message };
  }
};
function importReceived() {
  if (recvBusy || !recvPacket) return;
  const p = recvPacket;
  const targetId = $("recvCourse").value;
  const newName = $("recvName").value.trim();
  if (!targetId && !newName) {
    $("recvStatus").textContent = "写入失败：请填写课程名或选择已有课程。";
    return;
  }
  recvBusy = true;
  $("recvImport").disabled = true;
  $("recvStatus").textContent = "正在传输并写入资料库…";
  (async () => {
    let before = null,
      name = newName,
      scope = $("recvScope").value.trim().slice(0, 500);
    if (targetId) {
      const current = await api(
        "/api/course?id=" + encodeURIComponent(targetId) + "&view=library",
      );
      if (!current) throw Error("课程不存在，请刷新后重试");
      before = current;
      name = current.name;
      scope = current.scope || "";
    }
    const form = new FormData();
    form.set("library", "1");
    form.set("name", String(name).slice(0, 90));
    form.set("scope", scope);
    form.set("source", p.platform);
    const filename = receiveFileName(p);
    form.append(
      "files",
      new File([JSON.stringify(p)], filename, { type: "application/json" }),
    );
    form.set("paths", JSON.stringify([filename]));
    if (targetId) {
      form.set("course", targetId);
      form.set("version", String(before.version));
    }
    await new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/upload");
      xhr.upload.onload = () => {
        $("recvStatus").textContent = "传输完成，正在写入资料库…";
      };
      xhr.onload = async () => {
        try {
          let data = {};
          try {
            data = JSON.parse(xhr.responseText);
          } catch {}
          if (xhr.status !== 200 || data.error) {
            reject(Error(data.error || "HTTP " + xhr.status));
            return;
          }
          const beforeCount = before?.files?.length || 0;
          const added = (data.files || []).slice(beforeCount);
          const failed = added.find((x) => x.kind === "bspot" && x.failed);
          if (failed) {
            try {
              await init(data.id);
            } catch {}
            $("recvStatus").textContent =
              "写入失败：采集包被拒绝（" +
              (failed.warnings || []).join("；") +
              "）";
            resolve();
            return;
          }
          const questions = added
            .filter((x) => x.kind === "bspot" && !x.duplicate && !x.failed)
            .reduce((n, x) => n + (x.parts || 0), 0);
          const images = added.filter(
            (x) =>
              /^(png|jpe?g|webp)$/.test(x.kind || "") &&
              !x.duplicate &&
              !x.failed,
          ).length;
          const message =
            questions > 0
              ? "写入完成：新增 " + questions + " 题、" + images + " 张图片。"
              : "写入完成：资料库已有相同内容，新增 0 题。";
          await init(data.id);
          $("recvStatus").textContent = message;
          resolve();
        } catch (e) {
          reject(e);
        }
      };
      xhr.onerror = () => reject(Error("无法连接本机服务"));
      xhr.ontimeout = () => reject(Error("写入超时"));
      xhr.send(form);
    });
  })()
    .catch((e) => {
      $("recvStatus").textContent = "写入失败：" + e.message + "，可重试。";
    })
    .finally(() => {
      recvBusy = false;
      $("recvImport").disabled = false;
    });
}
$("recvCourse").onchange = syncReceiveFields;
$("recvImport").onclick = importReceived;
$("recvCancel").onclick = () => {
  if (recvBusy) return;
  recvPacket = null;
  $("receive").hidden = true;
  $("recvMissing").replaceChildren();
  $("recvStatus").textContent = "";
};
run(async () => {
  let params = new URLSearchParams(location.search);
  await init(params.get("id"));
  if (c && params.get("file"))
    await openFile(params.get("file"), Number(params.get("part")) || 0);
});
