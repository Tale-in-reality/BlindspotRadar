// Required edges are stored as target -> prerequisites. Recompute only on in-scope topics.
const builtIn = { ll: "first", first: "firstDefinition", series: "ohm" };
export function linkTopics(topics, overrides = {}) {
  const ids = new Set(topics.map((t) => t.id));
  const byMethod = new Map(
    topics.filter((t) => t.method).map((t) => [t.method, t]),
  );
  for (const t of topics) {
    const recommended = byMethod.get(builtIn[t.method]);
    t.manual = Object.hasOwn(overrides, t.id);
    const wanted = t.manual
      ? overrides[t.id]
      : recommended
        ? [recommended.id]
        : [];
    t.needed = wanted.filter((k) => ids.has(k));
    t.missing = wanted.length !== t.needed.length;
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
    if (t.missing) blocked.add(id);
    const before = [];
    for (const pre of t.needed || []) {
      const base = graph.get(pre);
      if (!base || base.state === "已复测" || base.state === "待复测") continue;
      take(pre, path);
      if (blocked.has(pre)) blocked.add(id);
      if (actionable.has(pre)) before.push(pre);
    }
    if (item) ordered.push({ ...item, before, blocked: blocked.has(id) });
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
