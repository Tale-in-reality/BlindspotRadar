import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { chromium } from "playwright-core";
import { createCanvas } from "@napi-rs/canvas";
import { parseBspot, ingest, rebuild, bspotBlocks } from "../src/intake.js";

// ---------- helpers ----------
const b64 = (buf, type) => `data:image/${type};base64,${buf.toString("base64")}`;
function canvasImage(w, h, type, color = "#ddeeff") {
  const c = createCanvas(w, h);
  const g = c.getContext("2d");
  g.fillStyle = color;
  g.fillRect(0, 0, w, h);
  g.fillStyle = "#123456";
  g.fillRect(2, 2, Math.max(1, w - 4), Math.max(1, h - 4));
  return c.toBuffer(type === "jpeg" ? "image/jpeg" : "image/png");
}
const png = (w = 240, h = 120, color = "#ddeeff") => canvasImage(w, h, "png", color);
const jpeg = (w = 240, h = 120, color = "#ffeedd") => canvasImage(w, h, "jpeg", color);
function fakePng() {
  const b = Buffer.alloc(48);
  b.writeUInt32BE(0x89504e47, 0);
  b.write("IEND", 40);
  return b;
}
function fakeWebp() {
  const b = Buffer.alloc(40);
  b.write("RIFF", 0, "latin1");
  b.writeUInt32LE(32, 4);
  b.write("WEBP", 8, "latin1");
  b.write("VP8 ", 12, "latin1");
  return b;
}
let crcTable;
function crc32(buf) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[i] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++)
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function rawPng(width, height, { idat = true } = {}) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const parts = [
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
  ];
  if (idat) {
    const row = Buffer.alloc(1 + width * 3, 255);
    row[0] = 0;
    const rows = Array.from({ length: height }, () => row);
    parts.push(chunk("IDAT", zlib.deflateSync(Buffer.concat(rows), { level: 9 })));
  }
  parts.push(chunk("IEND", Buffer.alloc(0)));
  return Buffer.concat(parts);
}
function v2(over = {}) {
  return {
    format: "blindspotradar.bspot",
    version: 2,
    platform: "学习通",
    title: "测试资料",
    seq: 1,
    collectedAt: "2026-12-26T09:00:00.000Z",
    url: "https://mooc1.chaoxing.com/page",
    text: "题一",
    images: [],
    missing: 0,
    missingItems: [],
    questions: 1,
    ...over,
  };
}
const encode = (obj) => Buffer.from(JSON.stringify(obj));
const upload = (name, buf) => ({
  name,
  source: "本地",
  arrayBuffer: () => (Buffer.isBuffer(buf) ? buf : encode(buf)),
});
const newCourse = () => ({ files: [], scope: "", lessons: {}, groups: [] });
const validFiles = (c) => c.files.filter((f) => !f.duplicate && !f.failed);
const newDir = () => {
  fs.mkdirSync("work", { recursive: true });
  const dir = fs.mkdtempSync("work/bspot-");
  fs.mkdirSync(path.join(dir, "files"), { recursive: true });
  return dir;
};
function freePort() {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const port = s.address().port;
      s.close(() => resolve(port));
    });
  });
}
async function launchService(dir) {
  const port = await freePort();
  const child = spawn(process.execPath, ["src/server.js"], {
    windowsHide: true,
    env: { ...process.env, STUDY_TEST: "1", DEEPSEEK_API_KEY: "", AI_KEY: "", VISION_MODEL: "", AI_ENDPOINT: "", AI_MODEL: "", PORT: String(port), STUDY_DATA: dir },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  child.stdout.on("data", (d) => (log += d.toString()));
  child.stderr.on("data", (d) => (log += d.toString()));
  await once(child.stdout, "data");
  const url = "http://127.0.0.1:" + port;
  return {
    url,
    log: () => log,
    async get(p) {
      const r = await fetch(url + p);
      assert.ok(r.ok, "GET " + p + " -> " + r.status);
      return r.text();
    },
    async stop() {
      if (child.exitCode === null) {
        const exited = once(child, "exit");
        child.kill();
        await exited;
      }
    },
  };
}

// ---------- R1: strict image validation + atomic packet ingest ----------
const badImageCases = [
  ["伪 PNG", b64(fakePng(), "png")],
  [
    "截断 JPEG",
    b64(
      Buffer.concat([jpeg().subarray(0, 400), Buffer.from([0xff, 0xd9])]),
      "jpg",
    ),
  ],
  ["伪 WebP", b64(fakeWebp(), "webp")],
  ["超像素图", b64(rawPng(15000, 15000, { idat: false }), "png")],
];

for (const [label, badUrl] of badImageCases) {
  test(`R1 拒绝${label}且不留下任何部分写入`, async () => {
    const dir = newDir();
    const c = newCourse();
    await ingest(dir, c, [
      upload("基线.bspot", v2({ title: "基线", text: "基线题", images: [b64(png(), "png")], questions: 1 })),
    ]);
    rebuild(c);
    const before = {
      valid: validFiles(c).length,
      pages: c.pages.length,
      files: fs.readdirSync(path.join(dir, "files")).sort(),
      media: fs.existsSync(path.join(dir, "media"))
        ? fs.readdirSync(path.join(dir, "media")).sort()
        : [],
    };
    const bad = v2({
      seq: 2,
      title: "坏图",
      text: "坏图题",
      images: [badUrl],
      questions: 1,
    });
    await ingest(dir, c, [upload("坏图.bspot", bad)]);
    rebuild(c);
    assert.equal(c.files.filter((f) => f.kind === "bspot" && f.failed).length, 1, label);
    assert.equal(c.files.find((f) => f.failed).results.length, 0);
    assert.match(c.files.find((f) => f.failed).warnings.join("；"), /读取失败：/);
    assert.equal(validFiles(c).length, before.valid, label + " 有效文件数不变");
    assert.equal(c.pages.length, before.pages, label + " 有效页数不变");
    assert.deepEqual(fs.readdirSync(path.join(dir, "files")).sort(), before.files, label + " 原始文件不变");
    const mediaNow = fs.existsSync(path.join(dir, "media"))
      ? fs.readdirSync(path.join(dir, "media")).sort()
      : [];
    assert.deepEqual(mediaNow, before.media, label + " 媒体缓存不变");

    // 修复后重试成功，第二次重导新增 0
    const fixed = v2({
      seq: 3,
      title: "修复资料",
      text: "修复题",
      images: [b64(png(200, 100, "#eef2ff"), "png")],
      questions: 1,
    });
    await ingest(dir, c, [upload("修复.bspot", fixed)]);
    rebuild(c);
    assert.equal(validFiles(c).length, before.valid + 2, label + " 修复后新增题与图");
    assert.equal(c.pages.length, before.pages + 1, label + " 修复后新增 1 页");
    const afterFix = validFiles(c).length;
    const pagesFix = c.pages.length;
    await ingest(dir, c, [upload("修复-重复.bspot", fixed)]);
    rebuild(c);
    assert.equal(validFiles(c).length, afterFix, label + " 二次重导新增 0 文件");
    assert.equal(c.pages.length, pagesFix, label + " 二次重导新增 0 页");
  });
}

test("R1 第二张图损坏时第一张图也不入库", async () => {
  const dir = newDir();
  const c = newCourse();
  const bad = v2({
    text: "两图题",
    images: [b64(png(), "png"), b64(fakePng(), "png")],
    questions: 1,
  });
  await ingest(dir, c, [upload("第二张坏.bspot", bad)]);
  rebuild(c);
  const failed = c.files.find((f) => f.failed);
  assert.ok(failed);
  assert.match(failed.warnings.join("；"), /第 2 张图片/);
  assert.equal(validFiles(c).length, 0);
  assert.equal(c.pages.length, 0);
  assert.deepEqual(fs.readdirSync(path.join(dir, "files")), []);
});

test("R1 解码后处理失败（超长图媒体解析失败）整包回滚", async () => {
  const dir = newDir();
  const c = newCourse();
  const tall = rawPng(10, 80001);
  await ingest(dir, c, [
    upload("超长图.bspot", v2({ title: "超长图", text: "超长题", images: [b64(tall, "png")], questions: 1 })),
  ]);
  rebuild(c);
  const failed = c.files.find((f) => f.failed);
  assert.ok(failed);
  assert.match(failed.warnings.join("；"), /截图太长|读取失败/);
  assert.equal(validFiles(c).length, 0);
  assert.equal(c.pages.length, 0);
  assert.deepEqual(fs.readdirSync(path.join(dir, "files")), []);
  const mediaDir = path.join(dir, "media");
  const leftover = fs.existsSync(mediaDir) ? fs.readdirSync(mediaDir) : [];
  assert.deepEqual(leftover, [], "失败图片的媒体缓存应清理");
});

test("R1 同一批混合好坏包：好包仍正常入库", async () => {
  const dir = newDir();
  const c = newCourse();
  const good = v2({
    title: "好包",
    text: "好题",
    images: [b64(png(220, 90, "#dfffe0"), "png")],
    questions: 1,
  });
  const bad = v2({
    title: "坏包",
    text: "坏题",
    images: [b64(fakePng(), "png")],
    questions: 1,
  });
  await ingest(dir, c, [
    upload("坏包.bspot", bad),
    upload("好包.bspot", good),
  ]);
  rebuild(c);
  assert.equal(c.files.filter((f) => f.failed).length, 1);
  const okBspot = validFiles(c).find((f) => f.kind === "bspot");
  assert.ok(okBspot);
  assert.equal(okBspot.title, "好包");
  assert.equal(c.pages.filter((p) => p.file === okBspot.id).length, 1);
  assert.equal(validFiles(c).filter((f) => f.kind === "png").length, 1);
});

// ---------- R2: server-side canonical packet and privacy ----------
test("R2 服务端按白名单构建规范包，剔除 cookie/未知字段/查询串并写规范化文件", async () => {
  const dir = newDir();
  const c = newCourse();
  const raw = v2({
    title: "带凭据资料",
    text: "题一",
    url: "https://mooc1.chaoxing.com/page?ticket=DEMO&sign=X#frag",
    cookie: "TEST_COOKIE",
    extra: "SECRET_EXTRA",
  });
  const parsed = parseBspot(encode(raw));
  assert.equal(parsed.packet.url, "https://mooc1.chaoxing.com/page");
  assert.equal("cookie" in parsed.packet, false);
  assert.equal("extra" in parsed.packet, false);
  await ingest(dir, c, [upload("带凭据.bspot", raw)]);
  const meta = c.files.find((f) => f.kind === "bspot");
  assert.ok(meta && !meta.failed);
  assert.deepEqual(
    Object.keys(meta.packet).sort(),
    [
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
    ],
  );
  assert.equal(meta.packet.url, "https://mooc1.chaoxing.com/page");
  assert.equal(JSON.stringify(c).includes("TEST_COOKIE"), false);
  assert.equal(JSON.stringify(c).includes("SECRET_EXTRA"), false);
  assert.equal(JSON.stringify(c).includes("ticket=DEMO"), false);
  for (const f of fs.readdirSync(path.join(dir, "files"))) {
    const bytes = fs.readFileSync(path.join(dir, "files", f));
    assert.equal(bytes.includes("TEST_COOKIE"), false, "落盘文件不得保留 cookie");
    assert.equal(bytes.includes("ticket=DEMO"), false, "落盘文件不得保留查询串");
    assert.equal(bytes.includes("SECRET_EXTRA"), false, "落盘文件不得保留未知字段");
    assert.equal(bytes.includes("#frag"), false, "落盘文件不得保留片段");
  }
});

test("R2 校验失败的诊断不保留敏感字段内容", async () => {
  const dir = newDir();
  const c = newCourse();
  const raw = v2({
    platform: "未知平台",
    cookie: "TEST_COOKIE",
    url: "https://mooc1.chaoxing.com/page?ticket=DEMO",
  });
  await ingest(dir, c, [upload("坏平台.bspot", raw)]);
  const failed = c.files.find((f) => f.failed);
  assert.ok(failed);
  const all = JSON.stringify(failed);
  assert.equal(all.includes("TEST_COOKIE"), false);
  assert.equal(all.includes("ticket=DEMO"), false);
  assert.equal(all.includes("未知平台"), false);
  assert.deepEqual(fs.readdirSync(path.join(dir, "files")), []);
});

let browser;
before(async () => {
  browser = await chromium.launch({ channel: "msedge" });
});
after(async () => {
  await browser?.close();
});
async function collectOn(html) {
  const p = await browser.newPage();
  await p.setContent(html);
  await p.addScriptTag({ path: "extension/collect.js" });
  const result = await p.evaluate(() => visibleMaterial("学习通"));
  await p.close();
  return result;
}

test("R2 有选区时文字与图片同范围：两题两图只选题一，不扩到题二，标题不带走学号", async () => {
  const p = await browser.newPage();
  try {
    await p.setContent(
      '<title>练习 - 学号 12345678</title>' +
        '<div class="mark_item"><span>题一</span><canvas width="120" height="80"></canvas></div>' +
        '<div class="mark_item">题二<canvas width="150" height="80"></canvas></div>',
    );
    await p.addScriptTag({ path: "extension/collect.js" });
    const a = await p.evaluate(async () => {
      const r = document.createRange();
      r.selectNodeContents(document.querySelector("span"));
      getSelection().removeAllRanges();
      getSelection().addRange(r);
      return visibleMaterial("学习通");
    });
    assert.match(a.text, /题一/);
    assert.ok(!a.text.includes("题二"));
    assert.equal(a.images.length, 1, "只应带第 1 题所在题块的图");
    assert.equal(a.title, "练习");
    assert.ok(!JSON.stringify(a).includes("12345678"));
    assert.ok(a.privacyRemoved >= 1);
  } finally {
    await p.close();
  }
});

test("R2 无匹配题块且无选区时不自动采集 main/body，返回明确提示", async () => {
  const res = await collectOn(
    "<main>姓名：测试甲 学号：12345678\n<nav>菜单</nav><div>题一</div></main>",
  );
  assert.equal(res.text, "");
  assert.equal(res.images.length, 0);
  assert.match(res.blocked || "", /题块|选中|截图/);
  const all = JSON.stringify(res);
  assert.equal(all.includes("测试甲"), false);
  assert.equal(all.includes("12345678"), false);
  assert.equal(all.includes("菜单"), false);
  assert.equal(all.includes("题一"), false);
});

test("R2 题块内身份栏与凭据行被清理，题内正常数字与术语保留", async () => {
  const res = await collectOn(
    '<title>课程练习</title><div class="mark_item">' +
      "<div>姓名：测试甲 学号：12345678</div>" +
      "<div>cookie: DEMO_COOKIE</div>" +
      "<p>1. 12345678 是 8 位数，学号字段为 8 位编号。</p></div>",
  );
  assert.match(res.text, /1\. 12345678 是 8 位数/);
  assert.match(res.text, /学号字段/);
  assert.ok(!res.text.includes("测试甲"));
  assert.ok(!res.text.includes("学号：12345678"));
  assert.ok(!res.text.includes("DEMO_COOKIE"));
  assert.equal(res.title, "课程练习");
});

test("R2 选区不在题块内时只取选区内图，不扩大整页", async () => {
  const p = await browser.newPage();
  try {
    await p.setContent(
      '<main><p id="pick">选中片段</p><p>其他文字</p><canvas id="pic" width="120" height="80"></canvas></main>',
    );
    await p.addScriptTag({ path: "extension/collect.js" });
    const r = await p.evaluate(async () => {
      const range = document.createRange();
      range.selectNodeContents(document.getElementById("pick"));
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      return visibleMaterial("学习通");
    });
    assert.equal(r.text.trim(), "选中片段");
    assert.equal(r.images.length, 0);
    assert.match((r.missingItems || []).join("；"), /选区/);
  } finally {
    await p.close();
  }
});

// ---------- R3: v1/v2 contract ----------
test("R3 v2 必填字段缺失逐一拒绝", () => {
  const required = [
    "format",
    "version",
    "platform",
    "title",
    "seq",
    "collectedAt",
    "text",
    "images",
    "missing",
    "missingItems",
    "questions",
  ];
  for (const key of required) {
    const p = v2();
    delete p[key];
    assert.throws(
      () => parseBspot(encode(p)),
      /采集包|缺少|无效|格式|版本|标题|正文|图片|序号|时间|缺失|题数/,
      "缺少 " + key + " 应拒绝",
    );
  }
  // 旧包兼容：无 version 且无 v2 必填字段
  const legacy = parseBspot(
    encode({ platform: "雨课堂", title: "旧包", text: "旧题一\n\n旧题二", images: [], missing: 1 }),
  );
  assert.equal(legacy.packet.version, 1);
  assert.equal(legacy.packet.questions, 2);
  assert.equal(legacy.packet.missing, 1);
  assert.equal(legacy.packet.missingItems.length, 0);
});

test("R3 v2 字段类型、取值与题数一致性校验", () => {
  const bad = [
    v2({ format: "other" }),
    v2({ format: undefined }),
    v2({ platform: "其他" }),
    v2({ platform: 1 }),
    v2({ title: 123 }),
    v2({ title: "标".repeat(181) }),
    v2({ seq: 0 }),
    v2({ seq: -1 }),
    v2({ seq: 1.5 }),
    v2({ seq: "1" }),
    v2({ seq: 9007199254740992 }),
    v2({ collectedAt: "not-a-date" }),
    v2({ collectedAt: 123 }),
    v2({ text: "" }),
    v2({ text: "   " }),
    v2({ text: 123 }),
    v2({ images: "x" }),
    v2({ images: [1] }),
    v2({ missing: -1 }),
    v2({ missing: 1.5 }),
    v2({ missing: "0" }),
    v2({ missing: 1, missingItems: [] }),
    v2({ missingItems: "x" }),
    v2({ missingItems: [1] }),
    v2({ questions: 999 }),
    v2({ questions: 0 }),
    v2({ questions: "1" }),
    v2({ url: 123 }),
  ];
  for (const p of bad) {
    assert.throws(
      () => parseBspot(encode(p)),
      Error,
      "应拒绝 " + JSON.stringify(p).slice(0, 120),
    );
  }
  // 明示允许为空：title、missingItems、images 可为空；题数需匹配分块
  const ok = parseBspot(encode(v2({ title: "", text: "题一\n\n题二", questions: 2 })));
  assert.equal(ok.packet.title, "");
  assert.equal(ok.packet.questions, 2);
  assert.equal(ok.packet.missingItems.length, 0);
  // 题数矛盾：正文两题声明 1 题
  assert.throws(() => parseBspot(encode(v2({ text: "题一\n\n题二", questions: 1 }))), /题数/);
  // 显式 version 1 不按旧包兼容放行
  assert.throws(() => parseBspot(encode({ ...v2(), version: 1 })), /版本/);
  // 不支持的版本
  assert.throws(() => parseBspot(encode(v2({ version: 99 }))), /版本/);
  // 合法旧包仍可导入，未知字段被剔除，非法旧包拒绝
  const legacyRaw = { platform: "学习通", title: "旧", text: "旧题", images: [], missing: 0, cookie: "LEGACY_COOKIE", url: "https://x.test/a?ticket=1" };
  const legacy = parseBspot(encode(legacyRaw));
  assert.equal(legacy.packet.version, 1);
  assert.equal("cookie" in legacy.packet, false);
  assert.equal(legacy.packet.url, undefined);
  assert.equal(JSON.stringify(legacy.packet).includes("LEGACY_COOKIE"), false);
  assert.throws(() => parseBspot(encode({ platform: "学习通", text: "" })), /正文/);
});

test("R3 真实扩展按钮生成字段完整、编辑后题数一致（下载与入库一致）", async () => {
  // 对 bspot 契约做端到端检查在 tests/extension15.js；此处验证同类分块在服务端一致
  const blocks = bspotBlocks("新题一\n\n新题二\n\n新题三");
  const p = v2({ text: blocks.join("\n\n"), questions: blocks.length });
  assert.equal(parseBspot(encode(p)).packet.questions, 3);
  assert.throws(
    () => parseBspot(encode({ ...p, questions: blocks.length + 1 })),
    /题数/,
  );
});

// ---------- R2.1: server-side sanitizing of allowed fields ----------
const r21Cases = [
  ["分行学号", { text: "题一\n学号：\n98765432" }, "98765432"],
  ["单字姓名", { text: "题一\n姓名：李" }, "姓名：李"],
  ["标题凭据", { title: "作业 Authorization: Bearer DEMO_TITLE_1" }, "DEMO_TITLE_1"],
  ["缺失说明凭据", { missing: 1, missingItems: ["Authorization: Bearer DEMO_NOTE_1"] }, "DEMO_NOTE_1"],
  ["地址路径凭据", { url: "https://mooc1.chaoxing.com/work/token=DEMO_PATH_1?ticket=DEMO_QUERY" }, "DEMO_PATH_1"],
];
for (const [label, fields, secret] of r21Cases) {
  test("R2.1 " + label + "不进入规范包", () => {
    const result = parseBspot(encode(v2(fields)));
    assert.equal(result.canonicalBytes.includes(secret), false);
    assert.equal(JSON.stringify(result.packet).includes(secret), false);
    assert.deepEqual(result.blocks, ["题一"]);
    if (fields.url) assert.equal(result.packet.url, "https://mooc1.chaoxing.com");
  });
}
test("R2.1 分行身份、凭据与正常题干的边界", () => {
  const safe = "题一\n98765432 是 8 位数\n学号字段\n-3 + 2\n|x|";
  const url = "https://mooc1.chaoxing.com/work/page?ticket=DEMO_QUERY";
  const result = parseBspot(encode(v2({ text: safe, url })));
  assert.equal(result.packet.text, safe);
  assert.equal(result.packet.url, "https://mooc1.chaoxing.com/work/page");
  for (const text of ["题一\n学号：\n\n98765432", "题一\n姓名：\n解题步骤如下", "题一\n学号：\n98765432 是 8 位数"]) {
    assert.throws(() => parseBspot(encode(v2({ text, questions: text.includes("\n\n") ? 2 : 1 }))), /个人信息|凭据|题数/);
  }
  const legacy = parseBspot(encode({platform:"学习通",text:"题一\n学号：\n98765432\n姓名：李",title:"作业 Authorization: Bearer DEMO_TITLE_1"}));
  assert.deepEqual(legacy.blocks, ["题一"]);
  assert.equal(legacy.canonicalBytes.includes("DEMO_TITLE_1"), false);
});
test("R2.1 直接文件上传：服务端清理正文/标题/缺失说明/地址/文件名，各出口、磁盘、日志不含原值（含重启）", async () => {
  const dir = newDir();
  let svc = await launchService(dir);
  try {
    const packet = v2({
      title: "复验 学号 12345678 Authorization: Bearer DEMO_TITLE_1",
      text: "题一\n学号：\n98765432\n姓名：李\ncookie: DEMO_BODY_123",
      missing: 1,
      missingItems: ["Authorization: Bearer DEMO_NOTE_1"],
      url: "https://mooc1.chaoxing.com/work/token=DEMO_PATH_1?ticket=DEMO_QUERY",
      cookie: "DEMO_EXTRA",
      questions: 1,
    });
    const form = new FormData();
    form.set("name", "隔离复验");
    form.set("files", new Blob([encode(packet)]), "case-学号-98765432.bspot");
    const r = await fetch(svc.url + "/api/upload", { method: "POST", body: form });
    assert.equal(r.status, 200);
    const c = await r.json();
    const effective = c.files.filter((f) => !f.failed && !f.duplicate);
    assert.equal(effective.length, 1, "清理策略后保留 1 份有效资料");
    const meta = effective[0];
    assert.equal(meta.packet.title, "复验");
    assert.equal(meta.packet.text, "题一");
    assert.equal(meta.packet.questions, 1);
    assert.equal(meta.packet.missing, 1);
    assert.equal(meta.packet.missingItems.length, 1);
    assert.equal(meta.name.includes("98765432"), false);
    const secrets = [
      "姓名：李",
      "DEMO_TITLE_1",
      "DEMO_PATH_1",
      "98765432",
      "DEMO_BODY_123",
      "DEMO_NOTE_123",
      "DEMO_QUERY",
      "DEMO_EXTRA",
      "12345678",
    ];
    const pages = c.pages.filter((p) => p.file === meta.id).map((p) => p.text);
    assert.deepEqual(pages, ["题一"]);
    const rawDisk = fs
      .readdirSync(path.join(dir, "files"))
      .map((f) => fs.readFileSync(path.join(dir, "files", f)).toString("utf8"))
      .join("\n");
    const outputs = [
      ["api/course", JSON.stringify(c)],
      ["api/course fresh", await svc.get("/api/course?id=" + c.id)],
      [
        "api/file",
        await svc.get("/api/file?course=" + c.id + "&id=" + meta.id),
      ],
      ["disk", rawDisk],
      ["logs", svc.log()],
    ];
    const beforeRestartFiles = fs.readdirSync(path.join(dir, "files")).sort();
    for (const [where, str] of outputs)
      for (const s of secrets)
        assert.equal(str.includes(s), false, where + " 不得包含 " + s);
    await svc.stop();
    svc = await launchService(dir);
    const afterCourse = await svc.get("/api/course?id=" + c.id);
    const afterFile = await svc.get("/api/file?course=" + c.id + "&id=" + meta.id);
    for (const [where, str] of [
      ["restart course", afterCourse],
      ["restart file", afterFile],
      ["restart logs", svc.log()],
    ])
      for (const s of secrets)
        assert.equal(str.includes(s), false, where + " 不得包含 " + s);
    assert.deepEqual(
      fs.readdirSync(path.join(dir, "files")).sort(),
      beforeRestartFiles,
      "重启前后文件目录不变",
    );
    // 同一包再次上传不新增有效资料
    const form2 = new FormData();
    form2.set("name", "隔离复验");
    form2.set("course", c.id);
    form2.set("version", String(c.version));
    form2.set("files", new Blob([encode(packet)]), "case.bspot");
    const r2 = await fetch(svc.url + "/api/upload", { method: "POST", body: form2 });
    assert.equal(r2.status, 200);
    const c3 = await r2.json();
    assert.equal(
      c3.files.filter((f) => !f.failed && !f.duplicate).length,
      1,
      "重复上传新增 0 份有效资料",
    );
  } finally {
    await svc.stop();
  }
});

test("R2.1 无法可靠清理的混合行与清理后丢块整包拒绝，不回显原值；旧包同样处理；普通数字与术语不误删", async () => {
  // 混合行（题干与身份字段同行）
  let dir = newDir(),
    c = newCourse();
  await ingest(dir, c, [
    upload(
      "mixed.bspot",
      v2({ text: "题一\n计算 学号：98765432 的值", questions: 1 }),
    ),
  ]);
  let failed = c.files.find((f) => f.failed);
  assert.ok(failed);
  assert.match(failed.warnings.join("；"), /个人信息|凭据|正文/);
  assert.equal(failed.warnings.join("；").includes("98765432"), false);
  assert.equal(validFiles(c).length, 0);
  rebuild(c);
  assert.equal(c.pages.length, 0);

  // 清理后整块消失，题数变化
  dir = newDir();
  c = newCourse();
  await ingest(dir, c, [
    upload("drop.bspot", v2({ text: "题一\n\n学号：98765432", questions: 2 })),
  ]);
  failed = c.files.find((f) => f.failed);
  assert.ok(failed);
  assert.match(failed.warnings.join("；"), /题数|个人信息|清理/);
  assert.equal(failed.warnings.join("；").includes("98765432"), false);
  assert.equal(validFiles(c).length, 0);

  // 旧版无版本包同样清理
  dir = newDir();
  c = newCourse();
  await ingest(dir, c, [
    upload("old.bspot", {
      platform: "雨课堂",
      title: "旧 - 学号 654321",
      text: "旧题一\n学号：98765432",
      images: [],
      missing: 0,
    }),
  ]);
  const ok = validFiles(c);
  assert.equal(ok.length, 1);
  assert.equal(ok[0].packet.title, "旧");
  assert.equal(ok[0].packet.text, "旧题一");
  assert.equal(ok[0].packet.questions, 1);
  assert.equal(JSON.stringify(c).includes("98765432"), false);
  assert.equal(JSON.stringify(c).includes("654321"), false);

  // 普通数字和术语“学号字段”不误删
  dir = newDir();
  c = newCourse();
  const keptText = "1. 98765432 是 8 位数，学号字段为 8 位编号。";
  await ingest(dir, c, [upload("keep.bspot", v2({ text: keptText, questions: 1 }))]);
  const p = validFiles(c)[0].packet;
  assert.equal(p.text, keptText);
});

test("R2.1 预设文本清理策略下缺失说明保留占位且不泄漏原值", () => {
  const parsed = parseBspot(
    encode(
      v2({
        text: "题一",
        missing: 1,
        missingItems: ["获取失败 token=DEMO_NOTE_123"],
      }),
    ),
  );
  assert.equal(parsed.packet.missing, 1);
  assert.equal(parsed.packet.missingItems.length, 1);
  assert.equal(JSON.stringify(parsed.packet).includes("DEMO_NOTE_123"), false);
  assert.match(parsed.packet.missingItems[0], /获取失败|已清理/);
});

// ---------- R2.2: preserve math/options; selection visibility rules ----------
test("R2.2 服务端正文保留 -3 + 2、|x|、-1、A → a|b、ε、∅ 与选项", () => {
  const text =
    "计算下列数值\n-3 + 2\n|x|\n-1\nA → a|b\nε ∅\nA. -1\nB. |x|";
  const parsed = parseBspot(encode(v2({ text, questions: 1 })));
  assert.equal(parsed.packet.text, text);
  assert.deepEqual(parsed.blocks, [text]);
});

test("R2.2 正文采集保留负号、绝对值、箭头、空串、空集与原始选项", async () => {
  const res = await collectOn(
    '<div class="mark_item"><div>计算下列数值</div><div>-3 + 2</div><div>|x|</div><div>-1</div><div>A → a|b</div><div>ε ∅</div><p>A. -1</p><p>B. |x|</p></div>',
  );
  const lines = res.text.split("\n");
  for (const s of [
    "计算下列数值",
    "-3 + 2",
    "|x|",
    "-1",
    "A → a|b",
    "ε ∅",
    "A. -1",
    "B. |x|",
  ])
    assert.ok(lines.includes(s), "应保留行 " + s + "，实际 " + JSON.stringify(res.text));
});

test("R2.2 选区遍历跳过导航/aria-hidden/隐藏子树，同文导航不误删题干", async () => {
  const p = await browser.newPage();
  try {
    await p.setContent(
      '<div class="mark_item"><nav>题一 菜单</nav><span>题一</span>' +
        '<span aria-hidden="true">隐藏备注</span>' +
        '<div style="display:none">隐藏样式</div>' +
        "<div>-3 + 2</div><div>题二</div></div>",
    );
    await p.addScriptTag({ path: "extension/collect.js" });
    const r = await p.evaluate(() => {
      getSelection().selectAllChildren(document.querySelector(".mark_item"));
      return visibleMaterial("学习通");
    });
    assert.ok(r.text.includes("题一"));
    assert.ok(r.text.includes("题二"));
    assert.ok(r.text.includes("-3 + 2"));
    assert.equal(r.text.includes("菜单"), false);
    assert.equal(r.text.includes("隐藏备注"), false);
    assert.equal(r.text.includes("隐藏样式"), false);
    assert.equal(
      (r.text.match(/题一/g) || []).length,
      1,
      "导航中相同文字被跳过，题干保留一次",
    );
  } finally {
    await p.close();
  }
});

test("R2.2 嵌套节点选区保留公式与选项，不扩到选区外", async () => {
  const p = await browser.newPage();
  try {
    await p.setContent(
      '<div class="mark_item"><section><div><span>-3 + 2</span><em>|x|</em>' +
        "</div><p>ε ∅</p></section></div>" +
        '<div class="mark_item">选区外题目</div>',
    );
    await p.addScriptTag({ path: "extension/collect.js" });
    const r = await p.evaluate(() => {
      getSelection().selectAllChildren(document.querySelector(".mark_item"));
      return visibleMaterial("学习通");
    });
    assert.ok(r.text.includes("-3 + 2"));
    assert.ok(r.text.includes("|x|"));
    assert.ok(r.text.includes("ε ∅"));
    assert.equal(r.text.includes("选区外题目"), false);
  } finally {
    await p.close();
  }
});

test("R2.2 隐藏图、导航内图与 aria-hidden 图不采集", async () => {
  const p = await browser.newPage();
  try {
    await p.setContent(
      '<div class="mark_item"><nav><canvas width="120" height="80"></canvas></nav>' +
        '<canvas width="120" height="80"></canvas>' +
        '<canvas width="120" height="80" hidden></canvas>' +
        '<canvas width="120" height="80" style="display:none"></canvas>' +
        '<span aria-hidden="true"><canvas width="120" height="80"></canvas></span>题一</div>',
    );
    await p.addScriptTag({ path: "extension/collect.js" });
    const r = await p.evaluate(() => visibleMaterial("学习通"));
    assert.equal(r.images.length, 1);
  } finally {
    await p.close();
  }
});

// ---------- R3.1: strict collectedAt ----------
test("R3.1 采集时间严格校验：日历、闰年、时区与偏移", () => {
  const rejectDates = [
    "2026-02-30T00:00:00.000Z",
    "0",
    "2026-02-29T00:00:00.000Z",
    "1900-02-29T00:00:00.000Z",
    "2026-04-31T00:00:00.000Z",
    "2026-12-26T24:00:00.000Z",
    "2026-12-26T09:60:00.000Z",
    "2026-12-26T09:00:60.000Z",
    "2026-12-26T09:00:00.000",
    "2026-12-26",
    "2026-12-26T09:00:00.000+25:00",
    "2026-12-26T09:00:00.000+24:00",
    "",
  ];
  for (const d of rejectDates)
    assert.throws(
      () => parseBspot(encode(v2({ collectedAt: d }))),
      /采集时间/,
      "应拒绝 " + JSON.stringify(d),
    );
  const kept = parseBspot(
    encode(v2({ collectedAt: "2026-12-26T09:00:00.000Z" })),
  );
  assert.equal(kept.packet.collectedAt, "2026-12-26T09:00:00.000Z");
  assert.equal(
    parseBspot(encode(v2({ collectedAt: "2024-02-29T23:59:59.999Z" }))).packet
      .collectedAt,
    "2024-02-29T23:59:59.999Z",
  );
  assert.ok(
    parseBspot(encode(v2({ collectedAt: "2000-02-29T00:00:00.000Z" }))).packet
      .collectedAt.startsWith("2000-02-29"),
  );
  // 合法 UTC（无毫秒）与带偏移时间标准化为 UTC，不改变日期本身
  assert.equal(
    parseBspot(encode(v2({ collectedAt: "2026-12-26T09:00:00Z" }))).packet
      .collectedAt,
    "2026-12-26T09:00:00.000Z",
  );
  assert.equal(
    parseBspot(encode(v2({ collectedAt: "2026-12-26T17:00:00+08:00" }))).packet
      .collectedAt,
    "2026-12-26T09:00:00.000Z",
  );
  assert.equal(
    parseBspot(encode(v2({ collectedAt: "2026-12-25T23:00:00-10:00" }))).packet
      .collectedAt,
    "2026-12-26T09:00:00.000Z",
  );
});

test("R3.1 坏采集时间整包拒绝，不产生有效题目且诊断指向采集时间", async () => {
  const dir = newDir();
  const c = newCourse();
  await ingest(dir, c, [
    upload(
      "bad-date.bspot",
      v2({ collectedAt: "2026-02-30T00:00:00.000Z" }),
    ),
  ]);
  const failed = c.files.find((f) => f.failed);
  assert.ok(failed);
  assert.match(failed.warnings.join("；"), /采集时间/);
  assert.equal(failed.warnings.join("；").includes("2026-02-30"), false);
  assert.equal(validFiles(c).length, 0);
  rebuild(c);
  assert.equal(c.pages.length, 0);
  assert.deepEqual(fs.readdirSync(path.join(dir, "files")), []);
});
