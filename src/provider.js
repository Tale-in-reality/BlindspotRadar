import { checkOutbound } from "./study-privacy.js";
import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { randomUUID, createHash } from "node:crypto";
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
// Share only identical in-flight requests under the same configuration.
// A missing response is not evidence that a paid request never reached the server.
const pending = new Map();
export async function providerJSON(url, key, body, meter) {
  const generation = epoch;
  const raw = JSON.stringify(body);
  const id = createHash("sha256")
    .update(JSON.stringify([generation, url, key]))
    .update(raw)
    .digest("hex");
  const previous = pending.get(id);
  if (previous) return previous;
  const request = send(url, key, body, raw, meter, generation);
  pending.set(id, request);
  try {
    return await request;
  } finally {
    pending.delete(id);
  }
}

async function send(url, key, body, raw, meter, generation) {
  const web = meter?.model === "search";
  const service = web
    ? "联网搜索"
    : /^http:\/\/(?:127\.0\.0\.1|localhost)[:/]/.test(url)
      ? "本机模型"
      : "模型";
  const settle = meter ? reserve(meter.model, body, meter.cap) : null;
  const uncertain = meter
    ? "，计费未确认，今日预留已保留，请先核对用量"
    : "，请检查服务后重试";
  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
        ...(key ? { Authorization: "Bearer " + key } : {}),
      },
      signal: AbortSignal.timeout(web ? 30000 : 240000),
      body: raw,
    });
  } catch (error) {
    if (
      [
        "ECONNREFUSED",
        "ENOTFOUND",
        "EAI_AGAIN",
        "ENETUNREACH",
        "UND_ERR_CONNECT_TIMEOUT",
      ].includes(error?.cause?.code)
    ) {
      settle?.(null, true);
      throw Error(service + "连接失败，请检查网络或服务是否启动后重试。");
    }
    throw Error(
      service +
        (error?.name === "TimeoutError" ? "请求超时" : "连接中断") +
        uncertain +
        "。未自动重发。",
    );
  }
  if (!response.ok) {
    const status = response.status;
    if (status >= 400 && status < 500 && status !== 408) {
      settle?.(null, true);
      const message = {
        429: "限流，已保存的进度不受影响，请稍后重试或切换本地。",
        402: "余额不足，请核对账户或切换本地。",
        401: "身份验证失败，请在设置中检查密钥。",
        403: "访问被拒绝，请核对密钥和服务权限。",
      }[status];
      throw Error(
        service + " " + status + "：" + (message || "请求被拒，请检查设置。"),
      );
    }
    throw Error(service + "返回 " + status + uncertain + "。未自动重发。");
  }
  let data;
  try {
    data = await response.json();
  } catch (error) {
    if (error instanceof SyntaxError) {
      settle?.();
      throw Error(service + "响应无效，未采用结果。");
    }
    throw Error(service + "响应中断" + uncertain + "。未自动重发。");
  }
  settle?.(data?.usage);
  if (generation !== epoch)
    throw Error("模型已切换，旧响应未采用，请刷新后继续。");
  if (!data || typeof data !== "object")
    throw Error(service + "响应无效，未采用结果。");
  return data;
}

export async function searchWeb(query, detailed = false) {
  if (choice.provider !== "deepseek" || !token())
    throw Error("请先配置并选择 DeepSeek");
  if (typeof query !== "string" || !query.trim() || query.length > 160)
    throw Error("请输入 1–160 字的公开知识点");
  checkOutbound(query);
  const data = await providerJSON(
    base + "/v1/tools/search",
    token(),
    {
      type: "text",
      query: query.trim(),
      ...(detailed ? { need_content: true } : {}),
    },
    { model: "search", cap: choice.cap },
  );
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
