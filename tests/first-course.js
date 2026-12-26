import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, mkdirSync, existsSync } from "node:fs";
import assert from "node:assert/strict";
mkdirSync("work", { recursive: true });
const dir = mkdtempSync("work/ui-"),
  url = "http://127.0.0.1:4375";
let child, browser;
async function start() {
  child = spawn(process.execPath, ["src/server.js"], {
    windowsHide: true,
    env: {
      ...process.env,
      PORT: "4375",
      AI_MODEL: "",
      AI_ENDPOINT: "",
      STUDY_DATA: dir,
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  await Promise.race([
    once(child.stdout, "data"),
    once(child, "exit").then(() => {
      throw Error("服务意外停止");
    }),
  ]);
}
async function stop() {
  if (child && child.exitCode === null) {
    let exited = once(child, "exit");
    child.kill();
    await exited;
  }
}
try {
  await start();
  const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
  browser = await chromium.launch(
    existsSync(chromium.executablePath()) || !existsSync(edge)
      ? {}
      : { executablePath: edge },
  );
  const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  p.setDefaultTimeout(10000);
  p.on("pageerror", console.error);
  const click = (t) => p.getByRole("button", { name: t }).first().click();
  const see = (t) => p.getByText(t, { exact: false }).first().waitFor();
  await p.goto(url);
  await see("带上你手里的资料");
  if (!process.argv[2]) throw Error("请指定以 NFA 确定化为首课的课件");
  await p.locator("#files").setInputFiles(process.argv[2]);
  await p.locator("[name=name]").fill("首课离线复验");
  const startAt = Date.now();
  await click("解析课程资料");
  await see("幻灯片 ");
  await click("确认范围");
  await see("这门课怎么学");
  await see("把 NFA 的多种可能位置");
  await click("开始第一节");
  await see("零基础起步");
  console.log("导入至首课(ms)", Date.now() - startAt);
  await p.getByText("读懂符号和术语").click();
  await click("独立做一道新题");
  await see("初态为 3。");
  async function submit(values) {
    for (const [i, v] of values.entries())
      await p.locator("[name=answers]").nth(i).fill(v);
    await p.selectOption("[name=confidence]", "3");
    await click("提交答案");
  }
  await submit(["4", "5"]);
  await see("初始 ε 闭包：4 → 3,4");
  await see("漏写初态 3");
  await click("补习错步并重做原题");
  await see("补习错步 · 初始 ε 闭包");
  await stop();
  await start();
  await p.reload();
  await click("回到原题");
  assert.equal(await p.locator("[name=answers]").first().inputValue(), "4");
  await submit(["3,4", "5"]);
  await see("本题答对");
  await click("继续练习");
  await see("初态为 6。");
  await submit(["6,7", "7,8"]);
  await see("本题答对");
  const id = (await (await fetch(url + "/api/list")).json()).courses[0].id;
  const course = await (await fetch(url + "/api/course?id=" + id)).json();
  const [wrong, retry, fresh] = course.history;
  assert.equal(wrong.errors.length, 1);
  assert(retry.reviewed && !retry.independent && retry.key === wrong.key);
  assert(fresh.independent && fresh.key !== wrong.key && !fresh.errors.length);
  console.log(
    "PASS 真实课件 → 导读 → 零基础 → 漏写初态 → 补习重启 → 重做 → 新题判分",
  );
} finally {
  await browser?.close();
  await stop();
}
