import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { createCanvas } from "@napi-rs/canvas";

const root = path.resolve(".");
const PORT = 4378;
const SAMPLE_PORT = 4379;
const BASE = "http://127.0.0.1:" + PORT;
const SAMPLE = "http://mooc1.chaoxing.com:" + SAMPLE_PORT;
fs.mkdirSync("work", { recursive: true });
const dataDir = fs.mkdtempSync("work/ext15-");
const extDir = path.resolve(fs.mkdtempSync("work/ext-copy-"));
const profileDir = path.resolve(fs.mkdtempSync("work/ext-profile-"));
const dlDir = path.resolve(fs.mkdtempSync("work/ext-dl-"));
const corruptDir = path.resolve(fs.mkdtempSync("work/ext-corrupt-"));

function copyExtension() {
  // Copy files individually (fs.cpSync crashes this Node build on Windows).
  for (const name of fs.readdirSync(path.join(root, "extension"))) {
    fs.copyFileSync(
      path.join(root, "extension", name),
      path.join(extDir, name),
    );
  }
  const original = fs.readFileSync(path.join(root, "extension", "popup.js"), "utf8");
  assert.ok(
    original.includes("http://127.0.0.1:4321"),
    "扩展默认指向 4321",
  );
  let popup = original.replaceAll("127.0.0.1:4321", "127.0.0.1:" + PORT);
  fs.writeFileSync(path.join(extDir, "popup.js"), popup);
  const manifest = JSON.parse(
    fs.readFileSync(path.join(extDir, "manifest.json"), "utf8"),
  );
  // In the test the popup is opened as a tab rather than via the toolbar button,
  // so no activeTab grant exists for the sample page. Grant only the sample host.
  manifest.host_permissions = [
    ...new Set([...(manifest.host_permissions || []), "http://*.chaoxing.com/*"]),
  ];
  fs.writeFileSync(
    path.join(extDir, "manifest.json"),
    JSON.stringify(manifest, null, 2),
  );
}

function makeImage(fill) {
  const canvas = createCanvas(240, 120);
  const g = canvas.getContext("2d");
  g.fillStyle = fill;
  g.fillRect(0, 0, 240, 120);
  g.fillStyle = "#112233";
  g.fillRect(20, 20, 90, 40);
  return canvas.toBuffer("image/png");
}
const img1 = makeImage("#ddeeff");
const img2 = makeImage("#ffeedd");
const fakePng = Buffer.alloc(48);
fakePng.writeUInt32BE(0x89504e47, 0);
fakePng.write("IEND", 40);
const SENSITIVE = [
  "姓名：李",
  "DEMO_TITLE_1",
  "DEMO_PATH_1",
  "DEMO_DRAFT_1",
  "SECRET_TOKEN",
  "TICKET123",
  "TEST_COOKIE",
  "学号2023001",
  "张三",
  "测试甲",
  "2023123456",
  "98765432",
  "DEMO_BODY_123",
  "DEMO_NOTE_123",
  "demo_user",
  "DEMO_COOKIE",
  "99887766",
];
const V2_KEYS = [
  "collectedAt",
  "format",
  "images",
  "missing",
  "missingItems",
  "platform",
  "questions",
  "seq",
  "text",
  "title",
  "url",
  "version",
];
const baseV2 = (over = {}) => ({
  format: "blindspotradar.bspot",
  version: 2,
  platform: "学习通",
  title: "测试包",
  seq: 1,
  collectedAt: "2026-12-26T09:00:00.000Z",
  url: SAMPLE + "/page",
  text: "题干",
  images: [],
  missing: 0,
  missingItems: [],
  questions: 1,
  ...over,
});
function assertNoSecrets(value, where) {
  const text =
    typeof value === "string" ? value : JSON.stringify(value);
  for (const s of SENSITIVE)
    assert.equal(text.includes(s), false, where + " 不得包含 " + s);
}

const sampleServer = http.createServer((req, res) => {
  if (req.url.startsWith("/img1.png")) {
    res.writeHead(200, { "Content-Type": "image/png" });
    res.end(img1);
    return;
  }
  if (req.url.startsWith("/img2.png")) {
    res.writeHead(200, { "Content-Type": "image/png" });
    res.end(img2);
    return;
  }
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end(`<!doctype html>
<title>编译原理作业3 - 学号 2023123456 - Authorization: Bearer DEMO_TITLE_1</title>
<nav>平台导航 不应采集</nav>
<div class="mark_item">
  <div>姓名：测试甲 学号：2023123456</div>
  <div>学号：</div><div>98765432</div><div>姓名：李</div>
  <div>账号：demo_user</div>
  <div>cookie: DEMO_COOKIE</div>
  <div>cookie: DEMO_BODY_123</div>
  <div>token=DEMO_NOTE_123</div>
  <p>1. 已知文法 G[S]，求 FIRST 集。</p>
  <p>A. {a}</p>
  <p>B. {b}</p>
  <img src="/img1.png" width="240" height="120" />
  <img src="http://127.0.0.1:${SAMPLE_PORT}/img1.png" width="200" height="100" />
  <div style="display:none">学号2023001 张三</div>
</div>
<div class="mark_item">
  <p>2. 构造 LL(1) 预测分析表。</p>
  <p>3. 化简：-3 + 2，|x|，A → a|b，ε ∅</p>
  <p>我的答案：B</p>
  <img src="/img2.png" width="240" height="120" />
  <span hidden>隐藏干扰文字</span>
</div>
<div class="mark_item" style="display:none"><p>3. 隐藏的题目</p></div>
`);
});

