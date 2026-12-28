import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, mkdirSync, existsSync } from "node:fs";
import assert from "node:assert/strict";
mkdirSync("work", { recursive: true });
const dir = mkdtempSync("work/ui-"),
  url = "http://127.0.0.1:4398";
let child, browser;
async function start() {
  child = spawn(process.execPath, ["src/server.js"], {
    windowsHide: true,
    env: { ...process.env, PORT: "4398", STUDY_DATA: dir },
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
  await p.screenshot({ path: "work/home.png" });
  await p
    .locator("#files")
    .setInputFiles([
      "examples/课程课件.pptx",
      "examples/复习资料.docx",
      "examples/教材.pdf",
      "examples/课程课件.pptx",
    ]);
  await p.locator("[name=scope]").fill("第1～4章，第4章不考浮点数");
  let startAt = Date.now();
  await click("解析课程资料");
  await see("重复文件");
  await see("第 2 页");
  assert.equal(await p.locator("[name=ids]:checked").count(), 2);
  await click("确认范围");
  await click("开始第一节");
  await see("直接映射：把地址拆成三段");
  console.log("first lesson (ms):", Date.now() - startAt);
  await p.getByText("什么时候用，第一步做什么", { exact:true }).click();
  await see("按字节编址的直接映射");
  await see("指数就是偏移位数");
  await click("独立做一道新题");
  async function answer(vals) {
    await see("标记位");
    for (let [i, v] of vals.entries())
      await p.locator("[name=answers]").nth(i).fill(v);
    await p.selectOption("[name=confidence]","3");
    await click("提交答案");
  }
  await answer(["12", "10", "8"]);
  await see("块内偏移位：8 → 5");
  await see("每块 8 B，块内偏移需要几位");
  await p.getByRole("button",{name:"3 位",exact:true}).click();
  await see("规则判断正确");
  await see("条件变化题");
  await stop();
  await start();
  await p.reload();
  await see("条件变化题");
  await p.getByRole("button",{name:"4 位",exact:true}).click();
  await see("条件变化判断有误");
  await see("系统推测：用错方法");
  await p.selectOption("#cause","漏看条件");
  await click("更新错因");
  await see("已更正为 漏看条件");
  await click("已补习");
  await see("主存 32 MB");
  await stop();
  await start();
  await p.reload();
  await see("主存 32 MB");
  await answer(["12", "7", "6"]);
  await see("本题答对");
  await click("练习记录");
  await see("共 2 次提交");
  await see("独立新题答对，仍需间隔复测");
  await see("自评：漏看条件");
  await see("条件变化判断有误");
  console.log("PASS 错因分步核验、跨重启、自评与换题复核");
  await click("新建课程");
  await p.setViewportSize({ width: 390, height: 844 });
  await click("体验示例课");
  await click("确认范围");
  await click("开始第一节");
  await see("例题拆解");
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  console.log(
    "PASS upload → scope → lesson → wrong → correction → restart → verification → history → mobile demo",
  );
} finally {
  await browser?.close();
  await stop();
}

