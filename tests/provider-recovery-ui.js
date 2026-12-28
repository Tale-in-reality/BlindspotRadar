// Simulated provider transport; use a real local server, SQLite and browser.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

function transport() {
  globalThis.fetch = async (url, options) => {
    const req = JSON.parse(options.body);
    const cloud = url === "https://api.deepseek.com/chat/completions";
    if (
      !cloud &&
      (url !== "http://127.0.0.1:11485/api/chat" ||
        options.headers.Authorization)
    )
      throw Error("Unexpected transport");
    const content = req.messages[1].content;
    const first = content.startsWith("第1章");
    const lesson = req.messages[0].content.includes("串成连贯速成教材");
    const kind = lesson ? "lesson" : first ? "first" : "next";
    fs.appendFileSync(
      "calls.log",
      (cloud ? "cloud" : "local") + " " + kind + "\n",
    );
    if (cloud && !first) return new Response("", { status: 429 });
    const result = lesson
      ? Object.fromEntries(
          ["goal", "basics", "steps", "example", "pitfall", "recall"].map(
            (k) => [k, "按条件核对运行阶段"],
          ),
        )
      : { summary: "观察运行阶段的持续时间", quote: content.slice(0, 12) };
    const message = { content: JSON.stringify(result) };
    return Response.json(
      cloud
        ? {
            choices: [{ message }],
            usage: { prompt_tokens: 20, completion_tokens: 10 },
          }
        : { message },
    );
  };
}
fs.mkdirSync("work", { recursive: true });
const cwd = fs.mkdtempSync(path.resolve("work/provider-ui-"));
fs.mkdirSync(path.join(cwd, "public"));
for (const name of fs.readdirSync("public"))
  fs.copyFileSync(path.join("public", name), path.join(cwd, "public", name));
fs.writeFileSync(
  path.join(cwd, "offline.mjs"),
  'import fs from "node:fs";(' + transport.toString() + ")()",
);
const socket = createServer().listen(0, "127.0.0.1");
await once(socket, "listening");
const port = String(socket.address().port),
  base = "http://127.0.0.1:" + port;
await new Promise((resolve) => socket.close(resolve));
const requests = () =>
  fs.readFileSync(path.join(cwd, "calls.log"), "utf8").trim().split("\n");
let server, browser;
async function start() {
  server = spawn(
    process.execPath,
    ["--import", "./offline.mjs", path.resolve("src/server.js")],
    {
      cwd,
      windowsHide: true,
      env: {
        SystemRoot: process.env.SystemRoot,
        PATH: process.env.PATH,
        PORT: port,
        STUDY_TEST: "1",
        STUDY_DATA: cwd,
      },
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
  await once(server.stdout, "data");
}
async function stop() {
  if (server?.exitCode === null) {
    const done = once(server, "exit");
    server.kill();
    await done;
  }
}
try {
  await start();
  browser = await chromium.launch({ channel: "msedge" });
  const p = await browser.newPage();
  p.setDefaultTimeout(7000);
  await p.route("**/*", (r) =>
    r
      .request()
      .url()
      .startsWith(base + "/")
      ? r.continue()
      : r.abort(),
  );
  const errors = [],
    prompts = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("dialog", (d) => {
    prompts.push(d.message());
    return d.accept();
  });
  const click = (a) =>
    p
      .locator('[data-act="' + a + '"]')
      .first()
      .click();
  const see = (s) => p.getByText(s, { exact: false }).first().waitFor();
  async function settings(provider) {
    await click("settings");
    await p.selectOption("#provider", provider);
    if (provider === "deepseek")
      await p.fill("#secret", "sk-" + "x".repeat(20));
    else {
      await p.selectOption("#localPort", "11485");
      await p.fill("#localName", "demo");
    }
    await click("saveProvider");
    await see("已应用：");
    await p.click("#dismissProvider");
    await p.waitForSelector("[data-act=deepBook]");
  }
  await p.goto(base);
  await p.fill("#upload [name=name]", "分块中断演练");
  await p.setInputFiles("#files", {
    name: "第1章 运行实验.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(
      "第1章 运行实验。" +
        "每个阶段的持续时间由仪器独立测量，实验条件保持不变。".repeat(112),
    ),
  });
  await p.click("#upload button");
  await p.click("#confirm button:not([type=button])");
  await click("reader");
  await see("全文精读进度");
  await settings("deepseek");
  await click("deepBook");
  await p.waitForSelector("#notice:visible");
  assert.match(await p.locator("#notice").innerText(), /429.*限流/);
  await see("已存分块 1");
  assert.deepEqual(requests(), ["cloud first", "cloud next"]);
  await stop();
  await start();
  await p.reload();
  await see("已存分块 1");
  assert.equal(await p.locator("[data-act=deepBook]").count(), 0);
  await settings("ollama");
  await click("deepBook");
  await see("全文精读进度：1/1");
  assert.match(prompts[0], /将分 3 次/);
  assert.match(prompts[1], /将分 2 次/);
  await stop();
  await start();
  await p.reload();
  await see("全文精读进度：1/1");
  await see("按条件核对运行阶段");
  assert.deepEqual(requests(), [
    "cloud first",
    "cloud next",
    "local next",
    "local lesson",
  ]);
  const usage = Object.values(
    JSON.parse(fs.readFileSync(path.join(cwd, "meter.local"), "utf8")),
  )[0];
  assert.equal(usage.calls, 1);
  assert.equal(usage.reserved, 0);
  assert.deepEqual(errors, []);
  console.log(
    "PASS 2 块 + 1 整合：模拟云端第二块限流 → 重启只剩 2 次 → 切换本机续写 → 重启精读恢复；未重复首块、未隐式外发",
  );
} finally {
  await browser?.close();
  await stop();
}
