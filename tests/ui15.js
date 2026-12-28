import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
const root = process.argv[2],
  url = "http://127.0.0.1:4397";
if (process.argv[3] !== "resume" && (!root || !fs.statSync(root, {throwIfNoEntry:false})?.isDirectory())) {
  throw Error("请用 npm run test:library -- <编译原理样本目录>，此专项需要配套习题、样卷和图片。");
}
const child = spawn(process.execPath, ["src/server.js"], {
  env: {
    ...process.env,
    STUDY_DATA: process.env.TEST_DIR || "work/real15",
    PORT: "4397",
  },
  windowsHide: true,
  stdio: ["ignore", "pipe", "inherit"],
});
let b;
try {
  await once(child.stdout, "data");
  b = await chromium.launch({ channel: "msedge" });
  const p = await b.newPage({ viewport: { width: 1440, height: 960 } });
  p.setDefaultTimeout(20000);
  p.on("pageerror", console.error);
  p.on("dialog", async (d) => {
    console.error(d.message());
    await d.accept();
  });
  if (process.argv[3] === "resume") {
    const l = await (await fetch(url + "/api/list")).json();
    await p.goto(url + "/library?id=" + l.courses[0].id);
  } else {
    await p.goto(url + "/library");
    await p.fill("#course", "编译原理 · 批量验证");
    await p.fill("#range", "第1～4章");
    await p.setInputFiles("#folder", root);
    await p.click("#upload");
  }
  await p.waitForSelector("#catalog button", { timeout: 600000 });
  await p.waitForFunction(() => document.body.style.cursor === "");
  console.log(await p.innerText("#quality"));
  const choose = async (name) => {
    await p
      .locator("#catalog button")
      .filter({ hasText: name })
      .first()
      .click();
    await p.waitForFunction(() => document.body.style.cursor === "");
  };
  await choose("期末习题2027");
  await p.selectOption("#page", "4");
  await p.waitForFunction(
    () => document.querySelector("#physical")?.value === "5",
  );
  await p.click("#tabulate");
  await p.waitForSelector("td");
  assert.equal(await p.locator("table").count(), 2);
  await p.click("#render");
  await p.waitForSelector("#canvas");
  const el = p.locator("#canvas");
  await el.evaluate((e) => e.scrollIntoView({ block: "start" }));
  const rect = await el.boundingBox();
  await p.mouse.move(rect.x + 100, rect.y + 100);
  await p.mouse.down();
  await p.mouse.move(rect.x + 410, rect.y + 260);
  await p.mouse.up();
  await p.waitForSelector("#clip[src]");
  await p.fill("#question", "第 5 页状态转换表");
  await p.click("#card");
  await p.waitForSelector("#clips img");
  const clipUrl = await p.locator("#clips img").first().getAttribute("src");
  await p.click("#split");
  await p.click("#cells button");
  await choose("杭电编译原理样卷一及答案");
  assert.match(await p.inputValue("#text"), /正规语言/);
  await p.selectOption("#questions", "1");
  await p.click("#exam");
  await p.waitForSelector("#saved:not(:empty)");
  await p.click("#hold");
  await p.waitForSelector('#reader #hold:has-text("恢复学习")');
  // The exercise PDF contains fragments from the held paper on other pages.
  assert.equal(await p.locator("#clips article").count(), 0);
  assert.match(await p.innerText("#clips"), /2 张卡片.*未删除/);
  const image = new URL(clipUrl, url);
  assert.equal((await fetch(image)).ok, false);
  await p.click("#hold");
  await p.waitForSelector('#reader #hold:has-text("隔离为预留卷")');
  assert.equal(await p.locator("#clips article").count(), 2);
  assert.equal((await fetch(image)).ok, true);
  await p.click("#hold");
  await p.waitForSelector('#reader #hold:has-text("恢复学习")');
  assert.equal(await p.locator("#clips article").count(), 0);
  console.log("PASS 关联来源卡片、图片直链隔离和恢复");
  await choose("第1章-引论.jpeg");
  await p.click("#tree");
  await p.waitForSelector("#lines:not(:empty)");
  await p.fill(
    "#text",
    "第1章 引论\n编译原理的目标是理解编译器如何翻译源程序。",
  );
  await p.click("#edit");
  await p.waitForFunction(() => document.body.style.cursor === "");
  await p.reload();
  await choose("第1章-引论.jpeg");
  assert.match(await p.inputValue("#text"), /源程序/);
  await p.click("#main");
  await p.waitForSelector('#main:has-text("取消")');
  await p.click("#home");
  await p.waitForSelector("#confirm");
  console.log("scope pages", await p.locator("[name=ids]").count());
  await p.click("#confirm button:not([type])");
  await p.waitForSelector("text=课程导读 ·");
  console.log("real library passed");
} finally {
  await b?.close();
  child.kill();
}
