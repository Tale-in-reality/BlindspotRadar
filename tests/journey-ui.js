import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
fs.mkdirSync("work", { recursive: true });
const cwd = fs.mkdtempSync(path.resolve("work/journey-"));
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
  const touch = process.argv.includes("--touch");
  const context = await browser.newContext({ hasTouch: touch, isMobile: touch });
  const p = await context.newPage();
  p.setDefaultTimeout(15000);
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
  const click = (a) => {
    const button = p.locator(`[data-act="${a}"]`).first();
    return touch ? button.tap() : button.click();
  };
  const see = (s) => p.getByText(s, { exact: false }).first().waitFor();
  await p.goto(base);
  await p.waitForSelector("#upload");

  const widths = async (step) => {
    for (const width of [320, 390, 1280]) {
      await p.setViewportSize({ width, height: 844 });
      assert.equal(
        await p.evaluate(() => document.documentElement.scrollWidth),
        width,
        step + " " + width,
      );
      if (await p.locator("#nav nav").count())
        assert.equal(
          await p
            .locator("#nav nav button")
            .evaluateAll((bs) => new Set(bs.map((b) => b.offsetTop)).size),
          1,
          "同排导航 " + width,
        );
      if (process.env.JOURNEY_SHOTS && width !== 320)
        await p.screenshot({ path: cwd + "/" + step + width + ".png" });
    }
  };
  await widths("home");
  const soon = new Date(Date.now() + 90 * 60000);
  soon.setMinutes(soon.getMinutes() - soon.getTimezoneOffset());
  await p.fill("#upload [name=deadline]", soon.toISOString().slice(0, 16));
  assert.equal(await p.inputValue("#upload [name=from]"), "00:00");
  assert.match(await p.innerText(".time-preview"), /从现在排到考试前/);
  await p.setInputFiles("#files", [
    file(
      "第1章 地址.txt",
      "第1章 Cache 直接映射。重点：主存地址由标记、行索引、块内偏移组成。",
    ),
    file(
      "第2章 基础.txt",
      "第2章 数据表示\n二进制使用零和一表示数字。每增加一个二进制位，可区分的状态数就翻倍。按字节编址时，每个字节都需要一个独立的地址。",
    ),
  ]);
  const date = new Date(Date.now() + 72 * 3600000);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  await p.fill("#upload [name=deadline]", date.toISOString().slice(0, 16));
  await p.fill("#upload [name=target]", "60");
  await p.click("#upload button");
  await p.waitForSelector("#confirm");
  await p.reload();
  await p.waitForSelector("#confirm");
  assert.equal(await p.inputValue("#confirm [name=limit]"), "300");
  await p.locator("[data-chapter]").first().uncheck();
  assert.match(await p.innerText("#selectionTotal"), /已选 1 段/);
  await p.locator("[data-chapter]").first().check();
  await widths("scope");
  const [response] = await Promise.all([
    p.waitForResponse((r) => r.url().endsWith("/api/action")),
    p.click("#confirm button:not([type=button])"),
  ]);
  const course = await response.json();
  assert.equal(course.exam.level, "zero");
  assert.equal(course.exam.budget, 900);
  assert.equal(course.exam.goal, 60);
  assert.ok(course.plan.used <= 900);
  await see("接下来的安排");
  assert.equal(await p.locator("#nav nav button").count(), 5);
  await widths("today");
  await p.locator(".course-intro button").first().click();
  await p.waitForSelector("#entry");
  await widths("entry");
  await p.setViewportSize({ width: 390, height: 844 });
  await p.locator("#entry [data-act=entry]").nth(1).click();
  await see("这里容易弄反");
  await click("simplify");
  await p.waitForSelector("#coachReplies section");
  await click("coach:back");
  await stop();
  await start();
  await p.reload();
  await see("再想一步");
  await p.locator("#entry [data-act=entry]").first().click();
  await see("基础自检通过");
  await click("showExample");
  await click("guided:start");
  await p.waitForSelector("#guidedForm");
  await widths("guided");
  for (let i = 0; i < 3; i++) {
    await click("guided:show");
    if (i < 2) await see("第 " + (i + 2) + "/3 步");
  }
  await p.locator("#guidedPanel [data-act=practice]").click();
  await p.waitForSelector("#answer");
  await widths("try");
  await p.locator("#nav [data-act=lab]").click();
  await see("请先完成正在进行的练习");
  await p.locator("#nav [data-act=classroom]").click();
  await p.waitForSelector("#answer");
  const answer = p.locator("#answer [name=answers]");
  const attempt = async (answers) => {
    for (const [i, a] of answers.entries()) await answer.nth(i).fill(a);
    await p.selectOption("#answer select", "4");
    await p.click("#answer button:not([type=button])");
    await see("参考答案：");
  };
  const stem = await p.locator("#main article h3").first().innerText();
  await attempt(["99", "99", "99"]);
  await see("先看第一处：块内偏移位");
  await widths("wrong");
  await click("remedy");
  await see("补习错步 · 块内偏移位");
  await click("practice");
  assert.equal(await answer.last().inputValue(), "99");
  const solve = (text) => {
    const [m, k, b] = [...text.matchAll(/(\d+)\s*(?:MB|KB|B)/g)].map((x) =>
      Math.log2(+x[1]),
    );
    return [m + 10 - k, 10 + k - b, b].map(String);
  };
  await attempt(solve(stem));
  await p.locator(".route-action [data-act=next]").click();
  await p.waitForSelector("#answer");
  const second = await p.locator("#main article h3").first().innerText();
  assert.notEqual(stem, second);
  await attempt(solve(second));
  await widths("pass");
  await p.locator("#nav [data-act=guide]").click();
  await see("接下来的安排");
  await p.locator(".course-intro [data-act=startTask]").click();
  await p.waitForSelector("#readDone");
  await p.fill("#readDone [name=actual]", "6");
  await p.click("#readDone button");
  await see("接下来的安排");
  await p.locator(".route-details>summary").click();
  await p.waitForSelector("#practiceCoverage");
  await p.locator("#moreTools [data-act=scope]").click();
  await p.waitForSelector("#confirm");
  await click("new");
  await p.waitForSelector("#upload");
  await p.setInputFiles(
    "#files",
    file(
      "课程安排.txt",
      "课时安排\n课程一共安排三十二小时教学，学生可以在教学平台进行交流。",
    ),
  );
  await p.fill("#upload [name=deadline]", date.toISOString().slice(0, 16));
  await p.click("#upload button");
  await p.waitForSelector("#confirm");
  await p.click("#confirm .review-settings summary");
  await p.fill("#confirm [name=limit]", "90");
  await p.fill("#confirm [name=target]", "80");
  const [again] = await Promise.all([
    p.waitForResponse((r) => r.url().endsWith("/api/action")),
    p.click("#confirm button:not([type=button])"),
  ]);
  const small = await again.json();
  assert.equal(small.exam.budget, 270);
  assert.equal(small.exam.goal, 80);
  await see("暂无可排的学习内容");
  await widths("idle");
  assert.deepEqual(errors, []);
  console.log(
    "PASS 320/390/1280 建课、重启、章节选择、排课、前置自检、带做、首错、订正、换题",
    cwd,
  );
} finally {
  await browser?.close();
  await stop();
}
