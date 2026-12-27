export const formats = {
  graph:
    '{"nodes":["状态名"],"edges":[{"from":"源","to":"目标","label":"输入符号"}],"initial":"初态","final":["终态"]}',
  tree: '{"nodes":["节点名"],"edges":[{"from":"父","to":"子"}],"root":"根节点名"}',
  table:
    '{"rows":[["左上格","右上格"],["左下格","右下格"]]}，一行一个数组，空格用空字符串',
  formula: '{"latex":"公式的 LaTeX 表达式","symbols":["关键符号"]}',
};
export function checkVisual(task, raw, ocr = "") {
  let data;
  const issues = [];
  try {
    data = JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi, ""));
  } catch {
    return { data: null, issues: ["模型未返回完整 JSON"] };
  }
  const valid = (x) => typeof x === "string" && !!x.trim();
  if (!data || typeof data !== "object")
    return { data: null, issues: ["缺少图形结构"] };
  if (task === "table") {
    const rows = data.rows;
    if (
      !Array.isArray(rows) ||
      !rows.length ||
      !rows.every(
        (r) =>
          Array.isArray(r) &&
          r.length &&
          r.length === rows[0].length &&
          r.every((v) => typeof v === "string"),
      )
    )
      issues.push("表格行列错位或缺少单元格");
  } else if (task === "formula") {
    if (
      !valid(data.latex) ||
      !Array.isArray(data.symbols) ||
      !data.symbols.length ||
      !data.symbols.every(valid)
    )
      issues.push("缺少公式或关键符号");
    // One plausible production is not a transcription of a multi-line derivation.
    const lines = ocr.split("\n").filter((line) => /→|->/.test(line)).length;
    const arrows =
      String(data.latex).match(/→|->|\\(?:longrightarrow|rightarrow|to)\b/g)
        ?.length ?? 0;
    if (lines >= 2 && arrows < lines)
      issues.push(
        "可能漏行：OCR 至少 " +
          lines +
          " 行产生式，视觉结果仅 " +
          arrows +
          " 个箭头",
      );
    let depth = 0;
    for (const x of String(data.latex)) {
      if (x === "{") depth++;
      if (x === "}" && --depth < 0) break;
    }
    if (depth) issues.push("公式括号不配对");
  } else {
    const { nodes, edges, root, initial, final } = data;
    if (
      !Array.isArray(nodes) ||
      !nodes.length ||
      !nodes.every(valid) ||
      !Array.isArray(edges)
    )
      return { data, issues: ["缺少节点或边"] };
    const ids = new Set(nodes),
      parents = new Map();
    if (ids.size !== nodes.length) issues.push("节点标识重复");
    for (const edge of edges) {
      if (!ids.has(edge?.from) || !ids.has(edge?.to)) {
        issues.push("存在悬空边");
        continue;
      }
      if (task === "graph" && !valid(edge.label)) issues.push("缺少边标签");
      if (task === "tree" && parents.has(edge.to))
        issues.push("子节点存在多个父节点");
      parents.set(edge.to, edge.from);
    }
    if (task === "tree") {
      const done = new Set([root]);
      if (!ids.has(root) || parents.has(root)) issues.push("根节点无效");
      for (const id of ids) {
        let k = id;
        const path = new Set();
        while (!done.has(k) && parents.has(k) && !path.has(k)) {
          path.add(k);
          k = parents.get(k);
        }
        if (!done.has(k)) {
          issues.push("存在环或孤立分支");
          break;
        }
        for (const v of path) done.add(v);
      }
    } else if (
      !ids.has(initial) ||
      !Array.isArray(final) ||
      !final.every((v) => ids.has(v))
    )
      issues.push("初态或终态无效");
  }
  if (
    /"(?:关键符号|公式的 LaTeX 表达式|左上格|节点名|状态名|根节点名|输入符号)"/.test(
      raw,
    )
  )
    issues.push("输出含格式示例占位词");
  if (/待核对|不确定|无法辨认|\?\?/.test(raw))
    issues.push("模型报告不确定内容");
  return { data, issues: [...new Set(issues)] };
}
export function sameVisual(task, data, expected) {
  if (!data) return false;
  if (task === "table")
    return JSON.stringify(data.rows) === JSON.stringify(expected.rows);
  const equal = (a, b) =>
    JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
  if (task === "formula")
    return (
      data.latex === expected.latex && equal(data.symbols, expected.symbols)
    );
  const edges = (g) =>
    g.edges.map((e) => JSON.stringify([e.from, e.to, e.label]));
  return (
    equal(data.nodes, expected.nodes) &&
    equal(edges(data), edges(expected)) &&
    (task === "tree"
      ? data.root === expected.root
      : data.initial === expected.initial && equal(data.final, expected.final))
  );
}
