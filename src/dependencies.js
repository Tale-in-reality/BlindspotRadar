// Required edges are stored as target -> prerequisites. Recompute only on in-scope topics.
import { methods } from "./methods.js";
const builtIn = {
  ll: "first",
  first: "firstDefinition",
  series: "ohm",
  cacheTime: "cacheHit",
  cache: "cacheMapping",
};
const refresh = {
  first:
    "FIRST 取候选串可能的首终结符。若前一符号可空，继续看下一符号。把后缀的 FIRST（除 ε）放入前一非终结符的 FOLLOW。后缀可空时还要并入左部的 FOLLOW。填表时，候选式可空才补左部 FOLLOW 对应列。",
  firstDefinition: methods.firstDefinition[3],
  ohm: methods.ohm[3],
  cacheHit: methods.cacheHit[3],
  cacheMapping: methods.cacheMapping[3],
};
export const bridgeMethods = new Set(Object.values(builtIn));
const canSkip = (t) => t.state === "待复测" || t.state === "已复测";

export function linkTopics(topics, overrides = {}, excluded = new Map()) {
  const ids = new Set(topics.map((t) => t.id));
  const byMethod = new Map(
    topics.filter((t) => t.method).map((t) => [t.method, t]),
  );
  for (const t of topics) {
    const method = builtIn[t.method];
    const recommended = byMethod.get(method);
    t.manual = Object.hasOwn(overrides, t.id);
    const wanted = t.manual
      ? overrides[t.id]
      : recommended
        ? [recommended.id]
        : [];
    t.needed = wanted.filter((k) => ids.has(k));
    t.missing = wanted.length !== t.needed.length;
    delete t.bridge;
    delete t.blockReason;
    if (t.manual || recommended || !method) continue;
    // The shorter methods already teach their prerequisite rule inline.
    // LL(1) needs separate set computation material.
    const page = excluded.get(method);
    if (page !== undefined) {
      t.bridge = {
        page,
        method,
        minutes: 5,
        text: "仅为理解，不计考点。" + refresh[method],
      };
      continue;
    }
    if (t.method === "ll") {
      t.missing = true;
      t.blockReason =
        "缺少 FIRST / FOLLOW 集计算资料，请补充或校对相关页，再确认范围";
    }
  }
  return topics;
}
export function orderTopics(topics, sorted) {
  const graph = new Map(topics.map((t) => [t.id, t]));
  const visited = new Set(),
    visiting = new Set(),
    ordered = [],
    blocked = new Set();
  const actionable = new Map(sorted.map((u) => [u.topic, u]));
  function take(id, path) {
    if (visited.has(id)) return;
    if (visiting.has(id)) {
      for (const k of path.slice(path.indexOf(id))) blocked.add(k);
      return;
    }
    const t = graph.get(id);
    if (!t) return;
    visiting.add(id);
    path.push(id);
    const item = actionable.get(id);
    if (t.missing && t.state !== "已复测") blocked.add(id);
    const before = [];
    for (const pre of t.needed || []) {
      const base = graph.get(pre);
      if (!base) {
        blocked.add(id);
        continue;
      }
      if (canSkip(base)) continue;
      take(pre, path);
      if (blocked.has(pre)) blocked.add(id);
      if (actionable.has(pre)) before.push(pre);
    }
    if (item) {
      const skipped = (t.needed || [])
        .map((k) => graph.get(k))
        .filter((x) => x && canSkip(x))
        .map((x) => x.id);
      ordered.push({ ...item, before, skipped, blocked: blocked.has(id) });
    }
    path.pop();
    visiting.delete(id);
    visited.add(id);
  }
  for (const u of sorted) take(u.topic, []);
  return ordered;
}
export function updateLinks(c, topics, id, required) {
  const byId = new Map(topics.map((t) => [t.id, t]));
  if (
    !byId.has(id) ||
    !Array.isArray(required) ||
    required.length > 20 ||
    required.some((k) => !byId.has(k))
  )
    throw Error("请填入当前范围内的有效考点编号");
  if (required.includes(id)) throw Error("考点不能依赖自己");
  const path = [id],
    done = new Set();
  function visit(node) {
    if (path.includes(node))
      throw Error(
        "前置关系形成循环：" +
          [...path, node].map((k) => byId.get(k).name).join(" → "),
      );
    if (done.has(node)) return;
    path.push(node);
    for (const k of byId.get(node).needed) visit(k);
    path.pop();
    done.add(node);
  }
  for (const k of required) visit(k);
  c.dependencies ??= {};
  c.dependencies[id] = [...new Set(required)];
}
