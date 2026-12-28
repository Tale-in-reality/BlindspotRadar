import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { syllabus, writeSection } from "../src/reader.js";
import { configure, initProvider } from "../src/provider.js";
import { usage } from "../src/meter.js";

const lesson = Object.fromEntries(
  ["goal", "basics", "steps", "example", "pitfall", "recall"].map((k) => [
    k,
    "演示讲解",
  ]),
);
const reply = (data) => ({
  choices: [{ message: { content: JSON.stringify(data) } }],
});
const temp = (t) => {
  const dir = mkdtempSync(join(tmpdir(), "radar-recovery-"));
  t?.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const listen = async (server) => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
};

test(
  "独立 HTTP 服务限流、断连、双窗口和 SQLite 跨进程恢复",
  { timeout: 30000 },
  async (t) => {
    const dir = temp(),
      prompts = [];
    const ready = Promise.withResolvers(),
      release = Promise.withResolvers();
    let mode = "wait";
    const model = createServer(async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const content = JSON.parse(Buffer.concat(chunks)).messages[1].content;
      prompts.push(content);
      if (mode === "wait") {
        ready.resolve();
        await release.promise;
      }
      if (mode === "429") {
        res.writeHead(429);
        return res.end();
      }
      if (mode === "drop") return req.socket.destroy();
      res.end(
        JSON.stringify(
          reply(
            content.startsWith("{")
              ? lesson
              : { quote: content.slice(-16), summary: "本块要点" },
          ),
        ),
      );
    });
    const endpoint = "http://127.0.0.1:" + (await listen(model)) + "/model";
    const probe = createServer(),
      port = await listen(probe);
    await new Promise((done) => probe.close(done));
    const base = "http://127.0.0.1:" + port + "/api/";
    let child;
    const stop = async () => {
      if (child?.exitCode === null && !child.signalCode) {
        const stopped = once(child, "exit");
        child.kill();
        await stopped;
      }
    };
    t.after(async () => {
      release.resolve();
      await stop();
      model.closeAllConnections();
      model.close();
      rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    });
    const start = async () => {
      child = spawn(process.execPath, [resolve("src/server.js")], {
        cwd: dir,
        windowsHide: true,
        stdio: ["ignore", "pipe", "inherit"],
        env: {
          ...process.env,
          PORT: String(port),
          STUDY_DATA: dir,
          AI_ENDPOINT: endpoint,
          AI_KEY: "",
          AI_MODEL: "fixture",
          DEEPSEEK_API_KEY: "",
        },
      });
      await once(child.stdout, "data");
    };
    await start();
    const form = new FormData();
    form.set("name", "断点测试");
    form.append(
      "files",
      new Blob([
        "第1章 首段概念。" +
          "基准模型中的条件与边界。".repeat(230) +
          "末段不可遗漏。",
      ]),
      "教材.txt",
    );
    let c = await (
      await fetch(base + "upload", { method: "POST", body: form })
    ).json();
    assert.ok(c.id, c.error);
    const post = async (params, epoch) =>
      (
        await fetch(base + "action", {
          method: "POST",
          headers: epoch ? { "X-Provider": epoch } : {},
          body: JSON.stringify({ course: c.id, version: c.version, ...params }),
        })
      ).json();
    c = await post({ action: "confirm", ids: c.pages.map((p) => p.id) });
    const section = () => c.syllabus.chapters[0].sections[0];
    assert.equal(section().chunks, 2);
    const part = (deep = true, epoch) =>
      post({ action: "writeSection", key: section().key, deep }, epoch);
    const first = part();
    await ready.promise;
    assert.match((await part()).error, /正在编写/);
    release.resolve();
    c = await first;
    assert.equal(section().done, 1);
    assert.equal(prompts.length, 1);
    mode = "429";
    assert.match((await part()).error, /限流/);
    mode = "drop";
    assert.match((await part()).error, /保留|中断/);
    const list = async () =>
      (await (await fetch(base + "list")).json()).provider;
    const prev = (await list()).epoch;
    await stop();
    await start();
    c = await (await fetch(base + "course?id=" + c.id)).json();
    assert.equal(section().done, 1);
    assert.match((await part(true, prev)).error, /切换/);
    assert.equal(prompts.length, 3);
    mode = "ok";
    c = await part(false);
    assert.ok(section().lesson);
    assert.equal(section().done, 1, "速读不能清除精读进度");
    c = await part();
    assert.equal(section().done, 2);
    assert.equal(prompts[1], prompts[2]);
    assert.equal(prompts[1], prompts[4]);
    assert.match(prompts[4], /末段不可遗漏/);
    c = await part();
    assert.ok(section().lesson.deep);
    assert.equal(section().citations.length, 2);
    assert.match(section().citations[1].quote, /末段不可遗漏/);
    c = await part();
    assert.equal(prompts.length, 6);
  },
);

test("内置云端拒绝和未知扣费分开记录，未核引不存进度", async (t) => {
  const dir = temp(t);
  initProvider(dir, join(dir, "none"));
  configure({
    provider: "deepseek",
    model: "deepseek-flash",
    key: "sk-" + "x".repeat(20),
  });
  const c = {
    groups: [{}],
    lessons: {},
    files: [{ id: "f", role: "教材", name: "书" }],
    pages: [
      {
        id: 0,
        file: "f",
        on: true,
        ch: 1,
        text: "原文术语与前置知识。".repeat(280),
      },
    ],
  };
  const visible = () => false;
  const section = () => syllabus(c, visible).chapters[0].sections[0];
  const step = () => writeSection(c, section().key, visible, true);
  let mode = "busy";
  t.mock.method(globalThis, "fetch", async () => {
    if (mode === "busy") return new Response(null, { status: 429 });
    if (mode === "offline") throw new TypeError("offline");
    return Response.json(reply({ summary: "概要", quote: "伪造引文不可定位" }));
  });
  await assert.rejects(step(), /限流/);
  assert.equal(usage().reserved, 0);
  mode = "offline";
  await assert.rejects(step());
  assert.ok(usage().reserved > 0);
  mode = "bad";
  await assert.rejects(step(), /引文/);
  assert.equal(section().done, 0);
});
