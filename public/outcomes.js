// 导读只读服务端复核过的摘要，不从历史快照、计划或自报成绩补算。
function learningEvidence(c) {
  const stats = c?.outcomes;
  if (!stats) return "";
  const metric = (label, m) => `<li><strong>${label}</strong>　${m?.total
    ? `独立通过 ${h(m.passed)} / ${h(m.total)} 题` : "暂无证据"}</li>`;
  const records = stats.evidence || [];
  const focus = records.find(e => e.step) || records.find(e => e.due) ||
    records.find(e => ["受助答对", "猜对", "低把握答对", "订正", "重练", "证据不足"].includes(e.state)) ||
    records.find(e => e.state === "原文回忆") || records.find(e => !e.retest) || records[0];
  const next = focus ? `${h(focus.title)} · ${h(focus.state)}。${focus.step ? `先检查「${h(focus.step)}」。` : ""}${h(focus.action)}` :
    "先选一节读例题，合上讲义，说出已知条件和第一步。有未见题时再独立做一道。";
  const counts = Object.entries({ recall: "原文回忆", helped: "受助答对", guessed: "猜对", unsure: "低把握答对", wrong: "新题答错" })
    .filter(([key]) => stats.practice?.[key] > 0)
    .map(([key, label]) => `${label} ${h(stats.practice[key])} 次`);
  const pending = [stats.due ? `已到期 ${h(stats.due)} 项` : "", stats.waiting ? `未满 24 小时 ${h(stats.waiting)} 项` : ""].filter(Boolean);
  return `<section class="box learning-evidence"><small>当前应考范围 · 本机练习</small>
    <h2>我能独立做到哪一步？</h2>
    <p class="sp-next"><strong>下一步</strong>　${next}</p>
    <ul>${metric("独立做同类新题", stats.first)}
      ${metric("隔 24 小时再做新题（复测）", stats.delayed)}
      ${metric("关键条件变了还能做（迁移）", stats.transfer)}</ul>
    ${counts.length ? `<p>${counts.join(" · ")}。这些记录不算独立通过。</p>` : ""}
    ${pending.length ? `<p>待复测：${pending.join(" · ")}。满 24 小时后再打开另一道题。</p>` : ""}
    <small>后两项也计入新题，不能相加。只换数字不算迁移。暂无证据不等于答错。</small>
  </section>`;
}

function outcomesView(stats) {
  if (!stats) return "";
  const line = (label, m) => `<p><strong>${label}</strong> · ${m.total
    ? `${m.passed} / ${m.total}（${Number((m.rate * 100).toFixed(1))}%）`
    : "尚未验证（0 题）"}</p>`;
  return `<section class="box"><small>本课 · 本机练习</small><h2>学习效果对照</h2>
    ${line("未见新题首次独立通过", stats.first)}
    ${line("改变条件后独立迁移", stats.transfer)}
    ${line("隔日新题独立复测", stats.delayed)}
    <p>未满 24 小时 ${stats.waiting} 项 · 已到期待测 ${stats.due} 项。未交卷不算失败。</p>
    <details><summary>哪些题计入分母？</summary>
    <p>只计当前范围内可核验的本地方法题，每题首次打开时须未见，按首次提交计一次。受助、猜测、把握不足或未记录、答错都留在分母，不算独立通过。</p>
    <p>后两项是新题的子集，可重叠。迁移需先独立通过同一方法，再改变关键条件；只换数值不算。复测需在独立通过至少 24 小时后才打开另一道新题。</p>
    <p>${stats.excluded} 次提交未纳入，包括旧证据不全、重复、预先曝光、原文回忆、模拟或已失效的记录。这里只反映站内作答，不证明真人无外援或实际考试效果。</p></details>
    ${(stats.evidence || []).map(e => `<div class="part"><strong>${h(e.title)} · ${h(e.state)}</strong>${e.change ? `<p>${h(e.change)}</p>` : ""}<p>${h(e.action)}</p></div>`).join("")}
    <h3>回填真实考试成绩</h3><p>仅作个人复盘，不计入训练通过率，也不能据此推断提分原因。可只填失分或遗漏考点。</p>
    <form id="examResult">
      <div class="row"><label>实际得分 <input name="score" type="number" min="0" step="0.01"></label>
      <label>满分 <input name="total" type="number" min="0.01" step="0.01" value="100"></label></div>
      <label>失分情况<textarea name="losses" maxlength="1000" rows="2"></textarea></label>
      <label>遗漏考点<textarea name="missed" maxlength="1000" rows="2"></textarea></label>
      <button type="submit">保存考试记录</button>
    </form>
    ${[...stats.results].reverse().map(r => `<div class="part"><em>自报 · ${new Date(r.at).toLocaleString()}</em>
      <h3>${r.score === null ? "未填成绩" : `${h(r.score)} / ${h(r.total)} 分`}</h3>
      ${r.losses ? `<p>失分：${h(r.losses)}</p>` : ""}${r.missed ? `<p>遗漏考点：${h(r.missed)}</p>` : ""}</div>`).join("")}
  </section>`;
}

document.addEventListener("submit", event => {
  if (event.target.id !== "examResult") return;
  event.preventDefault();
  event.stopImmediatePropagation();
  const fields = Object.fromEntries(new FormData(event.target));
  run(() => action("recordExamResult", fields, "history"));
});
