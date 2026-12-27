const tutorActions = [
  "compareMethods",
  "textbook",
  "explain",
  "variation",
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
  const exact = q.kind === "gap";
  return `<article><small>${exact ? "原文回忆 · 本地挖空" : "AI 情境变式 · 同模型分开作答一致，非权威答案"}</small>
    ${q.warning ? `<p>未采用模型题：${h(q.warning)}。已切换至原文回忆。</p>` : ""}
    <h3>${h(q.question)}</h3>
    ${
      !q.submission
        ? `<label>请填写原文中的一个连续短语<input id="tutorAnswer" maxlength="120" autocomplete="off"></label>
    ${btn("提交并核对", "checkVariation", sectionId)}`
        : `<p>你的答案：${h(q.submission.value)} · ${q.submission.match ? "与参考词一致" : "文字不一致，请核对同义表达和题意"}</p>
    <p>参考词：<b>${h(q.answer)}</b></p><p>原文依据${q.relocated ? "（本地重新定位）" : ""}：</p><pre>${h(q.evidence)}</pre>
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
 ${ref(p)}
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
 ${r.quote ? `<small>原文：${h(r.quote)}</small>` : "<small>AI 补充，未匹配原文引用</small>"}</article>`,
   )
   .join("")}
 <label>我没懂的地方（可选）<input id="doubt" maxlength="300" placeholder="例如：为什么不能省略第二步？"></label>
 <select id="explainMode" aria-label="讲解方式"><option value="simple">生活类比</option><option value="deep">逐步推导</option><option value="contrast">对比正反例</option></select>
 ${btn("针对疑问讲解", "explain", p.id)}<em>保留最近三次讲解，每次按本段和本次问题生成。</em></section>`
     : ""
 }
 <section class="box" id="variants"><h3>迁移自测</h3><p>短答按原文字面核对，不计入独立掌握、模考或复测成绩。</p>
 ${q ? exerciseCard(q) : ""}
 ${(!q || q.submission) && qs.length < 10 ? btn(list.ai ? "生成新变式" : "生成原文回忆题", "variation", p.id) : ""}
 ${qs.length > 1 ? `<details><summary>之前的作答</summary>${qs.slice(0, -1).map(exerciseCard).join("")}</details>` : ""}
 </section>`;
}
async function tutorAction(a, id) {
  const extra = {};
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
    extra.answer = $("#tutorAnswer").value;
  } else if (list.ai) {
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
            ? "和本次问题"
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
  document
    .querySelector(
      a === "explain" ? "#dialogue" : a === "textbook" ? "#main" : "#variants",
    )
    ?.scrollIntoView();
}
