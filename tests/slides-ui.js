import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "node:net";
fs.mkdirSync("work", { recursive: true });
const dir = fs.mkdtempSync("work/phase2-");
const socket = createServer().listen(0, "127.0.0.1");
await once(socket, "listening");
const port = socket.address().port,
  base = "http://127.0.0.1:" + port;
await new Promise((done) => socket.close(done));
let server, browser;
async function start() {
  server = spawn(process.execPath, ["src/server.js"], {
    windowsHide: true,
    env: {
      ...process.env,
      PORT: String(port),
      STUDY_DATA: dir,
      AI_ENDPOINT: "",
      AI_MODEL: "",
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  await once(server.stdout, "data");
}
async function stop() {
  if (server && server.exitCode === null) {
    const end = once(server, "exit");
    server.kill();
    await end;
  }
}
import { numberedSlides } from "./slide-sample.js";
try {
  await start();
  browser = await chromium.launch({ channel: "msedge" });
  const p = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  p.setDefaultTimeout(18000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("dialog", async (d) => {
    if (d.type() === "confirm") await d.accept();
    else {
      errors.push(d.message());
      await d.dismiss();
    }
  });
  const idle = () => p.waitForFunction(() => document.body.style.cursor === "");
  await p.goto(base + "/library");
  await p.fill("#course", "课堂讲义拆页测试");
  const shots = ["图2.png", "图1.png"].map((name) => ({
    name,
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      "base64",
    ),
  }));
  await p.setInputFiles("#files", shots);
  await p
    .locator("#imageQueue button")
    .filter({ hasText: "前移" })
    .last()
    .click();
  assert.match(await p.locator("#imageQueue b").first().textContent(), /图1/);
  for (const _ of shots)
    await p
      .locator("#imageQueue button")
      .filter({ hasText: "移除" })
      .first()
      .click();
  assert(await p.locator("#imageQueue").isHidden());
  const buffer = await numberedSlides();
  await p.setInputFiles("#files", {
    name: "打印课件.pdf",
    mimeType: "application/pdf",
    buffer,
  });
  await p.click("#upload");
  await p.waitForSelector("#catalog button");
  await idle();
  await p.click("#catalog button");
  await p.click("#slideTools summary");
  await p.click("#previewSplit");
  await p.waitForSelector("#saveSplit");
  await idle();
  assert.equal(await p.locator("#thumbGrid input:checked").count(), 7);
  await p.check('#thumbGrid input[value="2-4"]');
  assert.equal(await p.locator("#thumbGrid input:checked").count(), 8);
  await p.selectOption("#slideOrder", "column");
  assert(await p.locator("#saveSplit").isHidden());
  await p.click("#previewSplit");
  await p.waitForSelector("#saveSplit");
  await idle();
  await p.locator("#slideTools").screenshot({ path: "work/study-slides.png" });
  const baseUrl = p.url();
  const id = new URL(baseUrl).searchParams.get("id");
  const read = async () =>
    await (await fetch(base + "/api/course?id=" + id)).json();
  const old = await read();
  const fileId = old.files[0].id;
  await p.click("#saveSplit");
  await p.waitForSelector("#undoSplit");
  await idle();
  assert.equal(await p.locator("#page option").count(), 7);
  const stale = await fetch(base + "/api/action", {
    method: "POST",
    body: JSON.stringify({
      course: id,
      version: old.version,
      action: "manage",
      op: "unsplit",
      file: fileId,
    }),
  });
  assert.equal(stale.status, 400);
  await stop();
  await start();
  await p.goto(baseUrl + "&file=" + fileId + "&part=5");
  await p.waitForSelector("#undoSplit");
  await idle();
  assert.equal(await p.inputValue("#text"), "Lesson 7");
  assert.equal(await p.inputValue("#physical"), "2");
  assert.match(await p.innerText("#render"), /第 3 格/);
  await p.click("#render");
  await idle();
  assert.deepEqual(errors, []);
  assert.match((await p.getAttribute("#clip", "src")) || "", /^data:image/);
  await p.click("#card");
  await p.waitForSelector("#clips article");
  await idle();
  await p.click("#hold");
  await p.waitForSelector("#content", { state: "detached" });
  await idle();
  const info = await read();
  assert.doesNotMatch(JSON.stringify(info), /Lesson [1-7]|originalResults/);
  const details = await (
    await fetch(
      base + "/api/media?course=" + id + "&id=" + fileId + "&op=details",
    )
  ).json();
  assert.doesNotMatch(JSON.stringify(details), /Lesson [1-7]|originalResults/);
  await p.click("#hold");
  await p.waitForSelector("#undoSplit");
  await idle();
  await p.click("#undoSplit");
  await p.waitForSelector("#slideTools summary");
  await idle();
  assert.equal(await p.locator("#page option").count(), 2);
  assert.equal(await p.locator("#clips article").count(), 1);
  assert.deepEqual(
    Buffer.from(
      await (
        await fetch(base + "/api/file?course=" + id + "&id=" + fileId)
      ).arrayBuffer(),
    ),
    buffer,
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS 双页拆分预览、手动保留空格、列序、版本冲突、重启、原页定位、隔离、撤销保留卡片和原件",
  );
} finally {
  await browser?.close();
  await stop();
}
