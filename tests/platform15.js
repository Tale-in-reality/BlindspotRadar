import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { once } from "node:events";
import { spawn } from "node:child_process";
import fs from "node:fs";
import { bspotBlocks } from "../src/intake.js";
fs.mkdirSync("work", { recursive: true });
let child = spawn(process.execPath, ["src/server.js"], {
  windowsHide: true,
  env: {
    ...process.env,
    PORT: "4396",
    STUDY_DATA: fs.mkdtempSync("work/portal-"),
  },
  stdio: ["ignore", "pipe", "inherit"],
});
let browser;
try {
  await once(child.stdout, "data");
  browser = await chromium.launch({ channel: "msedge" });
  const p = await browser.newPage();
  p.setDefaultTimeout(40000);
  for (const [platform, key] of [
    ["学习通", "chaoxing"],
    ["雨课堂", "yuketang"],
  ]) {
    await p.setContent(
      fs.readFileSync("tests/fixtures/" + key + ".html", "utf8"),
    );
    await p.addScriptTag({ path: "extension/collect.js" });
    const result = await p.evaluate((x) => visibleMaterial(x), platform);
    assert.doesNotMatch(result.text, /课件展示区文字|隐藏参考/);
    assert.equal(result.layout.groups.length, 2);
    assert.deepEqual(
      result.layout.groups.map((g) => g.pictures.length),
      key === "chaoxing" ? [2, 0] : [0, 0],
    );
    const partial = await p.evaluate((x) => {
      const range = document.createRange();
      range.selectNodeContents(document.querySelector("section p"));
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      return visibleMaterial(x);
    }, platform);
    assert(partial.layout.partial);
    assert.doesNotMatch(partial.text, /作答|我的答案|参考答案/);
    assert.equal(partial.images.length, 0);
    await p.setContent('<div class="slide-content">只有课件内容</div>');
    assert.match(
      (await p.evaluate((x) => visibleMaterial(x), platform)).blocked,
      /手动选中/,
    );
  }
  console.log("PASS 双题、多图、手动选半题、课件与隐藏答案隔离");
  await p.setContent(`<div class="TiMu"><section class="mark_item">
    <div class="questionLi">1. 第一问<br>我的答案：<br>15分<canvas></canvas></div>
    <div class="questionLi">2. 第二问<canvas></canvas><canvas></canvas></div>
  </section></div>`);
  const hw = await p.evaluate(() => visibleMaterial("学习通"));
  assert.deepEqual(hw.layout.groups.map(g=>g.pictures.length), [1,2]);
  assert.doesNotMatch(hw.text, /15分/);
  await p.setContent(`<aside class="left-panel-wrap"><div class="question-item">导航栏</div>
    <section class="slides-list">
    <div class="slide-item"><canvas></canvas><div class="slide-stats"><div class="text"><span>P12</span>放映</div></div></div>
    <div class="slide-item"><canvas></canvas><div class="slide-stats"><div class="text"><span>P12</span></div></div>
    <div class="slide-exercise">提交答案: B 得分: 10/10 用时3秒</div></div>
    </section></aside>`);
  const deck = await p.evaluate(() => visibleMaterial("雨课堂"));
  assert.deepEqual(deck.layout.groups.map(g=>g.pictures), [[0],[1]]);
  assert.equal(deck.text.match(/P12/g).length,2);
  assert.match(deck.text,/我的答案：B/);
  assert.doesNotMatch(deck.text,/导航栏|放映|用时|得分|正确答案/);
  console.log("PASS 嵌套作业、课件侧栏、重复放映与个人作答分离");
  let packets = [];
  for (let [platform, name] of [
    ["学习通", "mark_item"],
    ["雨课堂", "exercise-item"],
  ]) {
    await p.setContent(
      '<title>课堂3</title><div class="' +
        name +
        '">1. 测试问题<br>A 选项一<br>B 选项二<br>我的答案：A<br>正确答案：B<br>教师批语：注意条件<span hidden>隐藏材料</span></div>',
    );
    await p.addScriptTag({ path: "extension/collect.js" });
    let data = await p.evaluate((x) => visibleMaterial(x), platform);
    assert.ok(data.text.includes("教师批语"));
    assert.ok(!data.text.includes("隐藏材料"));
    assert.ok(Array.isArray(data.images));
    assert.ok(Array.isArray(data.missingItems));
    assert.equal(data.missingItems.length, 0);
    assert.equal(data.url, "");
    packets.push({
      name: platform + ".bspot",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify({
          format: "blindspotradar.bspot",
          version: 2,
          platform,
          title: data.title,
          seq: packets.length + 1,
          collectedAt: new Date().toISOString(),
          url: data.url,
          text: data.text,
          images: data.images,
          missing: data.missing,
          missingItems: data.missingItems,
          questions: bspotBlocks(data.text).length,
        }),
      ),
    });
  }
  await p.goto("http://127.0.0.1:4396/library");
  await p.fill("#course", "离线页面验证");
  for (let packet of packets) {
    await p.setInputFiles("#files", packet);
    await p.click("#upload");
    await p.waitForFunction(
      (n) =>
        document.querySelectorAll("#catalog button").length === n &&
        document.body.style.cursor === "",
      packets.indexOf(packet) + 1,
    );
    await p.click("#catalog button:last-child");
    await p.waitForFunction(
      () =>
        document.querySelector("#answer")?.value === "B" &&
        document.body.style.cursor === "",
    );
    assert.equal(await p.inputValue("#mine"), "A");
    assert.equal(await p.inputValue("#comment"), "注意条件");
    assert.ok(!(await p.inputValue("#question")).includes("正确答案"));
  }
  console.log(
    "PASS platform visible DOM + package preview, import, append and answer fields (offline)",
  );
} finally {
  await browser?.close();
  child.kill();
}
