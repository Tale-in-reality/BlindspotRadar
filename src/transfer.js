import { syllabus } from "./reader.js";
import { isolation } from "./papers.js";
import { ask } from "./model.js";

// Keep course identity in the indices. A common solving operation never
// implies that the two courses share a solution, a score or a prerequisite.
export function transferInputs(a, b) {
  if (!b || a.lab || b.lab || a.id === b.id) throw Error("请选择另一门课");
  const blocked = [isolation(a.files), isolation(b.files)];
  const sides = [a, b].map((c) => {
    if (!c.groups.length || c.lessons[c.active]?.stage === "practice")
      throw Error("请先确认两门课范围并结束练习");
    const sy = syllabus(c, (x) => blocked.some((test) => test(x)));
    const groups = sy.clusters
      .slice(0, 20)
      .map((g) => ({
        title: g.name.slice(0, 42),
        example: c.pages[g.ids[0]].text.slice(0, 72),
        page: g.ids[0],
      }));
    if (!groups.length) throw Error("两门课均需至少一组已确认的题型线索");
    return groups;
  });
  return { sides, blocked };
}
// Require an operation evident on both sides; generic "analyse" or "simplify"
// is not a transferable method. Domain terms alone are insufficient.
const actions = [
  /构造|建立|画出|绘制|设计|编制|填写|填表/,
  /求解|求出|计算|算出|求值|估算|求.*率/,
  /比较|区别|对比|异同|区分/,
  /判断|判定|是否|验证|证明/,
  /消除|提取|改写|化简/,
  /排序|排队|先来先服务|调度/,
  /遍历|搜索|查找/,
  /解释|说明|简述|描述/,
];
export function supportedPair(quotes, skill, shared) {
  if (shared.trim().length < 4 || skill.trim().length < 3) return false;
  return actions.some(
    (re) => quotes.every((s) => re.test(s)) && re.test(skill + shared),
  );
}
export async function transfer(a, b) {
  const { sides, blocked } = transferInputs(a, b);
  const integer = { type: "integer" },
    string = { type: "string" };
  const properties = {
    left: integer,
    right: integer,
    leftQuote: string,
    rightQuote: string,
    skill: string,
    shared: string,
    difference: string,
  };
  const schema = {
    type: "object",
    properties: {
      pairs: {
        type: "array",
        maxItems: 5,
        items: {
          type: "object",
          properties,
          required: Object.keys(properties),
          additionalProperties: false,
        },
      },
    },
    required: ["pairs"],
    additionalProperties: false,
  };
  const body = sides.map((list) =>
    list.map(({ title, example }, id) => ({ id, title, example })),
  );
  const result = await ask(
    "对比两门课程的题型候选清单，按解题操作的语义聚类，不按相同词或题号。只给确实能迁移的方法，最多5对。left、right 分别是第一、二门课中的原始 id（从0起）。leftQuote、rightQuote 分别逐字复制两道例题中 3 至 30 字连续的任务要求作证据，不能复制标题冒充。skill 为具体共同操作，shared 给出可执行的共同步骤，不能只有题型名称，difference 明确不可照搬的条件，无法区分就写需核对哪些输入；禁止复读任务名称。不要解题或给答案。无共同方法就给空数组。每项文字不超过70字。",
    JSON.stringify(body),
    schema,
    1450,
  );
  if (!Array.isArray(result?.pairs)) throw Error("模型未返回分组");
  const pairs = [],
    seen = new Set();
  for (const row of result.pairs.slice(0, 5)) {
    if (!row) continue;
    const { left, right, skill, shared, difference } = row;
    const indices = [left, right];
    if (
      indices.some((n, i) => !Number.isInteger(n) || !sides[i][n]) ||
      [skill, shared, difference].some(
        (s) => typeof s !== "string" || !s.trim() || s.length > 180,
      ) ||
      seen.has(left + ":" + right)
    )
      continue;
    const quotes = [row.leftQuote, row.rightQuote];
    if (
      quotes.some(
        (q, i) =>
          typeof q !== "string" ||
          q.trim().length < 3 ||
          q.length > 72 ||
          !sides[i][indices[i]].example.includes(q),
      )
    )
      continue;
    if (!supportedPair(quotes, skill, shared)) continue;
    const operations = indices.map((n, i) => sides[i][n].title);
    if (
      operations.some((x) => x.includes("条件判定")) &&
      operations.some((x) => x.includes("预测分析表"))
    )
      continue;
    const tip = operations.every((x) => x === "消除左递归")
      ? "先区分直接与间接递归，消除左递归不等于提取左公共因子。"
      : operations.every((x) => x === "LL(1) 预测分析表")
        ? "先按各自文法计算 SELECT 集，再按终结符填表，不可复用另一文法的表项。"
        : difference;
    const pair = {
      skill,
      shared,
      difference: tip,
      refs: indices.map((n, i) => ({
        quote: quotes[i],
        name: sides[i][n].title,
        page: sides[i][n].page,
      })),
    };
    if (blocked.some((test) => test(JSON.stringify(pair)))) continue;
    pairs.push(pair);
    seen.add(left + ":" + right);
  }
  return { pairs, counts: sides.map((s) => s.length) };
}
