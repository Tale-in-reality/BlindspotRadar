// Real browser → loopback server → synthetic search and model transport, no credentials.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

function offlineTransport() {
  const first = "运行周期由连续的三个阶段组成，单次完整运行需要30分钟。";
  const second = "设备的完整运行周期耗时为30分钟，由三个连续阶段构成。";
  globalThis.fetch = async (url, options) => {
    const req = JSON.parse(options.body);
    if (url.endsWith("/search")) {
      const texts = [
        first + "本实验要求使用标准设置并记录各段时间。",
        second + "以下是一次典型教学实验的准备流程和观察表。",
      ];
      if (req.query.includes("冲突")) texts[1] = texts[0].replace("30", "25");
      if (req.query.includes("转载")) texts[1] = "转载自：" + texts[0];
      return Response.json({
        results: texts.map((content, i) => ({
          content,
          title: "案例资料",
          rerank_score: 2,
          url: "https://case" + i + ".edu/doc",
        })),
      });
    }
    const data = JSON.parse(req.messages[1].content);
    const result = data.sources
      ? { reviews: data.sources.map((s) => ({ site: s.site, status: "支持" })) }
      : {
          lesson: "一次运行周期需要30分钟。",
          boundary: "仅限标准设置。",
          quote1: first,
          quote2: second,
        };
    return Response.json({
      choices: [{ message: { content: JSON.stringify(result) } }],
      usage: { prompt_tokens: 40, completion_tokens: 30 },
    });
  };
}
fs.mkdirSync("work", { recursive: true });
const cwd = fs.mkdtempSync(path.resolve("work/web-ui-"));
fs.mkdirSync(path.join(cwd, "public"));
for (const name of fs.readdirSync("public"))
  fs.copyFileSync(path.join("public", name), path.join(cwd, "public", name));
fs.writeFileSync(
  path.join(cwd, "offline.mjs"),
  "(" + offlineTransport.toString() + ")()",
);
const socket = createServer().listen(0, "127.0.0.1");
await once(socket, "listening");
const port = String(socket.address().port),
  base = "http://127.0.0.1:" + port;
await new Promise((resolve) => socket.close(resolve));
const server = spawn(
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
let browser;
try {
  await once(server.stdout, "data");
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
    dialogs = [];
  p.on("pageerror", (e) => errors.push(e.message));
  let consent = false;
  p.on("dialog", (d) => {
    dialogs.push(d.message());
    return consent ? d.accept() : d.dismiss();
  });
  const click = (a) =>
    p
      .locator('[data-act="' + a + '"]')
      .first()
      .click();
  await p.goto(base);
  await p.fill("#upload [name=name]", "合成教学演示");
  await p.setInputFiles("#files", {
    name: "第1章.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(
      "第1章 电路原理：欧姆定律 U=IR，根据电阻与端电压求电流。",
    ),
  });
  await p.click("#upload button");
  await p.click("#confirm button:not([type=button])");
  await click("reader");
  await p.waitForSelector("#knowledgeQuery");
  await click("settings");
  await p.selectOption("#provider", "deepseek");
  await p.fill("#secret", "sk-" + "x".repeat(20));
  await click("saveProvider");
  await p.getByText("已应用：", { exact: false }).first().waitFor();
  await p.click("#dismissProvider");
  await p.waitForSelector("[data-act=webTutor]");
  const hits = p.locator("#knowledgeHits");
  await p.fill("#knowledgeQuery", "运行周期");
  const confirmation = p.waitForEvent("dialog");
  await click("webTutor");
  await confirmation;
  await p.waitForSelector("#busy", { state: "hidden" });
  assert.match(dialogs[0], /两次模型/);
  assert.equal(await hits.innerText(), "");
  consent = true;
  await click("webTutor");
  await hits.getByText("同一模型已复查", { exact: false }).waitFor();
  assert.equal(await hits.locator("blockquote").count(), 2);
  await p.setViewportSize({ width: 375, height: 740 });
  for (const [suffix, message] of [
    ["冲突", "冲突风险"],
    ["转载", "含转载标记"],
  ]) {
    await p.fill("#knowledgeQuery", "运行周期" + suffix);
    await click("webTutor");
    await hits.getByText(message, { exact: false }).waitFor();
    assert.equal(await hits.locator("blockquote").count(), 0);
    assert.equal(await hits.locator("a").count(), 2);
  }
  await click("settings");
  await p.getByText("今日 2 次模型", { exact: false }).waitFor();
  assert.match(await p.locator("dialog").innerText(), /3 次搜索/);
  assert.deepEqual(errors, []);
  console.log("PASS 拒绝发送、二次复查、移动端冲突与转载降级、模拟用量");
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    const exited = once(server, "exit");
    server.kill();
    await exited;
  }
}
