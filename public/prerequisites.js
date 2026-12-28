// These checks are local and deliberately do not create scored attempts.
const shortChecks = {
  ll: {
    method: "first",
    title: "FIRST / FOLLOW",
    intro: "填表前先试一题",
    success: "可以继续看填表示例。",
    rule: "从左往右找可能的首终结符。遇到可空符号要继续向后看。只有整个候选式可空，才把左部 FOLLOW 中的符号也作为填表列。",
    questions: [
      {
        prompt: "A → a | ε，b 是终结符。FIRST(A b) 是什么？",
        choices: ["{a, ε}", "{a, b}"],
        answer: 1,
        why: "A 可消失，后面的 b 就能打头。b 不能消失，所以整个串不可空。",
      },
      {
        prompt: "A → c | ε，FOLLOW(A) = {d}。A → ε 填入哪一列？",
        choices: ["d 列", "ε 列"],
        answer: 0,
        why: "ε 不占输入列。这个候选式可空，要看 FOLLOW(A)，因此选 d 列。",
      },
    ],
  },
  first: {
    method: "firstDefinition",
    title: "FIRST 集的定义",
    intro: "算集合前先辨认串首",
    rule: "FIRST 收集该符号串能推出的句型开头的终结符。能推出空串时才加入 ε。",
    questions: [
      {
        prompt: "X → m n | p。FIRST(X) 包含哪些符号？",
        choices: ["{m, p}", "{m, n, p}"],
        answer: 0,
        why: "n 跟在 m 后面，不会出现在串首。",
      },
      {
        prompt: "X → ε | p。FIRST(X) 包含 ε 吗？",
        choices: ["不包含", "包含"],
        answer: 1,
        why: "X 本身能推出空串。",
      },
    ],
  },
  series: {
    method: "ohm",
    title: "欧姆定律",
    intro: "求串联电流前先核对单位",
    rule: "理想电阻两端的电压 U 与电流 I 满足 U = IR。用伏特除以欧姆得到安培，用伏特除以千欧得到毫安。",
    questions: [
      {
        prompt: "6 V 加在 2 kΩ 的电阻两端，电流是多少？",
        choices: ["3 A", "3 mA"],
        answer: 1,
        why: "2 kΩ 等于 2000 Ω，6 ÷ 2000 = 0.003 A。",
      },
      {
        prompt: "4 Ω 的电阻中通过 0.5 A 电流，电压是多少？",
        choices: ["2 V", "8 V"],
        answer: 0,
        why: "U = IR = 0.5 × 4 V = 2 V。",
      },
    ],
  },
  cacheTime: {
    method: "cacheHit",
    title: "Cache 命中率",
    intro: "求平均访问时间前先算比例",
    rule: "在同一组访问记录中，命中率等于命中次数除以总次数，未命中率等于 1 减去命中率。",
    questions: [
      {
        prompt: "200 次访问中 10 次未命中，未命中率是多少？",
        choices: ["5%", "10%"],
        answer: 0,
        why: "10 ÷ 200 = 5%。",
      },
      {
        prompt: "命中率为 92%，额外开销应乘哪个比例？",
        choices: ["92%", "8%"],
        answer: 1,
        why: "只有 8% 的访问发生了未命中。",
      },
    ],
  },
  cache: {
    method: "cacheMapping",
    title: "Cache 映射方式",
    intro: "划分地址前先辨认映射方式",
    rule: "直接映射把每个主存块固定到一个 Cache 行。全相联可放任意行，组相联则先定位组再从组内选行。",
    questions: [
      {
        prompt: "某主存块只能放入一个指定行，采用哪种映射？",
        choices: ["全相联", "直接映射"],
        answer: 1,
        why: "同一主存块没有第二个可选行。",
      },
      {
        prompt: "一个块可放在同组两个不同的行中，是直接映射吗？",
        choices: ["不是", "是"],
        answer: 0,
        why: "有两个可选行，属于二路组相联。",
      },
    ],
  },
};
function skipReason(t) {
  if (t.state === "已复测") return "独立答对后已通过间隔复测，可跳过本次补课。";
  if (t.state === "待复测")
    return (
      "已独立答对，可暂跳本次补课，仍需间隔复测。" +
      (t.due
        ? t.due <= Date.now()
          ? "复测已到期。"
          : "复测时间 " + when(t.due)
        : "")
    );
  return "";
}
function prerequisitePanel(lesson) {
  const target = c.topics.find((t) => t.refs.some((r) => r.id === c.active));
  if (!target) return "";
  if (target.missing)
    return (
      '<aside class="tip">' +
      h(target.blockReason || "必要前置已离开复习范围，请在考点地图核对。") +
      "</aside>"
    );
  const spec = shortChecks[lesson.method];
  if (!spec) return "";
  const base = c.topics.find(
    (t) => t.method === spec.method && target.needed.includes(t.id),
  );
  if (!base && !target.bridge && (target.manual || lesson.method === "ll"))
    return "";
  const page = c.pages[base?.page ?? target.bridge?.page ?? c.active];
  if (!page || page.unverified) return "";
  const reason = base && skipReason(base);
  if (reason)
    return `<aside class="tip" id="skipPrerequisite">${h(spec.title)} · ${h(reason)}${ref(page)}</aside>`;
  return `<section class="box" id="precheck"><small>${h(spec.intro)} · 不计入独立成绩</small>
    <p>${target.bridge ? "仅为理解，不计考点。短测包含在 5 分钟补课内。" : base ? "对应前置 · " + h(base.name) : "本节自带基础回顾，可先试答。"}</p>
    <div class="part">${preQuestion(0, spec)}</div>
    <details class="reminder"><summary>补习 ${h(spec.title)}</summary>
      <p>${h(target.bridge?.text.replace(/^仅为理解，不计考点。/, "") || spec.rule)}</p>${page.id === c.active ? "<small>原文见本节讲义。</small>" : ref(page)}</details></section>`;
}
function preQuestion(i, spec) {
  const item = spec.questions[i];
  return `<b>${h(item.prompt)}</b><div class="row">${item.choices.map((v, j) => btn(v, "preAnswer", i + ":" + j, "ghost")).join("")}</div><p role="status"></p>`;
}
function preAction(a, b) {
  const [i, j] = b.dataset.id.split(":").map(Number);
  const spec = shortChecks[c.lesson.method],
    part = b.closest(".part");
  if (a === "preRetry") {
    part.innerHTML = preQuestion(i, spec);
    document.querySelector("#precheck .reminder").open = false;
    return;
  }
  const item = spec.questions[i],
    ok = item.answer === j;
  part.querySelector('[role="status"]').textContent =
    (ok ? "这一步正确，" + (spec.success || "可以继续。") : "先补习再换题。") +
    item.why;
  part.querySelector(".row").innerHTML = btn(
    "换一道短测",
    "preRetry",
    (i + 1) % spec.questions.length,
    "ghost",
  );
  if (!ok) document.querySelector("#precheck .reminder").open = true;
}
