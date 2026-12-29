// Classic scripts: the classroom supplies data already filtered for this view.
function coachPathPanel(path) {
  if (!path?.prerequisite && !path?.counterexample) return "";
  return `${path.prerequisite ? `<p><b>必要前置：</b>${h(path.prerequisite)}</p>` : ""}
    ${path.counterexample ? `<details><summary>反例纠偏 · 哪一步不能照搬？</summary><p>${h(path.counterexample)}</p></details>` : ""}`;
}
function coachGuidedPanel(g) {
  if (!g) return "";
  if (g.complete && g.review?.length)
    return `<p><b>下一轮重点：</b>${g.review.map(h).join("、")}。先遮住解析，试着自己走完这几步。</p>`;
  return g.task ? `<p><b>本步任务：</b>${h(g.task)}</p>` : "";
}
function coachDiagnosisPanel(d) {
  return d?.reason ? `<p><b>原答线索：</b>${h(d.reason)}</p>` : "";
}

const tutorActions = [
  "compareMethods",
  "textbook",
  "explain",
  "variation",
  "retrieve",
  "extractTask",
  "compound",
  "inferMethod",
  "verifiedTask",
  "checkVariation",
  "compileBook",
];
let sectionId, tutorCourse;
function courseSections() {
  return c.pages.filter(
    (p) =>
      p.on &&
      !p.unverified &&
      p.text.trim().length >= 8 &&
      !/^(?:课件页|课堂习题).*见配图/.test(p.text.trim()),
  );
}
function tutorialCard(u) {
  const x = u.book;
  return `<article><small>第 ${u.id + 1} 段 · AI 补充教材，须对照资料</small>
    <h2>${h(x.title)}</h2>
    ${x.quote ? `<aside class="tip"><b>课程原文</b><pre>${h(x.quote)}</pre></aside>` : "<em>模型引用未匹配，已隐藏。请展开原文核实。</em>"}
    <p>${h(x.beginner)}</p><h3>先弄懂这些词</h3><p>${h(x.terms)}</p>
    <h3>${x.derived ? "本地规则演算 · 直接左递归" : "一步一步理解"}</h3><p>${h(x.inference)}</p>
    <h3>题型 · ${h(x.task)}</h3><p><b>什么时候用：</b>${h(x.signal)}</p>
    <p><b>${x.ordered ? "原文步骤" : "建议解法"}：</b>${h(x.strategy)}</p>
    <p><b>易错点：</b>${h(x.trap)}</p>${ref(c.pages[u.id])}</article>`;
}
function exerciseCard(q) {
  if (q.kind === "compound")
    return `<article><h3>分项自测</h3><p>${h(q.question)}</p>${q.expression && !q.submission ? `<label>可选：仅用加法或乘法的交换律、结合律重排<input id="formula" maxlength="100"></label><small>改写时忽略原步骤标签，按新算式先左后右、先子式后父式逐栏填值。每步数值及前置均正确得 1 分。</small>` : ""}${q.submission?.total ? `<p>分项得分：${q.submission.earned}/${q.submission.total} ${h(q.submission.formula || "")}</p>` : ""}${q.submission ? `<b>${q.submission.match ? "全部吻合" : "请复查未吻合项"}</b><p>${h(q.submission.reason)}</p>${q.submission.parts.map((x, i) => `<p>${i + 1}. ${h(x.label)}：${h(x.value)} · ${x.match ? "吻合" : "参考 " + h(x.answer)}（${h(x.reason)}）</p>`).join("")}<small>原文：${h(q.evidence)}</small>` : q.fields.map((x, i) => `<label>${i + 1}. ${h(x)}<input name="compoundPart" maxlength="120" autocomplete="off"></label>`).join("") + btn("逐项核对", "checkVariation", sectionId)}</article>`;

  const exact = q.kind === "gap",
    rule = ["arithmetic", "production"].includes(q.kind);
  return `<article><small>${rule ? "本地规则演算" : exact ? "原文回忆 · 本地挖空" : "AI 情境变式 · 同模型分开作答一致，非权威答案"}</small>
    ${q.warning ? `<p>未采用模型题：${h(q.warning)}。已切换至原文回忆。</p>` : ""}
    <h3>${h(q.question)}</h3>
    ${
      !q.submission
        ? `<label>${rule ? "按题目规定格式填写" : "请填写原文中的一个连续短语"}<input id="tutorAnswer" maxlength="120" autocomplete="off"></label>
    ${btn("提交并核对", "checkVariation", sectionId)}`
        : `<p>你的答案：${h(q.submission.value)} · ${q.submission.match ? "与参考结果一致" : "结果不一致，请复核题意和格式"} · ${h(q.submission.reason || "逐字核对")}</p>
    <p>参考结果：<b>${h(q.answer)}</b></p><p>原文依据${q.relocated ? "（本地重新定位）" : ""}：</p><pre>${h(q.evidence)}</pre>
    <p>${h(q.explanation)}</p>${q.reason ? `<details><summary>第二次解题依据</summary>${h(q.reason)}</details>` : ""}`
    }
    </article>`;
}
function methodComparison() {
  const m = c.comparison;
  if (!m) return "";
  return `<article><small>AI 归纳 · 最近一组，非老师标准答案</small><h3>${h(m.family)}</h3>
 ${m.ids.map((id, i) => "<b>材料 " + (i + 1) + "</b>" + ref(c.pages[id])).join("")}
 <p>如何识别：${h(m.cues)}</p><p>解题方法：${h(m.process)}</p>
 <p>不能照搬：${h(m.exceptions)}</p><p>验算：${h(m.selfCheck)}</p></article>`;
}
function stepSource(item) {
  if (!item) return "";
  return `<small>${h(item.status)}${item.quote ? " · 本段第 " + (item.offset + 1) + " 字起：" + h(item.quote) : ""}</small>`;
}
function tutorView() {
  if (!c.groups.length)
    return '<section class="box">请先确认课程范围。</section>';
  const pages = courseSections(),
    units = c.tutorials || [];
  if (!pages.length)
    return '<section class="box">没有可用正文。请到资料中心核对 OCR 或导入含正文的章节。</section>';
  if (tutorCourse !== c.id) {
    sectionId = c.active;
    tutorCourse = c.id;
  }
  const p =
    pages.find((x) => x.id === sectionId) ||
    pages.find((x) => x.id === units.at(-1)?.id) ||
    pages[0];
  sectionId = p.id;
  const u = units.find((x) => x.id === sectionId),
    books = units.filter((x) => x.book);
  const qs = u?.exercises || [],
    q = qs.at(-1);
  return `<section class="box"><small>跨课程自学 · 已生成 ${books.length} 节</small><h2>我的速成教材</h2>
 <label>选择已确认的课程片段<select id="tutorSection">${pages.map((x) => `<option value="${x.id}" ${p.id === x.id ? "selected" : ""}>#${x.id + 1} · ${src(x)} · ${x.hidePreview ? "含练习题" : h(x.text.slice(0, 36))}</option>`).join("")}</select></label>
 ${btn("开始互动课", "lab:begin", p.id)}${ref(p)}
 ${
   list.ai
     ? `<div class="row">${btn(u?.book ? "重新生成本节" : "生成本节教材", "textbook", p.id)}
 ${btn("批量编写教材", "compileBook", p.id, "ghost")}</div>
 <details><summary>批量选择 · 勾选 1–3 段，教材只生成未编写的片段</summary>
 ${pages.map((x) => `<label><input type="checkbox" name="compilePart" value="${x.id}">#${x.id + 1} · ${src(x)}</label>`).join("")}
 ${btn("比较题型与解法", "compareMethods", p.id, "ghost")}</details>`
     : "<p>未配置模型，可使用原文回忆和已有教材。</p>"
 }
 ${
   books.length
     ? `<details><summary>连续阅读与方法索引 · ${books.length} 节</summary>
 ${books.map((x) => btn(x.book.task, "tutor", x.id, "link")).join("")}
 ${books.map(tutorialCard).join("")}</details>`
     : ""
 }</section>
 ${methodComparison()}
 <section id="references">${btn("检索全课解题依据", "retrieve", p.id)}
 ${u?.refs ? (u.refs.length ? `<p>相关段落，不是已证实的推导。按当前范围检索，资料变化后可重新检索。</p>${u.refs.map((r) => `<article><b>${{ topic: "主题", first: "第一步", next: "后续", verify: "验算", principle: "原理" }[r.stage]} · ${src(c.pages[r.id])}</b><p>${h(r.quote)}</p>${ref(c.pages[r.id])}</article>`).join("")}` : "没有找到可用依据，请补充教材或已校对课件。") : ""}</section>
 ${list.ai ? btn("归纳本段解法", "inferMethod", p.id) : ""}
 ${
   u?.methodCard
     ? `<article id="methodCard"><h3>候选题型 · ${h(u.methodCard.family)}</h3><small>AI 推测的练习，不代表原题或标准答案。</small>${Object.entries(
         {
           cue: "原句",
           given: "已知",
           goal: "目标",
           principle: "为什么",
           first: "第一步",
           next: "接下来",
           verify: "验算",
           exception: "边界",
           probe: "换条件试试",
         },
       )
         .map(([k, label]) =>
           u.methodCard.trace?.[k] && !u.methodCard.trace[k].quote
             ? `<details><summary>${label} · 无充分依据，展开复核</summary><p>${h(u.methodCard[k])}</p></details>`
             : `<p><b>${label}</b> · ${h(u.methodCard[k])}</p>${stepSource(u.methodCard.trace?.[k])}`,
         )
         .join("")}</article>`
     : ""
 }
 ${u?.book ? tutorialCard(u) : ""}
 ${
   list.ai
     ? `<section class="box" id="dialogue"><h3>换一种讲法</h3>
 ${(u?.replies || [])
   .map(
     (
       r,
     ) => `<article><b>${h(r.doubt || "从头解释")}</b><p>${h(r.explanation)}</p>
 <p>举例：${h(r.example)}</p><p>试着回答：${h(r.check)}</p>
 ${r.quote ? `<small>原文摘录（不代表整段 AI 解释已核实）：${h(r.quote)}</small>` : "<small>AI 补充，未匹配原文引用</small>"}</article>`,
   )
   .join("")}
 <label>我没懂的地方（可选）<input id="doubt" maxlength="300" placeholder="例如：为什么不能省略第二步？"></label>
 ${u?.guide ? `<p>根据自测：${h(u.guide.reason)}</p>` : ""}
 <select id="explainMode" aria-label="讲解方式"><option value="adaptive">按自测调整</option><option value="simple">生活类比</option><option value="deep">逐步推导</option><option value="contrast">对比正反例</option><option value="prerequisite">补前置知识</option></select>
 ${btn("针对疑问讲解", "explain", p.id)}<em>保留最近三次讲解，可接续上一轮自检问题和本段方法原理。</em></section>`
     : ""
 }
 <section class="box" id="variants"><h3>迁移自测</h3><p>短答按原文字面核对，不计入独立掌握、模考或复测成绩。</p>
 ${(!q || q.submission) && qs.length < 10 ? btn("多解取证练习", "extractTask", p.id) : ""}
 ${(!q || q.submission) && qs.length < 10 ? btn("分步验算或多空回忆", "compound", p.id) : ""}
 ${q && !q.submission && qs.length < 10 ? `<label><input type="checkbox" id="continueStudy">提交后${list.ai ? "自动补讲并" : ""}继续下一题（仅本次）</label>` : ""}
 ${q ? exerciseCard(q) : ""}
 ${(!q || q.submission) && c.syllabus?.chapters.some((ch) => ch.sections.some((s) => s.rows.some((r) => r.id === p.id && r.canVerify))) ? btn("做一道可验算题", "verifiedTask", p.id) : ""}
 ${(!q || q.submission) && qs.length < 10 ? btn(list.ai ? "生成新变式" : "生成原文回忆题", "variation", p.id) : ""}
 ${qs.length > 1 ? `<details><summary>之前的作答</summary>${qs.slice(0, -1).map(exerciseCard).join("")}</details>` : ""}
 </section>`;
}
async function tutorAction(a, id) {
  const extra = {};
  const follow = a === "checkVariation" && $("#continueStudy")?.checked;
  const coach =
    follow &&
    list.ai &&
    confirm(
      "提交后将本段前1600字、自测反馈、上一轮自检问题与已核实摘录发送给配置模型，讲解后再出本地练习。取消则仅继续本地练习。",
    );
  let ids = [id];
  if (a === "compileBook" || a === "compareMethods") {
    ids = Array.from(
      document.querySelectorAll("[name=compilePart]:checked"),
      (x) => Number(x.value),
    );
    if (!ids.length || ids.length > 3)
      throw Error("请展开批量选择并勾选 1–3 段");
    if (a === "compareMethods") {
      if (ids.length < 2) throw Error("比较需要 2–3 段资料");
      extra.ids = ids;
    } else {
      ids = ids.filter((x) => !c.tutorials.some((u) => u.id === x && u.book));
      if (!ids.length) throw Error("所选教材均已生成");
      a = "textbook";
    }
  }
  if (a === "checkVariation") {
    extra.key = c.tutorials.find((u) => u.id === id).exercises.at(-1).key;
    const fields = document.querySelectorAll("[name=compoundPart]");
    if ($("#formula")) extra.formula = $("#formula").value;
    if (fields.length) extra.answers = Array.from(fields, (x) => x.value);
    else extra.answer = $("#tutorAnswer").value;
  } else if (
    list.ai &&
    a !== "retrieve" &&
    a !== "verifiedTask" &&
    a !== "compound" &&
    a !== "extractTask"
  ) {
    if (a === "explain") {
      extra.mode = $("#explainMode").value;
      extra.doubt = $("#doubt").value;
    }
    if (
      !confirm(
        "将所选 " +
          ids.length +
          " 段正文（每段最多 1600 字）" +
          (a === "explain"
            ? "和本次问题、上一轮自检问题、原文方法原理及自适应模式下的自测反馈（不含作答原文）（如有）"
            : a === "variation"
              ? "和最近三条变式题干"
              : "") +
          "发送给配置的模型服务？",
      )
    )
      return;
  }
  for (const part of a === "compareMethods" ? ids.slice(0, 1) : ids) {
    sectionId = part;
    await action(a, { id: part, ...extra }, "tutor");
  }
  if (follow) {
    if (coach)
      await action("explain", { id, mode: "adaptive", doubt: "" }, "tutor");
    await action("followTask", { id }, "tutor");
    if (coach) a = "explain";
  }
  document
    .querySelector(
      a === "retrieve"
        ? "#references"
        : a === "inferMethod"
          ? "#methodCard"
          : a === "explain"
            ? "#dialogue"
            : a === "textbook"
              ? "#main"
              : "#variants",
    )
    ?.scrollIntoView();
}

function readerExercises(section, pending) {
  if (pending) {
    const resume = c.syllabus.chapters.flatMap(ch => ch.sections)
      .flatMap(s => s.rows).find(r => r.practice === "resume");
    return `<aside>有未完成的练习，请先继续原题。${resume ? btn("继续原题", "train", resume.id) : btn("返回课堂", "learn")}</aside>`;
  }
  const rows = section.rows.filter(r => r.practice);
  const fresh = rows.filter(r => r.practice === "fresh");
  const topics = fresh.length ? fresh : rows.filter(r => r.practice === "review");
  const choices = topics.length ? topics : rows;
  if (!choices.length) return "<p>本节暂无可用的本地练习。请先复述要点和适用条件，再对照原文核对。</p>";
  const tip = fresh.length ? "先看讲解和例题，或直接独立做一道未见题。" :
    topics.length ? "本节暂无可用的未见题，可以回看讲解和例题。" :
    "本节仅提供原文回忆，不计入独立解题验证。";
  return `<section class="box" id="readerExercises"><h3>本节练习</h3><p>${tip}</p>${choices.map(r =>
    `<div class="row"><span>#${r.id + 1} · ${h(r.title)}</span>${btn(r.practice === "recall" ? "原文回忆" : "本地讲解与例题", "startTask", r.id, "ghost")}${r.practice === "fresh" ? btn("独立做一道未见题", "readerPractice", r.id) : ""}</div>`
  ).join("")}</section>`;
}
function bookSource(r) {
  return [r.main && "主资料", r.role, r.teacher, r.caution].filter(Boolean).join(" · ");
}
function bookContinuity(s) {
  const entries = [];
  if (s.objective) entries.push(["本节目标", s.objective.goal, s.objective.id]);
  for (const t of s.taught || []) {
    entries.push([`第 ${t.section} 节已讲（AI，非掌握记录）`, `${t.goal} · ${t.steps}`]);
    entries.push(["先试着回忆", t.recall]);
  }
  for (const r of s.recap) entries.push(["上节原文回顾", r.excerpt, r.id]);
  for (const r of s.requirements) entries.push([r.kind, r.quote, r.id]);
  for (const d of s.background) entries.push(["前文术语 · " + bookSource(d), d.quote, d.id]);
  for (const d of s.conflicts || []) {
    entries.push(["同名待辨 · " + d.term, "原文表述不同，先核对语境，不自动套用。"]);
    for (const v of d.variants) entries.push([bookSource(v), v.quote, v.id]);
  }
  return entries;
}
function readerView() {
  const sy = c.syllabus;
  if (!sy?.count)
    return '<section class="box">请先确认范围，核对 OCR 或补充正文。预留题、答案和仅有配图的页面不会编入教材。</section>';
  const sections = sy.chapters.flatMap((ch) =>
    ch.sections.map((s) => ({ ...s, name: ch.name })),
  );
  const {key, selected} = readingPosition(sections);
  const index = selected >= 0 ? selected : 0;
  const s = sections[index],
    l = s.lesson;
  const chapter = sy.chapters.find((ch) => ch.name === s.name);
  const gap = chapter.sections.findIndex((part) => !part.lesson);
  const pending = gap < 0 ? [] : chapter.sections.slice(gap);
  const groups = sy.clusters.filter((g) => g.ids.length > 1);
  return (
    (key && selected < 0 ? `<aside class="warn">上次阅读的小节已变化，已显示第一节。请从课程目录重新定位。${btn("从第一节重新开始", "readPart", 0, "ghost")}</aside>` : "") +
    todayPanel(sections) +
    knowledgePanel() +
    compactOverview() +
    `<section class="box"><small>范围内去重正文 ${sy.count} 段 · ${sections.length} 节 · 已精讲 ${sections.filter((x) => x.lesson).length} 节</small>
 <p>全文精读进度：${sections.filter((x) => x.lesson?.deep).length}/${sections.length} 节 · 已存分块 ${sections.reduce((a, x) => a + x.done, 0)} · 待校对 ${c.pages.filter((p) => p.unverified).length} 段</p>
 <div class="row">${list.ai && sections.some((x) => !x.lesson?.deep) ? btn("分块精读全课", "deepBook", index) : ""}${list.ai && sections.some((x) => !x.lesson) ? btn("生成全课速成教材", "writeCourse", index) : ""}${btn("导出全课 Markdown", "downloadBook", "", "ghost")}</div>
 <h2>${h(s.name)} · ${h(s.rows[0].title)}</h2>
 <label>课程目录<select id="readerIndex">${sections.map((part, i) => `<option value="${i}" ${index === i ? "selected" : ""}>${h(part.name)} · 第 ${i + 1} 节 · ${h(part.rows[0].title)}${part.lesson ? " · 已精讲" : ""}</option>`).join("")}</select></label>
 <p>目录保留原顺序，节内串讲优先主资料和课件。每节最多 8 段；只有题干时请补充讲义。</p>
 ${list.ai && pending.length ? `<div class="row">${l ? "" : btn("从本节开始精讲", "writeOne", index)}${btn("连续编写本章 · 余 " + pending.length + " 节", "writeChapter", index, "ghost")}</div>` : ""}
 </section>
 <article>${s.bridge ? "<small>接上节：" + h(s.bridge) + "</small>" : ""}
 ${bookContinuity(s).map(([label, text, id]) => `<p><b>${h(label)}</b> · ${h(text)}</p>${id == null ? "" : ref(c.pages[id])}`).join("")}
 ${
   sy.dependencies?.length
     ? `<details><summary>知识依赖图 · ${sy.dependencies.length} 条候选关系（术语复现不等于必修）</summary>${sy.dependencies
         .map((e) => {
           const a = sections.findIndex((x) => x.key === e.from),
             b = sections.findIndex((x) => x.key === e.to);
           return `<p>${btn("第" + (a + 1) + "节", "readPart", a, "link")} → ${e.prerequisite ? "明确前置" : "术语复现"} · ${h(e.term)} → ${btn("第" + (b + 1) + "节", "readPart", b, "link")}${e.prerequisite ? " · " + h(e.prerequisite) : ""}</p>`;
         })
         .join("")}</details>`
     : ""
 }
 ${l ? `<small>AI 串讲 · ${l.deep ? "分块精读版" : "基于每段前 350 字"}，请对照下方资料</small><h2>${h(l.goal)}</h2><p>${h(l.basics)}</p><h3>从原理到步骤</h3><p>${h(l.steps)}</p><h3>跟做示例</h3><p>${h(l.example)}</p><aside class="tip">${h(l.pitfall)}</aside>` : "<h3>本节原文导学</h3>"}
 ${s.rows.map((r) => `<h3>${["概念", "理解", "示例", "练习"][r.rank]} · ${h(r.title)}</h3><small>${h(bookSource(r))}</small><p>${h(r.excerpt)}</p>${ref(c.pages[r.id])}${btn("追问与自测", "tutor", r.id, "link")}`).join("")}
 <h3>合上资料，试着回答</h3><p>${h(l?.recall || "用自己的话解释「" + s.rows[0].title + "」，再举一个能用它解决的问题。")}</p>
 ${readerExercises(s, sy.pendingPractice)}
 ${s.next ? `<aside><b>下一节目标</b> · ${h(s.next.goal)}${ref(c.pages[s.next.id])}</aside>` : "<p>全课收束：试着串起各节方法，说明各自的适用条件。</p>"}
 <div class="row">${index ? btn("上一节", "readPart", index - 1, "ghost") : ""}${index + 1 < sections.length ? btn("下一节", "readPart", index + 1) : btn("查看盲区", "radar")}</div></article>
 ${transferPanel()}<section class="box"><h2>全课题型地图</h2><p>按任务线索和关键词归组 · ${groups.length} 组重复考法，${sy.clusters.length - groups.length} 条单独线索。计数为材料段数，不是考试概率。</p>
 ${sy.clusters.map((g) => `<details><summary>${h(g.name)} · ${g.ids.length} 段</summary><p>${h(g.tip)}</p>${list.ai && g.ids.length > 1 ? btn("归纳代表题解法", "groupMethods", sy.clusters.indexOf(g)) : ""}${g.ids.map((id) => btn("第 " + (id + 1) + " 段", "tutor", id, "link")).join("")}</details>`).join("")}
 </section>`
  );
}
// Only store the content-version key, never course text or a positional index.
const readingPositions = new Map();
function readingPosition(sections) {
  let key = readingPositions.get(c.id);
  if (!key) {
    try { key = localStorage.getItem("reader:" + c.id); } catch {}
  }
  return {key, selected: sections.findIndex(s => s.key === key)};
}
function rememberSection(key) {
  readingPositions.set(c.id, key);
  try { localStorage.setItem("reader:" + c.id, key); } catch {
    $("#notice").textContent = "浏览器不允许保存阅读位置，本次仅在当前页面保留。";
    $("#notice").hidden = false;
  }
}
function resumeReading() {
  if (!c.syllabus?.count) return "";
  const {selected} = readingPosition(c.syllabus.chapters.flatMap(ch => ch.sections));
  return selected > 0 ? btn(`继续阅读第 ${selected + 1} 节`, "readPart", selected) : "";
}
async function readerAction(a, id) {
  const sy = c.syllabus;
  if (a === "groupMethods") {
    const ids = sy.clusters[id].ids.slice(0, 3);
    if (
      !confirm(
        "发送本组前 " +
          ids.length +
          " 段（各最多1600字）给配置的模型归纳方法？",
      )
    )
      return;
    sectionId = ids[0];
    tutorCourse = c.id;
    return action("compareMethods", { id: sectionId, ids }, "tutor");
  }
  if (!sy?.count) return show("reader");
  const part = sy.chapters.flatMap((ch) => ch.sections)[id];
  if (!part) throw Error("目录已变化，请重新选择小节");
  rememberSection(part.key);
  if (a === "readPart") return show("reader");
  const chapter = sy.chapters.find((ch) => ch.sections.includes(part));
  const deep = a === "deepBook";
  const scope = (
    deep || a === "writeCourse"
      ? sy.chapters.flatMap((ch) => ch.sections)
      : a === "writeOne"
        ? [part]
        : chapter.sections
  );
  const first = scope.findIndex((s) => (deep ? !s.lesson?.deep : !s.lesson));
  if (first < 0) return;
  // Filling a gap or upgrading to deep reading changes the following lessons.
  const todo = scope.slice(first);
  const all = sy.chapters.flatMap((ch) => ch.sections);
  const affected = all.slice(all.indexOf(todo[0]) + 1).filter((s) => s.lesson).length;
  if (deep && todo.some((s) => s.chunks > 24))
    throw Error("有单节超过52800字符，请先拆分后精读。");
  const jobs = deep
    ? todo.flatMap((s) => Array(s.chunks - s.done + 1).fill(s))
    : todo;
  if (
    !confirm(
      (list.provider?.model || "当前模型") +
        " · " +
        (a === "writeCourse" ? "生成全课速成教材，跳过已连续完成的小节。" : "") +
        `共 ${todo.length} 节，${jobs.length} 次请求。` +
        (affected ? `接续内容变化将使后面 ${affected} 节旧讲解失效，本次范围内会重写，范围外需另行续写。` : "") +
        "发送范围内的标题、资料角色、教师标记、本节和下节目标、上节两条摘录、最近两节 AI 目标/方法/自检、最多四条术语原句与十二个待辨词。" +
        (deep
          ? "精读发送全部可用正文（含练习），每块最多2260字符（含重叠），再整合摘要。将更新原有速读版。"
          : "速读发送每段前350字（含练习）。") +
        "逐次保存，刷新暂停。继续？",
    )
  )
    return;
  for (const [i, s] of jobs.entries()) {
    rememberSection(s.key);
    $("#busy").textContent =
      "编写教材 " + (i + 1) + " / " + jobs.length + " · 已完成部分自动保存";
    try {
      await action("writeSection", { key: s.key, deep }, "reader");
    } catch (e) {
      throw Error(
        "教材在本批第 " +
          (i + 1) +
          " 次请求停止，之前已保存，重试从断点继续。" +
          e.message,
      );
    }
  }
}
const readingCache = new WeakMap();
function readingIndex(sy) {
  if (!sy) return new Map();
  if (!readingCache.has(sy))
    readingCache.set(
      sy,
      new Map(
        sy.chapters.flatMap((ch) =>
          ch.sections.flatMap((s) => s.rows.map((r) => [r.id, r])),
        ),
      ),
    );
  return readingCache.get(sy);
}
function compactReading(picks) {
  const rows = readingIndex(c.syllabus);
  const entries = picks
    .map((p) => ({ kind: p.kind, row: rows.get(p.id) }))
    .filter((p) => p.row);
  if (!entries.length) return "";
  return `<details><summary>精读与自检 · ${entries.length} 段</summary>
 ${entries.map(({ kind, row }) => `<h4>${h(kind)} · ${h(row.title)}</h4><p>${h(row.excerpt)}</p>${ref(c.pages[row.id])}${btn("本段精讲与自测", "tutor", row.id, "link")}${btn("互动课", "lab:begin", row.id, "link")}`).join("")}
 <p>先用一句话概括，再说出成立条件。合上原文后举一个反例。只有题目时先补充讲义，不把题干当成结论。</p></details>`;
}
function compactOverview() {
  const units = c.concepts || [];
  if (!units.length) return "";
  return `<section class="box"><small>按标题、概念别名和题型整理 · ${units.length} 个候选单元</small>
 <div class="row"><h2>知识单元速读</h2>${btn("按剩余时间排课", "plan")}</div>
 <p>不必逐页翻完。选择一个单元，先读定义和例子，再试着独立回答。时间紧时到突击计划勾选「零基础突击」。</p>
 <select id="conceptPick" aria-label="知识单元">${units.map((u, i) => `<option value="${i}">${h(u.chapter)} · ${h(u.name)}（${u.ids.length} 段）</option>`).join("")}</select>
 <div id="unitReading">${compactReading(units[0].picks)}</div></section>`;
}
document.addEventListener("change", (e) => {
  if (e.target.id === "conceptPick")
    $("#unitReading").innerHTML = compactReading(
      c.concepts[+e.target.value].picks,
    );
  if (e.target.id === "otherCourse") $("#transferResult").innerHTML = "";
});
function transferPanel() {
  const choices = list.courses.filter((x) => x.id !== c.id);
  if (!list.ai || !choices.length || !c.syllabus?.clusters.length) return "";
  return `<section class="box"><h2>跨课找相似解法</h2><label>对照课程<select id="otherCourse">${choices.map((x) => `<option value="${h(x.id)}">${h(x.name)}</option>`).join("")}</select></label>
 ${btn("比较两课方法", "transfer")}<div id="transferResult"></div></section>`;
}
async function compareCourses() {
  const select = $("#otherCourse"),
    other = select.value;
  if (
    !confirm(
      "将两课各最多20个候选组的标题和代表段前72字发送给配置的模型？只展示候选，不合并成绩。",
    )
  )
    return;
  const result = await api("action", {
    course: c.id,
    version: c.version,
    action: "transfer",
    other,
  });
  if (select.value !== other) return;
  $("#transferResult").innerHTML =
    `<p>本次比较 ${result.counts.join(" / ")} 组 · AI 建议，先核对两边题意</p>` +
    (result.pairs
      .map(
        (pair) => `<article><h3>${h(pair.skill)}</h3>
 <p>共用操作：${h(pair.shared)}</p><p>迁移边界：${h(pair.difference)}</p>
 ${pair.refs.map((r, i) => `<p>${i ? "对照课" : "本课"} #${r.page + 1} · ${h(r.name)}：${h(r.quote)}</p>`).join("")}</article>`,
      )
      .join("") || "<p>未找到有双侧原文支持的共同解法。不要强行套用。</p>");
  $("#transferResult").scrollIntoView();
}