let child = null;
let serverLog = "";
async function startServer() {
  child = spawn(process.execPath, ["src/server.js"], {
    windowsHide: true,
    env: { ...process.env, PORT: String(PORT), STUDY_DATA: dataDir },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (d) => (serverLog += d.toString()));
  child.stderr.on("data", (d) => (serverLog += d.toString()));
  await once(child.stdout, "data");
}
async function stopServer() {
  if (child && child.exitCode === null) {
    const exited = once(child, "exit");
    child.kill();
    await exited;
  }
  for (let i = 0; i < 40; i++) {
    try {
      await fetch(BASE + "/api/list", { signal: AbortSignal.timeout(300) });
      await new Promise((r) => setTimeout(r, 150));
    } catch {
      return;
    }
  }
}
async function getJson(url) {
  const r = await fetch(url);
  const text = await r.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  if (!r.ok) throw Error("HTTP " + r.status + ": " + text);
  return data;
}
const listCourses = async () => (await getJson(BASE + "/api/list")).courses;
const getCourse = (id) => getJson(BASE + "/api/course?id=" + encodeURIComponent(id));
const validFiles = (c) => c.files.filter((f) => !f.duplicate && !f.failed);
const bspotPages = (c, fileId) =>
  c.pages.filter((p) => p.file === fileId).map((p) => p.text);

let browser;
let extId;
async function collectPopup() {
  const popup = await browser.newPage();
  await popup.goto(`chrome-extension://${extId}/popup.html`);
  await popup.waitForTimeout(300);
  const tabId = await popup.evaluate(async (prefix) => {
    const tabs = await chrome.tabs.query({});
    return tabs.find((t) => t.url && t.url.startsWith(prefix))?.id;
  }, SAMPLE);
  assert.ok(tabId, "应能找到样例页面标签页");
  await popup.goto(`chrome-extension://${extId}/popup.html?tabId=${tabId}`);
  await popup.waitForSelector("#counts:not([hidden])", { timeout: 10000 });
  return popup;
}
async function directSend(popup) {
  const pagePromise = browser.waitForEvent("page", { timeout: 15000 });
  await popup.click("#send");
  const recv = await pagePromise;
  try {
    await popup.waitForFunction(
      () => document.getElementById("status").textContent.includes("传输完成"),
      null,
      { timeout: 20000 },
    );
  } catch (e) {
    console.log(
      "DEBUG direct send status:",
      await popup.locator("#status").innerText(),
      "| pages:",
      browser.pages().map((p) => p.url()),
    );
    throw e;
  }
  await recv.waitForSelector("#receive:not([hidden])", { timeout: 15000 });
  await recv.waitForFunction(
    () => document.querySelectorAll("#recvCourse option").length >= 1,
    null,
    { timeout: 10000 },
  );
  return recv;
}
async function importReceived(recv, { courseId = "", name = "" } = {}) {
  await recv.waitForFunction(
    () => document.querySelectorAll("#recvCourse option").length >= 1,
  );
  if (courseId) {
    await recv.selectOption("#recvCourse", courseId);
  } else {
    await recv.selectOption("#recvCourse", "");
    await recv.fill("#recvName", name);
  }
  await recv.click("#recvImport");
  await recv.waitForFunction(
    () => {
      const t = document.getElementById("recvStatus").textContent;
      return t.includes("写入完成") || t.includes("写入失败") || t.includes("写入被拒绝");
    },
    null,
    { timeout: 180000 },
  );
  return recv.locator("#recvStatus").innerText();
}
async function uploadFiles(lib, files) {
  const responsePromise = lib.waitForResponse(
    (r) =>
      r.url().includes("/api/upload") && r.request().method() === "POST",
    { timeout: 180000 },
  );
  await lib.click("#upload");
  const response = await responsePromise;
  const body = await response.json();
  await lib.waitForFunction(() => document.body.style.cursor === "", null, {
    timeout: 30000,
  });
  if (!response.ok()) throw Error("upload failed: " + JSON.stringify(body));
  return body;
}

try {
  copyExtension();
  await new Promise((resolve) => sampleServer.listen(SAMPLE_PORT, "127.0.0.1", resolve));
  await startServer();

  browser = await chromium.launchPersistentContext(profileDir, {
    channel: "msedge",
    headless: true,
    acceptDownloads: true,
    viewport: { width: 1280, height: 900 },
    args: [
      `--disable-extensions-except=${extDir.replace(/\\/g, "/")}`,
      `--load-extension=${extDir.replace(/\\/g, "/")}`,
      "--no-first-run",
      "--no-default-browser-check",
      `--host-resolver-rules=MAP mooc1.chaoxing.com 127.0.0.1`,
    ],
  });
  let [sw] = browser.serviceWorkers();
  if (!sw) sw = await browser.waitForEvent("serviceworker", { timeout: 10000 });
  extId = new URL(sw.url()).host;
  assert.ok(extId, "真实扩展已加载");
  console.log("extension loaded:", extId);

  const sample = await browser.newPage();
  await sample.goto(SAMPLE + "/page?sign=SECRET_TOKEN&ticket=TICKET123");
  await sample.waitForFunction(
    () => [...document.images].every((i) => i.complete && i.naturalWidth > 0),
  );

  // 1) 预览：题数、图片数、缺失数与取消
  let popup = await collectPopup();
  assert.equal(await popup.locator("#qcount").innerText(), "2");
  assert.equal(await popup.locator("#icount").innerText(), "2");
  assert.equal(await popup.locator("#mcount").innerText(), "1");
  assert.match(await popup.locator("#info").innerText(), /学习通 · 编译原理作业3/);
  const missingText = await popup.locator("#missing").innerText();
  assert.match(missingText, /图片无法读取/);
  const draft = await popup.inputValue("#draft");
  assert.match(draft, /已知文法 G\[S\]/);
  assert.match(draft, /构造 LL\(1\) 预测分析表/);
  assert.match(draft, /-3 \+ 2/);
  assert.match(draft, /\|x\|/);
  assert.ok(!draft.includes("隐藏干扰文字"));
  assert.ok(!draft.includes("学号2023001"));
  assert.ok(!draft.includes("不应采集"));
  assert.ok(!draft.includes("<div"));
  assertNoSecrets(draft, "预览正文");
  assert.match(await popup.locator("#privacy").innerText(), /已自动清理疑似个人信息/);
  assert.match(await popup.locator("#info").innerText(), /学习通 · 编译原理作业3 ·/);
  await popup.click("#cancel");
  assert.equal(await popup.isDisabled("#send"), true);
  assert.equal(await popup.isDisabled("#save"), true);
  assert.match(await popup.locator("#info").innerText(), /已取消/);
  assert.equal((await listCourses()).length, 0, "取消后不产生任何课程/题目");
  await popup.close();
  console.log("PASS preview counts/missing/cancel");

  // 2) 下载 .bspot → 导入课程 A
  popup = await collectPopup();
  const [download] = await Promise.all([
    popup.waitForEvent("download"),
    popup.click("#save"),
  ]);
  const dlPath = path.join(dlDir, download.suggestedFilename());
  await download.saveAs(dlPath);
  assert.equal(download.suggestedFilename(), "学习通-编译原理作业3.bspot");
  const packetFile = JSON.parse(fs.readFileSync(dlPath, "utf8"));
  assert.deepEqual(Object.keys(packetFile).sort(), V2_KEYS);
  assert.equal(packetFile.format, "blindspotradar.bspot");
  assert.equal(packetFile.version, 2);
  assert.equal(packetFile.platform, "学习通");
  assert.equal(packetFile.title, "编译原理作业3");
  assert.ok(Number.isInteger(packetFile.seq) && packetFile.seq >= 1);
  assert.ok(!Number.isNaN(Date.parse(packetFile.collectedAt)));
  assert.match(
    packetFile.collectedAt,
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
  );
  assert.equal(packetFile.url, SAMPLE + "/page");
  assert.equal(packetFile.missing, 1);
  assert.equal(packetFile.missingItems.length, 1);
  assert.equal(packetFile.questions, 2);
  assert.equal(packetFile.images.length, 2);
  assert.ok(packetFile.images.every((u) => /^data:image\/png;base64,/.test(u)));
  const rawPacket = JSON.stringify(packetFile);
  assertNoSecrets(rawPacket, "下载采集包");
  assert.ok(!rawPacket.includes("学号2023001"));
  assert.ok(!rawPacket.includes("隐藏干扰文字"));
  assert.ok(!rawPacket.includes("<div"));
  await popup.close();

  const lib = await browser.newPage();
  await lib.goto(BASE + "/library");
  await lib.waitForSelector("#upload");
  await lib.fill("#course", "扩展验收课程");
  await lib.fill("#range", "第1～4章");
  await lib.setInputFiles("#files", dlPath);
  await uploadFiles(lib);
  await lib.waitForFunction(
    () => document.querySelectorAll("#catalog button").length === 3,
    null,
    { timeout: 30000 },
  );
  let courses = await listCourses();
  let courseA = courses.find((x) => x.name === "扩展验收课程");
  assert.ok(courseA, "下载导入创建课程");
  let cA = await getCourse(courseA.id);
  let bspotA = cA.files.find((f) => f.kind === "bspot" && !f.duplicate);
  let imagesA = cA.files.filter(
    (f) => /^(png|jpe?g|webp)$/.test(f.kind) && !f.duplicate && !f.failed,
  );
  assert.ok(bspotA, "采集包入库");
  assert.equal(bspotA.source, "学习通");
  assert.equal(bspotA.title, "编译原理作业3");
  assert.equal(bspotA.packet.version, 2);
  assert.deepEqual(Object.keys(bspotA.packet).sort(), V2_KEYS);
  assert.equal(bspotA.packet.questions, 2);
  assert.equal(bspotA.packet.seq, packetFile.seq);
  assert.equal(bspotA.packet.collectedAt, packetFile.collectedAt);
  assert.equal(bspotA.packet.missing, 1);
  assert.equal(bspotA.packet.missingItems.length, 1);
  assert.match(bspotA.warnings.join("；"), /采集时缺失 1 项/);
  assert.equal(imagesA.length, 2);
  assert.ok(imagesA.every((f) => f.source === "学习通"));
  assert.deepEqual(
    imagesA.map((f) => f.name).sort(),
    [
      "学习通-编译原理作业3.bspot-图1.png",
      "学习通-编译原理作业3.bspot-图2.png",
    ],
  );
  const catalogA = await getJson(BASE + "/api/course?view=library&id=" + encodeURIComponent(courseA.id));
  const pending = catalogA.files.filter(f => imagesA.some(image => image.id === f.id))
    .flatMap(f => f.pendingOCR.map(r => ({ f, r })));
  assert.equal(pending.length, 2, "两张图片均须进入校对队列");
  assert.equal(await lib.locator("#ocrPages button").count(), pending.length);
  if (pending.length) {
    await lib.click("#ocrQueue summary");
    for (const { f, r } of pending) {
      await lib.click(`#ocrPages [data-file="${f.id}"][data-part="${r.i}"]`);
      await lib.waitForSelector(`#catalog .active[data-file="${f.id}"]`);
      await lib.locator("#reader").getByText(f.name, {exact:false}).first().waitFor();
    }
    await lib.fill("#filter", "无匹配的合成文件名");
    assert.equal(await lib.locator("#catalog button, #ocrPages button").count(), 0);
    await lib.fill("#filter", "");
  }
  console.log("PASS 文件与校对队列分列，校对跳转页数", pending.length);
  const pagesA = bspotPages(cA, bspotA.id);
  assert.equal(pagesA.length, 2);
  assert.match(pagesA[0], /已知文法/);
  assert.match(pagesA[1], /构造 LL\(1\) 预测分析表/);
  assert.match(pagesA[1], /-3 \+ 2/);
  assert.match(pagesA[1], /\|x\|/);
  assert.match(pagesA[1], /A → a\|b/);
  assert.match(pagesA[1], /ε ∅/);
  assertNoSecrets(pagesA.join("\n"), "题目文本");
  assertNoSecrets(cA, "课程接口");
  const imageHashesA = imagesA.map((f) => f.id).sort();
  const storedPacket = JSON.parse(
    fs.readFileSync(path.join(dataDir, "files", bspotA.id), "utf8"),
  );
  assert.deepEqual(Object.keys(storedPacket).sort(), V2_KEYS);
  assert.equal(storedPacket.title, "编译原理作业3");
  assert.equal(storedPacket.url, SAMPLE + "/page");
  assertNoSecrets(storedPacket, "落盘采集包");
  const fileRes = await fetch(
    BASE + "/api/file?course=" + courseA.id + "&id=" + bspotA.id,
  );
  assert.ok(fileRes.ok, "规范化采集包应可下载");
  const fileText = await fileRes.text();
  assertNoSecrets(fileText, "下载接口");
  assert.deepEqual(Object.keys(JSON.parse(fileText)).sort(), V2_KEYS);
  console.log("PASS download → import (2 questions, 2 images, missing=1)");

  // 3) 直送到新课程 B，与下载路径对比题干、图、来源
  popup = await collectPopup();
  let recv = await directSend(popup);
  assert.match(await recv.locator("#recvSummary").innerText(), /题数 2 · 图片 2 · 缺失 1/);
  assert.match(await recv.locator("#recvMeta").innerText(), /学习通 · 编译原理作业3 · 版本 v2/);
  await recv.evaluate(() => {
    window.__recvStates = [];
    const el = document.getElementById("recvStatus");
    new MutationObserver(() =>
      window.__recvStates.push(el.textContent),
    ).observe(el, { childList: true, characterData: true, subtree: true });
  });
  let message = await importReceived(recv, { name: "扩展直送课程" });
  const recvStates = await recv.evaluate(() => window.__recvStates);
  assert.ok(
    recvStates.some((s) => s.includes("传输完成，正在写入资料库")),
    "传输完成提示应单独出现：" + JSON.stringify(recvStates),
  );
  assert.ok(
    recvStates.some((s) => s.includes("写入完成：新增 2 题")),
    "写入完成提示应单独出现",
  );
  assert.match(message, /写入完成：新增 2 题、2 张图片/);
  await popup.close();
  await recv.close();

  courses = await listCourses();
  const courseB = courses.find((x) => x.name === "扩展直送课程");
  assert.ok(courseB, "直送导入创建课程");
  let cB = await getCourse(courseB.id);
  const bspotB = cB.files.find((f) => f.kind === "bspot" && !f.duplicate);
  const imagesB = validFiles(cB).filter((f) => /^(png|jpe?g|webp)$/.test(f.kind));
  assert.equal(bspotB.source, bspotA.source);
  assert.equal(bspotB.title, bspotA.title);
  assert.equal(bspotB.packet.questions, bspotA.packet.questions);
  assert.equal(bspotB.packet.missing, bspotA.packet.missing);
  assert.deepEqual(bspotPages(cB, bspotB.id), pagesA);
  assert.deepEqual(imagesB.map((f) => f.id).sort(), imageHashesA);
  assert.deepEqual(
    imagesB.map((f) => f.name).sort(),
    imagesA.map((f) => f.name).sort(),
  );
  assertNoSecrets(
    fs.readFileSync(path.join(dataDir, "files", bspotB.id), "utf8"),
    "直送落盘采集包 B",
  );
  assertNoSecrets(bspotB.packet, "直送数据 B");
  console.log("PASS direct send → separate course matches download path");

  // 4) 直送相同内容到已有课程 A：不重复建题
  const beforeA = validFiles(cA).length;
  const beforePagesA = cA.pages.length;
  popup = await collectPopup();
  recv = await directSend(popup);
  message = await importReceived(recv, { courseId: courseA.id });
  assert.match(message, /新增 0 题/);
  await popup.close();
  await recv.close();
  cA = await getCourse(courseA.id);
  assert.equal(validFiles(cA).length, beforeA, "重复直送不新增有效文件");
  assert.equal(cA.pages.length, beforePagesA, "重复直送不新增题");
  assert.equal(bspotPages(cA, bspotA.id).length, 2);
  console.log("PASS direct send duplicate adds 0 questions");

  // 5) 下载包再次导入课程 A：不重复建题
  await lib.goto(BASE + "/library?id=" + courseA.id);
  await lib.waitForFunction(() => document.body.style.cursor === "", null, {
    timeout: 15000,
  });
  await lib.setInputFiles("#files", dlPath);
  await uploadFiles(lib);
  cA = await getCourse(courseA.id);
  assert.equal(validFiles(cA).length, beforeA, "重复导入不新增有效文件");
  assert.equal(cA.pages.length, beforePagesA, "重复导入不新增题");
  console.log("PASS download re-import duplicate adds 0 questions");

  // 5b) 同课反向重导：先直送，再导入下载包，新增 0 且有效内容不变
  popup = await collectPopup();
  recv = await directSend(popup);
  message = await importReceived(recv, { name: "反向重导课程" });
  assert.match(message, /写入完成：新增 2 题、2 张图片/);
  await popup.close();
  await recv.close();
  courses = await listCourses();
  const courseE = courses.find((x) => x.name === "反向重导课程");
  let cE = await getCourse(courseE.id);
  const beforeE = {
    valid: validFiles(cE).length,
    pages: cE.pages.length,
    images: validFiles(cE)
      .filter((f) => /^(png|jpe?g|webp)$/.test(f.kind))
      .map((f) => f.id)
      .sort(),
  };
  assert.equal(beforeE.valid, 3);
  assert.equal(beforeE.pages, 2);
  await lib.goto(BASE + "/library?id=" + courseE.id);
  await lib.waitForFunction(() => document.body.style.cursor === "", null, {
    timeout: 15000,
  });
  await lib.setInputFiles("#files", dlPath);
  await uploadFiles(lib);
  cE = await getCourse(courseE.id);
  assert.equal(validFiles(cE).length, beforeE.valid, "反向重导不新增有效文件");
  assert.equal(cE.pages.length, beforeE.pages, "反向重导不新增题");
  assert.deepEqual(
    validFiles(cE)
      .filter((f) => /^(png|jpe?g|webp)$/.test(f.kind))
      .map((f) => f.id)
      .sort(),
    beforeE.images,
  );
  const bspotE = validFiles(cE).find((f) => f.kind === "bspot");
  assert.equal(bspotE.source, "学习通");
  assert.equal(bspotE.packet.questions, 2);
  console.log("PASS reverse re-import in same course adds 0");

  // 5c) 编辑预览后重新计数、隐私确认门禁、导出/入库一致
  popup = await collectPopup();
  const originalText = await popup.inputValue("#draft");
  await popup.fill("#draft", originalText + "\n\n学号：\n99887766\nAuthorization: Bearer DEMO_DRAFT_1");
  await popup.waitForSelector("#privacyConfirm:not([hidden])");
  assert.equal(await popup.isDisabled("#save"), true);
  assert.equal(await popup.isDisabled("#send"), true);
  assert.equal(await popup.isDisabled("#privacyOk"), true, "确认勾选不能绕过");
  // 保留敏感原值直接尝试保存与直送：不得产生下载、新标签页或课程
  let leakedDownloads = 0;
  popup.on("download", () => leakedDownloads++);
  const pagesBeforeLeak = browser.pages().length;
  await popup.evaluate(() => {
    document.getElementById("save").click();
    document.getElementById("send").click();
  });
  await popup.waitForTimeout(600);
  assert.equal(leakedDownloads, 0, "保留敏感原值时不能下载采集包");
  assert.equal(
    browser.pages().length,
    pagesBeforeLeak,
    "保留敏感原值时不能打开直送页面",
  );
  assert.equal(
    (await listCourses()).some((x) => x.name === "编辑预览课程"),
    false,
  );
  assert.match(await popup.locator("#status").innerText(), /个人信息|凭据/);
  assert.ok(!(await popup.locator("#status").innerText()).includes("99887766"));
  await popup.fill(
    "#draft",
    originalText + "\n\n3. 补充题：构造 FOLLOW 集",
  );
  await popup.waitForFunction(
    () =>
      document.getElementById("qcount").textContent === "3" &&
      document.getElementById("privacyConfirm").hidden,
  );
  assert.equal(await popup.isDisabled("#save"), false);
  const [dlEditDown] = await Promise.all([
    popup.waitForEvent("download"),
    popup.click("#save"),
  ]);
  const dlEdit = path.join(dlDir, dlEditDown.suggestedFilename());
  await dlEditDown.saveAs(dlEdit);
  const editedPacket = JSON.parse(fs.readFileSync(dlEdit, "utf8"));
  assert.equal(editedPacket.questions, 3);
  assert.equal(editedPacket.title, "编译原理作业3");
  assert.match(editedPacket.text, /3\. 补充题：构造 FOLLOW 集/);
  assertNoSecrets(editedPacket, "编辑后导出");
  await popup.close();
  await lib.goto(BASE + "/library");
  await lib.fill("#course", "编辑预览课程");
  await lib.setInputFiles("#files", dlEdit);
  await uploadFiles(lib);
  courses = await listCourses();
  const courseEdit = courses.find((x) => x.name === "编辑预览课程");
  let cEdit = await getCourse(courseEdit.id);
  const bspotEdit = validFiles(cEdit).find((f) => f.kind === "bspot");
  assert.equal(bspotEdit.source, "学习通");
  assert.equal(bspotEdit.packet.questions, 3);
  assert.equal(bspotEdit.packet.questions, editedPacket.questions);
  assert.equal(
    validFiles(cEdit).find((f) => f.kind === "bspot").parts,
    3,
  );
  const pagesEdit = bspotPages(cEdit, bspotEdit.id);
  assert.equal(pagesEdit.length, 3);
  assert.match(pagesEdit[2], /补充题/);
  assert.deepEqual(
    validFiles(cEdit)
      .filter((f) => /^(png|jpe?g|webp)$/.test(f.kind))
      .map((f) => f.id)
      .sort(),
    imageHashesA,
  );
  const editValidBefore = validFiles(cEdit).length;
  const editPagesBefore = cEdit.pages.length;
  await lib.goto(BASE + "/library?id=" + courseEdit.id);
  await lib.waitForFunction(() => document.body.style.cursor === "", null, {
    timeout: 15000,
  });
  await lib.setInputFiles("#files", dlEdit);
  await uploadFiles(lib);
  cEdit = await getCourse(courseEdit.id);
  assert.equal(validFiles(cEdit).length, editValidBefore, "编辑后包重导新增 0 文件");
  assert.equal(cEdit.pages.length, editPagesBefore, "编辑后包重导新增 0 题");
  console.log("PASS edited preview recount + privacy gate + import consistency");

  // Optional link metadata must not change the default v2 download tests.
  popup = await collectPopup();
  await popup.check("#withLayout");
  const [mappedDownload] = await Promise.all([
    popup.waitForEvent("download"),
    popup.click("#save"),
  ]);
  const mapFile = path.join(dlDir, "linked.bspot");
  await mappedDownload.saveAs(mapFile);
  const mapped = JSON.parse(fs.readFileSync(mapFile, "utf8"));
  assert.deepEqual(mapped.layout.groups, [
    { pictures: [0], missing: [0] },
    { pictures: [1], missing: [] },
  ]);
  recv = await directSend(popup);
  assert.match(await importReceived(recv, { name: "配图核对" }), /新增 2 题/);
  const linked = await getCourse(
    (await listCourses()).find((x) => x.name === "配图核对").id,
  );
  const fileWithMap = linked.files.find((x) => x.kind === "bspot");
  assert.deepEqual(fileWithMap.packet.layout, mapped.layout);
  await recv.goto(
    BASE + "/library?id=" + linked.id + "&file=" + fileWithMap.id + "&part=1",
  );
  await recv.waitForSelector(".assignment");
  assert.match(await recv.locator(".assignment").textContent(), /未公布/);
  assert.equal(await recv.inputValue("#mine"), "B");
  assert.equal(await recv.inputValue("#answer"), "");
  assert.equal(await recv.locator(".assignment img").count(), 1);
  await recv.close();
  await popup.close();
  console.log("PASS 逐题配图、缺图位置、仅学生答案时参考值留空");

  // 6) 直送接收面板取消：不写入
  popup = await collectPopup();
  recv = await directSend(popup);
  await recv.fill("#recvName", "不应创建的课程");
  await recv.click("#recvCancel");
  assert.equal(await recv.locator("#receive").isHidden(), true);
  assert.equal(
    (await listCourses()).some((x) => x.name === "不应创建的课程"),
    false,
  );
  await popup.close();
  await recv.close();
  console.log("PASS receive-panel cancel adds nothing");

  // 7) 服务关闭：直送失败保留下载；重启后重试不重复建题
  await stopServer();
  popup = await collectPopup();
  await popup.click("#send");
  await popup.waitForFunction(
    () => document.getElementById("status").textContent.includes("直送失败"),
    null,
    { timeout: 30000 },
  );
  assert.equal(await popup.isDisabled("#save"), false, "失败后下载入口保留");
  const [dlDown] = await Promise.all([
    popup.waitForEvent("download"),
    popup.click("#save"),
  ]);
  assert.match(dlDown.suggestedFilename(), /\.bspot$/);
  await startServer();
  const retryPage = browser.waitForEvent("page", { timeout: 15000 });
  await popup.click("#send");
  recv = await retryPage;
  await popup.waitForFunction(
    () => document.getElementById("status").textContent.includes("传输完成"),
    null,
    { timeout: 20000 },
  );
  await recv.waitForSelector("#receive:not([hidden])", { timeout: 15000 });
  message = await importReceived(recv, { courseId: courseA.id });
  assert.match(message, /新增 0 题/);
  await popup.close();
  await recv.close();
  cA = await getCourse(courseA.id);
  assert.equal(validFiles(cA).length, beforeA, "失败重试不重复建题");
  console.log("PASS service down → download kept → retry adds 0");

  // 8) 损坏包拒绝入库（每个包先补足合法字段，再只破坏目标字段）；旧版采集包兼容
  const corrupt = [
    ["坏JSON.bspot", "{not valid json"],
    ["错平台.bspot", baseV2({ platform: "未知平台", title: "坏包" })],
    [
      "错图片.bspot",
      baseV2({
        title: "坏图",
        images: ["data:image/png;base64," + fakePng.toString("base64")],
      }),
    ],
    ["错版本.bspot", baseV2({ version: 99, title: "坏版本" })],
    [
      "空文本.bspot",
      baseV2({ platform: "雨课堂", title: "空文本", text: "   " }),
    ],
    [
      "超长文本.bspot",
      baseV2({ title: "超长", text: "题".repeat(500001) }),
    ],
    ["错字段.bspot", baseV2({ title: "坏字段", images: "not-an-array" })],
    ["错序号.bspot", baseV2({ title: "坏序号", seq: 0 })],
    [
      "错时间.bspot",
      baseV2({ title: "坏时间", collectedAt: "2026-02-30T00:00:00.000Z" }),
    ],
    ["错时间2.bspot", baseV2({ title: "坏时间零", collectedAt: "0" })],
    ["超大包.bspot", Buffer.alloc(31 * 1024 * 1024, 0x20)],
  ];
  for (const [name, content] of corrupt)
    fs.writeFileSync(
      path.join(corruptDir, name),
      typeof content === "string" || Buffer.isBuffer(content)
        ? content
        : JSON.stringify(content),
    );
  const beforeCorruptFiles = fs.readdirSync(path.join(dataDir, "files")).length;
  const lib2 = await browser.newPage();
  await lib2.goto(BASE + "/library");
  await lib2.waitForSelector("#upload");
  await lib2.fill("#course", "损坏包测试");
  await lib2.setInputFiles(
    "#files",
    corrupt.map(([name]) => path.join(corruptDir, name)),
  );
  await uploadFiles(lib2);
  const uploadStatus = await lib2.locator("#status").innerText();
  assert.match(uploadStatus, /导入完成：.*份失败/);
  assert.match(uploadStatus, /读取失败：/);
  assert.ok(!uploadStatus.includes("写入完成"));
  courses = await listCourses();
  const courseC = courses.find((x) => x.name === "损坏包测试");
  assert.ok(courseC, "损坏包课程存在但无有效资料");
  let cC = await getCourse(courseC.id);
  assert.equal(validFiles(cC).length, 0);
  assert.equal(cC.pages.length, 0, "损坏包新增 0 条");
  const failed = cC.files.filter((f) => f.failed);
  assert.equal(failed.length, corrupt.length);
  const warningText = (name) =>
    failed.find((f) => f.name === name)?.warnings.join("；") || "";
  assert.match(warningText("坏JSON.bspot"), /不是有效的 JSON/);
  assert.match(warningText("错平台.bspot"), /平台无效/);
  assert.match(warningText("错图片.bspot"), /第 1 张图片/);
  assert.match(warningText("错图片.bspot"), /无法识别|损坏|不符/);
  assert.match(warningText("错版本.bspot"), /不支持的采集包版本/);
  assert.match(warningText("空文本.bspot"), /正文为空/);
  assert.match(warningText("超长文本.bspot"), /超过 50 万字/);
  assert.match(warningText("错字段.bspot"), /图片字段无效/);
  assert.match(warningText("错序号.bspot"), /序号无效/);
  assert.match(warningText("错时间.bspot"), /采集时间/);
  assert.match(warningText("错时间2.bspot"), /采集时间/);
  assert.match(warningText("超大包.bspot"), /超过 30 MB/);
  assert.equal(
    fs.readdirSync(path.join(dataDir, "files")).length,
    beforeCorruptFiles,
    "损坏包不写入原始文件目录",
  );
  await stopServer();
  await startServer();
  cC = await getCourse(courseC.id);
  assert.equal(validFiles(cC).length, 0, "重启后损坏包仍为 0 有效资料");
  assert.equal(cC.pages.length, 0, "重启后损坏包仍为 0 题");
  assert.equal(
    fs.readdirSync(path.join(dataDir, "files")).length,
    beforeCorruptFiles,
  );
  console.log("PASS corrupt packets rejected with 0 questions (incl. restart)");

  // 8b) 损坏包直送到已有课程：接收面板显示真实失败原因，不显示写入完成，课程不变
  const recvBad = await browser.newPage();
  await recvBad.goto(BASE + "/library");
  await recvBad.waitForSelector("#upload");
  const badPacket = baseV2({
    title: "直送坏图",
    text: "直送坏图题",
    images: ["data:image/png;base64," + fakePng.toString("base64")],
  });
  const recvOk = await recvBad.evaluate((p) => window.bspotReceive(p), badPacket);
  assert.equal(recvOk.ok, true);
  await recvBad.waitForFunction(
    () => document.querySelectorAll("#recvCourse option").length >= 2,
  );
  cA = await getCourse(courseA.id);
  const badValidBefore = validFiles(cA).length;
  const badPagesBefore = cA.pages.length;
  const badRawBefore = fs.readdirSync(path.join(dataDir, "files")).length;
  await recvBad.selectOption("#recvCourse", courseA.id);
  await recvBad.click("#recvImport");
  await recvBad.waitForFunction(
    () => {
      const t = document.getElementById("recvStatus").textContent;
      return t.includes("写入失败") || t.includes("写入完成");
    },
    null,
    { timeout: 60000 },
  );
  const badStatus = await recvBad.locator("#recvStatus").innerText();
  assert.match(badStatus, /写入失败/);
  assert.ok(!badStatus.includes("写入完成"));
  assert.match(badStatus, /读取失败/);
  assert.match(badStatus, /第 1 张图片/);
  cA = await getCourse(courseA.id);
  assert.equal(validFiles(cA).length, badValidBefore, "损坏包直送不新增有效文件");
  assert.equal(cA.pages.length, badPagesBefore, "损坏包直送不新增题");
  assert.equal(
    fs.readdirSync(path.join(dataDir, "files")).length,
    badRawBefore,
    "损坏包直送不写原始文件",
  );
  await recvBad.close();
  console.log("PASS corrupt direct-send rejected with real reason");

  const legacyPath = path.join(corruptDir, "旧版兼容包.bspot");
  fs.writeFileSync(
    legacyPath,
    JSON.stringify({
      platform: "雨课堂",
      title: "旧版作业",
      text: "旧题一\n\n旧题二",
      images: [],
      missing: 1,
    }),
  );
  await lib2.goto(BASE + "/library");
  await lib2.fill("#course", "旧包兼容课程");
  await lib2.setInputFiles("#files", legacyPath);
  await uploadFiles(lib2);
  courses = await listCourses();
  const courseD = courses.find((x) => x.name === "旧包兼容课程");
  const cD = await getCourse(courseD.id);
  const legacy = cD.files.find((f) => f.kind === "bspot" && !f.duplicate);
  assert.equal(legacy.source, "雨课堂");
  assert.equal(legacy.packet.version, 1);
  assert.equal(legacy.packet.questions, 2);
  assert.match(legacy.warnings.join("；"), /采集时缺失 1 项/);
  assert.deepEqual(
    bspotPages(cD, legacy.id),
    ["旧题一", "旧题二"],
  );
  console.log("PASS legacy packet compatibility");

  // 8c) 手选第一题：预览与最终入库只含第一题与第一题图
  await sample.evaluate(() => {
    const rootEl = document.querySelector(".mark_item");
    const range = document.createRange();
    range.selectNodeContents(rootEl);
    const selObj = getSelection();
    selObj.removeAllRanges();
    selObj.addRange(range);
  });
  popup = await collectPopup();
  assert.equal(await popup.locator("#qcount").innerText(), "1");
  assert.equal(await popup.locator("#icount").innerText(), "1");
  assert.equal(await popup.locator("#mcount").innerText(), "1");
  const selDraft = await popup.inputValue("#draft");
  assert.match(selDraft, /已知文法/);
  assert.ok(!selDraft.includes("构造 LL"));
  assert.match(selDraft, /A\. \{a\}/);
  assertNoSecrets(selDraft, "选区预览");
  recv = await directSend(popup);
  const selMessage = await importReceived(recv, { name: "选区导入课程" });
  assert.match(selMessage, /写入完成：新增 1 题、1 张图片/);
  await popup.close();
  await recv.close();
  courses = await listCourses();
  const courseSel = courses.find((x) => x.name === "选区导入课程");
  const cSel = await getCourse(courseSel.id);
  const bSel = validFiles(cSel).find((f) => f.kind === "bspot");
  assert.equal(bSel.packet.questions, 1);
  const selPages = bspotPages(cSel, bSel.id);
  assert.equal(selPages.length, 1);
  assert.match(selPages[0], /已知文法/);
  assert.equal(JSON.stringify(cSel).includes("构造 LL"), false);
  assert.equal(
    validFiles(cSel).filter((f) => /^(png|jpe?g|webp)$/.test(f.kind)).length,
    1,
  );
  assertNoSecrets(cSel, "选区课程");
  await sample.evaluate(() => getSelection().removeAllRanges());
  console.log("PASS selection end-to-end: only first question and its image");

  // Exercise a credential in the path separately so the normal URL assertions remain intact.
  await sample.goto(SAMPLE + "/work/token=DEMO_PATH_1?ticket=TICKET123");
  await sample.waitForFunction(() => [...document.images].every((img) => img.complete));
  popup = await collectPopup();
  assertNoSecrets(await popup.locator("body").innerText(), "路径采集预览");
  const [pathDownload] = await Promise.all([popup.waitForEvent("download"), popup.click("#save")]);
  assertNoSecrets(pathDownload.suggestedFilename(), "下载文件名");
  const pathPacket = JSON.parse(fs.readFileSync(await pathDownload.path(), "utf8"));
  assertNoSecrets(pathPacket, "路径采集包");
  assert.equal(pathPacket.url, SAMPLE);
  recv = await directSend(popup);
  assertNoSecrets(await recv.locator("#receive").innerText(), "路径直送预览");
  const pathMessage = await importReceived(recv, { name: "路径脱敏课程" });
  assert.match(pathMessage, /写入完成：新增 2 题/);
  const pathCourse = await getCourse((await listCourses()).find(c => c.name === "路径脱敏课程").id);
  assertNoSecrets(pathCourse, "路径直送入库");
  assert.equal(validFiles(pathCourse).find(f => f.kind === "bspot").packet.url, SAMPLE);
  await popup.close();
  await recv.close();

  // 9) 隐私收尾：日志、课程接口不含模拟敏感串
  for (const s of SENSITIVE)
    assert.equal(serverLog.includes(s), false, "服务日志不得包含 " + s);
  assertNoSecrets(await getCourse(courseA.id), "最终课程接口 A");
  assertNoSecrets(await getCourse(courseB.id), "最终课程接口 B");
  console.log("PASS no sensitive data in logs/course API");

  console.log(
    "PASS extension15: preview/cancel, privacy scope+cleaning, download+import, direct send, duplicates, reverse reimport, edited recount, service down retry, corrupt normal+direct, legacy compatibility",
  );
} finally {
  try {
    await browser?.close();
  } catch {}
  await stopServer().catch(() => {});
  sampleServer.close();
}
