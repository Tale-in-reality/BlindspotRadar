// A PDF always keeps its physical pages. Only confirmed cells become study material.
function setupSlides(row) {
  const el = $("slideTools");
  if (!el) return;
  if (f.layout) {
    const { first, last, rows, cols, order, keep } = f.layout;
    el.innerHTML = `<p>原页 ${first}～${last} · ${rows} 行 × ${cols} 列 · ${order === "row" ? "先行后列" : "先列后行"} · 保留 ${keep.length} 格。拆页后请重新确认课堂范围。</p>
      ${button("撤销拆页", "undoSplit")}`;
    $("undoSplit").onclick = () =>
      run(async () => {
        if (
          !confirm(
            "恢复原页并移除本次拆页及分格校对。原件、原页校对与已保存的卡片都会保留。是否继续？",
          )
        )
          return;
        idx = row.page - 1;
        await manage("unsplit");
      });
    return;
  }
  el.innerHTML = `<details><summary>按打印版式拆页</summary>
    <p>按上下、左右等分页面，先核对缩略图。每次预览最多 240 格。范围外的页保持原样。</p>
    <div class="row">
    <label>行数 <input id="slideRows" type="number" min="1" max="8" value="2"></label>
    <label>列数 <input id="slideCols" type="number" min="1" max="8" value="2"></label>
    <label>从第 <input id="firstPage" type="number" min="1" max="${f.count}" value="1"> 页</label>
    <label>到第 <input id="lastPage" type="number" min="1" max="${f.count}" value="${Math.min(60, f.count)}"> 页</label>
    <select id="slideOrder" aria-label="阅读顺序"><option value="row">先行后列</option><option value="column">先列后行</option></select>
    ${button("预览拆页", "previewSplit")}</div>
    <div id="slidePreview" hidden><p>勾选要保留的格子。疑似空白格默认跳过，稀疏图表请人工核对。确认后对无文本的图像进行 OCR，随后请重新确认课堂范围。</p>
    <div class="thumbnails" id="thumbGrid"></div><button id="saveSplit"></button></div></details>`;
  const params = () => ({
    rows: +$("slideRows").value,
    cols: +$("slideCols").value,
    first: +$("firstPage").value,
    last: +$("lastPage").value,
    order: $("slideOrder").value,
  });
  let settings;
  el.querySelector(".row").oninput = () => {
    $("slidePreview").hidden = true;
  };
  const grid = $("thumbGrid");
  const chosen = () =>
    Array.from(grid.querySelectorAll("input:checked"), (input) => input.value);
  function recount() {
    let number = 0;
    for (const item of grid.querySelectorAll("label")) {
      item.querySelector("b").textContent = item.querySelector("input").checked
        ? "幻灯片 " + ++number
        : "跳过";
    }
    $("saveSplit").textContent = "确认拆页 · 保留 " + number + " 格";
    $("saveSplit").disabled = !number;
  }
  grid.onchange = recount;
  $("previewSplit").onclick = () =>
    run(async () => {
      settings = params();
      const rows = await api("/api/action", {
        course: c.id,
        version: c.version,
        action: "manage",
        op: "previewSplit",
        file: f.id,
        ...settings,
      });
      if (JSON.stringify(params()) !== JSON.stringify(settings))
        return "设置已变更，请重新预览。";
      grid.innerHTML = rows
        .map(
          (
            r,
          ) => `<label><img alt="原页 ${r.page} 第 ${r.cell} 格" src="data:image/png;base64,${r.thumb}">
      <span><input type="checkbox" value="${r.page}-${r.cell}" ${r.blank ? "" : "checked"}> <b></b></span>原页 ${r.page} · 第 ${r.cell} 格${r.blank ? " · 疑似空白" : ""}</label>`,
        )
        .join("");
      recount();
      $("slidePreview").hidden = false;
    });
  $("saveSplit").onclick = () =>
    run(async () => {
      if (JSON.stringify(settings) !== JSON.stringify(params()))
        throw Error("参数已变更，请先重新预览。");
      const keep = chosen();
      $("status").textContent = "正在按选区拆页，图像 OCR 可能需要几分钟…";
      idx = settings.first - 1;
      await manage("split", { ...settings, keep });
      return "已生成 " + keep.length + " 张幻灯片。请核对内容并重新确认范围。";
    });
}
