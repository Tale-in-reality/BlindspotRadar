import { randomUUID } from "node:crypto";
import { analyze, anchor, revision, labelOf } from "./topics.js";
import { hash } from "./questions.js";

const schema = { schemaVersion: 1, task: "group-evidence", templateVersion: 1 };

// Resolve against the same allowlist as the map, not indices from an old export.
function index(c) {
  const refs = new Map();
  for (const t of analyze(c))
    for (const { id, role } of t.refs) {
      const p = c.pages[id];
      const key = anchor(p);
      const token = hash(c.id, revision(p), role, labelOf(c, p) || "");
      refs.set(id, { key, token, role, page: id, current: t.name });
    }
  return refs;
}

export function exportEvidence(c, ids) {
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    ids.length > 100 ||
    new Set(ids).size !== ids.length
  )
    throw Error("请选择 1～100 处不同来源");
  const refs = index(c);
  const fragments = ids.map((id) => {
    const r = refs.get(id);
    if (!r) throw Error("所选来源不可用");
    return { id: r.token, role: r.role };
  });
  const batch = randomUUID();
  const selection = fragments.map((f) => f.id);
  c.exports = [...(c.exports || []).slice(-9), { batch, selection }];
  return {
    ...schema,
    batch,
    fragments,
    candidates: [{ name: "", refs: [...selection] }],
  };
}

export function previewEvidence(c, data) {
  if (!data || Object.keys(schema).some((k) => data[k] !== schema[k]))
    throw Error("任务或版本不匹配");
  const batch = c.exports?.find((x) => x.batch === data.batch);
  if (!batch) throw Error("非本课导出或批次已过期");
  if (
    !Array.isArray(data.fragments) ||
    data.fragments.length !== batch.selection.length ||
    data.fragments.some((f, i) => f?.id !== batch.selection[i])
  )
    throw Error("导出引用清单已变化");
  const live = new Map([...index(c).values()].map((r) => [r.token, r]));
  const seen = new Set();
  if (
    !Array.isArray(data.candidates) ||
    !data.candidates.length ||
    data.candidates.length > 100
  )
    throw Error("请提供 1～100 组候选");
  return data.candidates.flatMap((group) => {
    const name = typeof group?.name === "string" && group.name.trim();
    if (
      !name ||
      name.length > 48 ||
      !Array.isArray(group.refs) ||
      !group.refs.length
    )
      throw Error("请填写候选名称（1～48 字）及引用");
    return group.refs.map((token) => {
      const r = live.get(token);
      if (!r || !batch.selection.includes(token) || seen.has(r.key))
        throw Error("引用重复、未选中、失效或已预留，请重新导出");
      seen.add(r.key);
      return { ...r, name };
    });
  });
}

function assign(c, rows) {
  const changes = rows.filter(
    (r) => r.name !== (labelOf(c, c.pages[r.page]) || ""),
  );
  if (!changes.length) return;
  c.labels ??= {};
  c.labelVersions ??= {};
  c.labelUndo = [
    ...(c.labelUndo || []).slice(-19),
    changes.map((r) => ({
      token: r.token,
      before: labelOf(c, c.pages[r.page]) || "",
      key: r.key,
      after: r.name,
    })),
  ];
  for (const r of changes) {
    c.labels[r.key] = r.name;
    c.labelVersions[r.key] = revision(c.pages[r.page]);
  }
}

export function applyEvidence(c, data) {
  assign(c, previewEvidence(c, data));
}

export function rename(c, id, name) {
  const r = index(c).get(id);
  if (!r || typeof name !== "string" || name.trim().length > 48)
    throw Error("请检查考点名称与来源");
  assign(c, [{ ...r, name: name.trim() }]);
}

export function undoEvidence(c) {
  const last = c.labelUndo?.at(-1);
  if (!last) throw Error("没有可撤销的归类");
  const live = new Map([...index(c).values()].map((r) => [r.key, r]));
  for (const { key, token, before, after } of last) {
    const r = live.get(key);
    if (
      !r ||
      c.labels[key] !== after ||
      hash(c.id, revision(c.pages[r.page]), r.role, before) !== token
    )
      throw Error("来源已变化，不能撤销此次归类");
  }
  for (const r of last) c.labels[r.key] = r.before;
  c.labelUndo.pop();
}
