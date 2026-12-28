// Exercises the reader with a loopback-only model and a fresh course.
import { chromium } from "playwright-core";
import { once } from "node:events";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";
const listen = async (server) => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
};
let calls = 0,
  app,
  browser;
const model = createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const prompt = JSON.parse(Buffer.concat(chunks)).messages[1].content;
  if (++calls === 2) {
    res.writeHead(429);
    return res.end();
  }
  const data = prompt.startsWith("{")
    ? Object.fromEntries(
        ["goal", "basics", "steps", "example", "pitfall", "recall"].map(
          (key) => [key, "模拟示例"],
        ),
      )
    : { summary: "概括", quote: prompt.slice(-22) };
  res.end(
    JSON.stringify({
      choices: [{ message: { content: JSON.stringify(data) } }],
    }),
  );
});
try {
  const ai = await listen(model),
    probe = createServer(),
    port = await listen(probe);
  await new Promise((done) => probe.close(done));
  const base = "http://127.0.0.1:" + port;
  app = spawn(process.execPath, ["src/server.js"], {
    windowsHide: true,
    stdio: ["ignore", "pipe", "inherit"],
    env: {
      ...process.env,
      STUDY_DATA: mkdtempSync("work/reader-"),
      PORT: String(port),
      AI_ENDPOINT: "http://127.0.0.1:" + ai + "/model",
      AI_MODEL: "demo",
      AI_KEY: "",
      DEEPSEEK_API_KEY: "",
    },
  });
  await once(app.stdout, "data");
  const form = new FormData();
  form.set("name", "课程检索");
  form.set(
    "files",
    new Blob([
      "第1章 采样理论。" +
        "复习重点是采样间隔和测量单位。".repeat(200) +
        "核对末段观测值。",
    ]),
    "教材.txt",
  );
  const c = await (
    await fetch(base + "/api/upload", { method: "POST", body: form })
  ).json();
  const confirm = await fetch(base + "/api/action", {
    method: "POST",
    body: JSON.stringify({
      course: c.id,
      version: c.version,
      action: "confirm",
      ids: c.pages.map((p) => p.id),
    }),
  });
  assert.ok(confirm.ok);
  browser = await chromium.launch({ channel: "msedge" });
  const p = await browser.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("dialog", (d) => d.accept());
  p.setDefaultTimeout(10000);
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await p.goto(base);
  await click("整章复习");
  await p.fill("#knowledgeQuery", "采样间隔");
  await click("查本课资料");
  await p
    .locator("#knowledgeHits")
    .getByText(/原词命中/)
    .first()
    .waitFor();
  await click("分块精读全课");
  await p.locator("#notice").filter({ hasText: "限流" }).waitFor();
  await p.reload();
  await click("整章复习");
  await p.getByText(/已存分块 1/).waitFor();
  await click("分块精读全课");
  await p.getByText(/全文精读进度：1\/1/).waitFor();
  await p.locator("summary").filter({ hasText: "核对精读引文" }).click();
  const quote = p
    .locator("blockquote")
    .filter({ hasText: "核对末段观测值" })
    .last();
  await quote.locator("summary").click();
  await quote.locator("pre").waitFor();
  const [dl] = await Promise.all([
    p.waitForEvent("download"),
    click("导出全课 Markdown"),
  ]);
  assert.match(
    readFileSync(await dl.path(), "utf8"),
    /第 2 块引文.*核对末段观测值/,
  );
  const same = new FormData();
  same.set("name", "重复引文");
  for (const title of ["甲", "乙"])
    same.append(
      "files",
      new Blob(["第1章 资料" + title + "。定时采样需要确认采样时钟和精度。"]),
      title + "课件.txt",
    );
  const two = await (
    await fetch(base + "/api/upload", { method: "POST", body: same })
  ).json();
  const saved = await fetch(base + "/api/action", {
    method: "POST",
    body: JSON.stringify({
      course: two.id,
      version: two.version,
      action: "confirm",
      ids: two.pages.map((p) => p.id),
    }),
  });
  assert(saved.ok);
  await p.goto(base + "/?id=" + two.id);
  await click("整章复习");
  await p.fill("#knowledgeQuery", "定时采样");
  await click("查本课资料");
  const links = p.locator(".also-quoted");
  await links.locator(":scope > summary").click();
  await links.locator("summary[data-source]").click();
  assert.match(await links.locator("pre").textContent(), /采样时钟和精度/);
  assert.equal(calls, 4);
  assert.deepEqual(errors, []);
  console.log("PASS 本课查词、429 后刷新、分块恢复、回看原文和 Markdown 引文");
} finally {
  await browser?.close();
  if (app?.exitCode === null) app.kill();
  model.closeAllConnections();
  model.close();
}
