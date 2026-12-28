import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
fs.mkdirSync("work", { recursive: true });
const cwd = fs.mkdtempSync(path.resolve("work/holdout-"));
fs.mkdirSync(path.join(cwd, "public"));
for (const name of fs.readdirSync("public"))
  fs.copyFileSync("public/" + name, path.join(cwd, "public", name));
const socket = createServer().listen(0, "127.0.0.1");
await once(socket, "listening");
const port = String(socket.address().port),
  base = "http://127.0.0.1:" + port;
await new Promise((resolve) => socket.close(resolve));
let server, browser;
async function start() {
  server = spawn(process.execPath, [path.resolve("src/server.js")], {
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
  });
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
  const context = await browser.newContext();
  const p = await context.newPage();
  p.setDefaultTimeout(5000);
  await p.route("**/*", (r) =>
    r
      .request()
      .url()
      .startsWith(base + "/")
      ? r.continue()
      : r.abort(),
  );
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("dialog", (d) => d.accept());
  const file = (name, text) => ({
    name,
    mimeType: "text/plain",
    buffer: Buffer.from(text),
  });
  const click = (a) => p.locator(`[data-act="${a}"]`).first().click();
  const see = (s) => p.getByText(s, { exact: false }).first().waitFor();
  const stem = "白鹭观测站夜间记录潮汐变化，求振幅偏差。";
  const key = "新潮计偏移参数为零";
  const noLeak = /白鹭观测站|新潮计偏移|无关尾页/;
  await p.goto(base + "/library");
  await p.fill("#course", "观测记录");
  const upload = async (files, count) => {
    await p.setInputFiles("#files", files);
    await p.click("#upload");
    await p
      .locator("#catalog button")
      .nth(count - 1)
      .waitFor();
    await p.waitForFunction(() => document.body.style.cursor === "");
  };
  await upload([file("讲义.txt", "第1章 欧姆定律 U=IR，电流和电阻。")], 1);
  await p.check("#holdBatch");
  await upload([file("期末试卷A.txt", "一、计算题（100分）\n1. " + stem)], 2);
  await upload(
    [
      file("补考试卷B.txt", "2. " + stem + "\n3. 其他问题"),
      file("补考试卷B解答.txt", "1. " + key),
      file("错题摘录.txt", "第1章 解析：" + key + "。\n第2章 无关尾页"),
    ],
    5,
  );
  const id = new URL(p.url()).searchParams.get("id");
  const get = async (path) => (await fetch(base + path)).json();
  const course = (library = false) =>
    get("/api/course?id=" + id + (library ? "&view=library" : ""));
  async function check() {
    const c = await course(),
      library = await course(true);
    assert.doesNotMatch(JSON.stringify([c, library]), noLeak);
    assert.equal(c.files.length, 5);
    assert.equal(c.practiceLab.papers.length, 1);
    assert.equal(c.practiceLab.papers[0].review, false);
    assert.equal(c.files.filter((f) => f.overlap).length, 3);
    const original = (f) =>
      fetch(base + "/api/file?course=" + id + "&id=" + f.id);
    const open = await original(c.files[0]);
    assert(open.ok);
    assert.match(await open.text(), /欧姆定律/);
    for (const f of c.files.filter((f) => f.hold || f.overlap)) {
      const link = "/api/media?course=" + id + "&id=" + f.id;
      const info = await get(link + "&op=details");
      assert.deepEqual(info.results, []);
      assert.doesNotMatch(JSON.stringify(info), noLeak);
      for (const response of [
        await original(f),
        await fetch(base + link + "&op=meta"),
      ]) {
        assert(!response.ok);
        assert.doesNotMatch(await response.text(), noLeak);
      }
    }
  }
  await check();
  await stop();
  await start();
  await p.reload();
  await p.locator("#catalog button").nth(4).waitFor();
  await check();
  await p.click("#home");
  await p.click("#confirm button:not([type=button])");
  await click("lab");
  assert.doesNotMatch(await p.content(), noLeak);
  await p.selectOption("#labPaper", { index: 1 });
  await click("lab:exam");
  await see("白鹭观测站");
  const exam = await course();
  assert.doesNotMatch(JSON.stringify(exam), /新潮计偏移|无关尾页/);
  assert.deepEqual(Object.keys(exam.lab.items[0]).sort(), [
    "fields",
    "manual",
    "prompt",
  ]);
  await p.fill("#ans-0-0", "合成作答");
  await see("服务器已保存草稿");
  await stop();
  await start();
  await p.reload();
  assert.equal(await p.inputValue("#ans-0-0"), "合成作答");
  await click("lab:submit");
  await see("待复核 100");
  assert.deepEqual(errors, []);
  console.log(
    "PASS 5 份合成文件→隔离近似卷、解答和整份转抄件→原件与目录拒读→重启→交卷前无答案和量表→草稿重启→待复核",
  );
} finally {
  await browser?.close();
  await stop();
}
