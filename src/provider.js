import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { startMeter, reserve, usage } from "./meter.js";
const base = "https://api.deepseek.com";
let choice = { provider: "environment" },
  location,
  session = "",
  fileKey = "",
  epoch = randomUUID();
export function initProvider(dir, keyFile = "deepseekapi.txt") {
  startMeter(dir);
  location = join(dir, "provider.local");
  fileKey = existsSync(keyFile) ? readFileSync(keyFile, "utf8").trim() : "";
  session = "";
  epoch = randomUUID();
  choice = existsSync(location)
    ? validate(JSON.parse(readFileSync(location, "utf8")))
    : { provider: "environment" };
}
function validate({ provider, model, port, cap = 3, auto = false }) {
  if (provider === "environment" || provider === "off") return { provider };
  if (
    provider === "deepseek" &&
    ["deepseek-flash", "deepseek-v4-pro"].includes(model)
  ) {
    if (!Number.isFinite(cap) || cap < 0 || cap > 1000)
      throw Error("每日预算范围 0–1000 元");
    return { provider, model, cap, auto: auto === true };
  }
  if (
    provider === "ollama" &&
    [11434, 11485].includes(port) &&
    typeof model === "string" &&
    /^[\w./:-]{1,100}$/.test(model)
  )
    return { provider, model, port };
  throw Error("请检查服务、端口和模型名");
}
const token = () => session || process.env.DEEPSEEK_API_KEY || fileKey;
export function connection() {
  const { provider, model, port } = choice;
  if (provider === "deepseek")
    return {
      url: base + "/chat/completions",
      model,
      key: token(),
      cloud: true,
      cap: choice.cap,
      auto: choice.auto,
    };
  if (provider === "ollama")
    return { url: "http://127.0.0.1:" + port + "/api/chat", model };
  if (provider === "off") return {};
  return {
    url: process.env.AI_ENDPOINT,
    model: process.env.AI_MODEL,
    key: process.env.AI_KEY,
  };
}
export function providerStatus() {
  const { url, model, cloud, key } = connection();
  return {
    ...choice,
    model: choice.model || model,
    epoch,
    usage: usage(),
    hasKey: !!token(),
    ready: !!(url && model && (!cloud || key)),
    native:
      url?.endsWith("/api/chat") &&
      /^http:\/\/(?:127\.0\.0\.1|localhost)[:/]/.test(url),
  };
}
export function configure(body) {
  const selected = validate(body);
  let next = body.forget ? "" : session;
  if (body.key) {
    if (
      selected.provider !== "deepseek" ||
      typeof body.key !== "string" ||
      !/^sk-[a-zA-Z0-9_-]{12,200}$/.test(body.key)
    )
      throw Error("DeepSeek 密钥格式不正确");
    next = body.key;
  }
  if (
    selected.provider === "deepseek" &&
    !(next || process.env.DEEPSEEK_API_KEY || fileKey)
  )
    throw Error("请填写 DeepSeek 密钥");
  writeFileSync(location + ".tmp", JSON.stringify(selected), { mode: 0o600 });
  renameSync(location + ".tmp", location);
  choice = selected;
  session = next;
  epoch = randomUUID();
  return providerStatus();
}
export async function searchWeb(query, detailed = false) {
  if (choice.provider !== "deepseek" || !token())
    throw Error("请先配置并选择 DeepSeek");
  if (typeof query !== "string" || !query.trim() || query.length > 160)
    throw Error("请输入 1–160 字的公开知识点");
  const settle = reserve("search", {}, choice.cap);
  const r = await fetch(base + "/v1/tools/search", {
    method: "POST",
    redirect: "error",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token(),
    },
    signal: AbortSignal.timeout(30000),
    body: JSON.stringify({
      type: "text",
      query: query.trim(),
      ...(detailed ? { need_content: true } : {}),
    }),
  });
  settle(null, !r.ok);
  if (!r.ok) throw Error("联网搜索失败：" + r.status);
  let data;
  try {
    data = await r.json();
  } catch {
    throw Error("搜索响应无效");
  }
  if (!Array.isArray(data.results)) throw Error("搜索响应缺少结果");
  return data.results
    .filter(
      (x) =>
        x &&
        typeof x.title === "string" &&
        typeof x.url === "string" &&
        /^https?:\/\//i.test(x.url) &&
        URL.canParse(x.url) &&
        !new URL(x.url).username &&
        !new URL(x.url).password,
    )
    .slice(0, detailed ? 10 : 5)
    .map((x) => ({
      ...(detailed
        ? {
            date: x.date,
            authority: x.authority,
            score: x.rerank_score,
            content: String(x.content || "").slice(0, 20000),
          }
        : {}),
      title: x.title.slice(0, 150),
      url: x.url,
      summary: String(x.summary || x.snippet || "").slice(0, 250),
    }));
}
