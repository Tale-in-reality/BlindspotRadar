// Closed schemas: no free text, filenames, wall-clock timestamps or raw product records.
export const flag = v => typeof v === "boolean";
export const seconds = v => Number.isSafeInteger(v) && v >= 0 && v <= 366 * 86400;
export const points = v => Number.isFinite(v) && v >= 0 && v <= 100000;
export const code = prefix => v => typeof v === "string" && new RegExp(`^${prefix}[0-9]{3,6}$`).test(v);
export const choice = (...values) => v => values.includes(v);
export const source = choice("field", "synthetic");

export class RecordError extends Error {}
export function requireRecord(ok, message) {
  if (!ok) throw new RecordError(message);
}

// null means unknown, not false, zero, or an observed empty list.
export function check(schema, value, path = "record") {
  if (value == null) return;
  if (typeof schema === "function") {
    requireRecord(schema(value), `${path}：类型或取值不符`);
  } else if (Array.isArray(schema)) {
    requireRecord(Array.isArray(value), `${path}：需要数组`);
    value.forEach((v, i) => {
      requireRecord(v != null, `${path}[${i}]：不能是空项`);
      check(schema[0], v, `${path}[${i}]`);
    });
  } else {
    requireRecord(typeof value === "object" && !Array.isArray(value) &&
      Object.keys(value).every(k => Object.hasOwn(schema, k)), `${path}：需要对象且禁止额外字段`);
    for (const [key, type] of Object.entries(schema)) check(type, value[key], `${path}.${key}`);
  }
}

export function blank(schema) {
  if (typeof schema === "function" || Array.isArray(schema)) return null;
  return Object.fromEntries(Object.entries(schema).map(([k, type]) => [k, blank(type)]));
}

export function index(rows, planned) {
  const map = new Map();
  for (const row of rows ?? []) {
    requireRecord(row.id && !map.has(row.id), "编号缺失或重复");
    requireRecord(!planned || planned.has(row.id), "存在计划外编号");
    map.set(row.id, row);
  }
  return map;
}

export function ratio(numerator, denominator) {
  return { numerator, denominator, rate: denominator ? numerator / denominator : null };
}

export const unknown = "未验";
export const failed = "未达标";
export const met = "样本达标";
export function status(eligible, checks) {
  if (!eligible || !checks.length || checks.some(x => x == null)) return unknown;
  return checks.every(x => x === true) ? met : failed;
}
