import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  initProvider,
  configure,
  searchWeb,
  providerStatus,
  connection,
} from "../src/provider.js";
import { ask } from "../src/model.js";
import { searchCourse } from "../src/retrieval.js";
const key = "sk-" + "x".repeat(28);
const dir = () => mkdtempSync(join(tmpdir(), "radar-"));
const cloud = { provider: "deepseek", model: "deepseek-flash" };
test("密钥只进服务内存，重启不从偏好文件恢复，Ollama 不收到云密钥", async (t) => {
  const d = dir(),
    file = join(d, "missing");
  initProvider(d, file);
  const before = providerStatus();
  const state = configure({ ...cloud, key });
  assert.notEqual(before.epoch, state.epoch);
  assert.ok(!JSON.stringify(state).includes(key));
  assert.ok(!readFileSync(join(d, "provider.local"), "utf8").includes(key));
  let invoked = 0;
  t.mock.method(globalThis, "fetch", async (url, opt) => {
    const body = JSON.parse(opt.body);
    if (invoked++ === 0) {
      assert.equal(url, "https://api.deepseek.com/chat/completions");
      assert.equal(opt.headers.Authorization, "Bearer " + key);
      assert.equal(body.response_format.type, "json_object");
      return Response.json({
        choices: [{ message: { content: '{"ok":true}' } }],
      });
    }
    assert.equal(opt.headers.Authorization, undefined);
    assert.equal(url, "http://127.0.0.1:11485/api/chat");
    return Response.json({ message: { content: '{"ok":true}' } });
  });
  assert.ok((await ask("测试", "", {})).ok);
  initProvider(d, file);
  assert.notEqual(connection().key, key);
  configure({ provider: "ollama", model: "qwen", port: 11485 });
  assert.ok((await ask("测试", "", {})).ok);
  assert.throws(() =>
    configure({ provider: "ollama", model: "qwen", port: 80 }),
  );
  await assert.rejects(searchWeb("test"));
});
test("搜索只发送公开查询，过滤异常地址和附加内容", async (t) => {
  const d = dir(),
    file = join(d, "credential.local");
  writeFileSync(file, key);
  initProvider(d, file);
  configure({ ...cloud, key });
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    assert.equal(url, "https://api.deepseek.com/v1/tools/search");
    assert.deepEqual(JSON.parse(opts.body), { type: "text", query: "知识点" });
    return Response.json({
      results: [
        { title: "A", url: "javascript:alert(1)" },
        {
          title: "B",
          url: "https://example.org/",
          content: "unused",
          summary: "ok",
        },
      ],
    });
  });
  assert.deepEqual(await searchWeb("知识点"), [
    { title: "B", url: "https://example.org/", summary: "ok" },
  ]);
  configure({ provider: "off", forget: true });
  assert.ok(!providerStatus().ready);
  await assert.rejects(ask("test", "", {}));
});
test("课程索引原词优先，排除未校对、隔离、答案以及跨课缓存", () => {
  const c = {
    id: "a",
    version: 1,
    groups: [{}],
    files: [
      { id: "f", role: "教材", name: "教材.txt" },
      { id: "a", role: "答案", name: "答案.txt" },
    ],
    pages: [
      "知识点拓展和总结",
      "知识点拓展秘密",
      "知识点拓展未校对",
      "知识点拓展答案",
    ].map((text, id) => ({
      id,
      text,
      file: id === 3 ? "a" : "f",
      on: true,
      unverified: id === 2,
    })),
  };
  const find = () =>
    searchCourse(c, "知识点拓展", (s) => s.includes("秘密")).hits;
  assert.deepEqual(
    find().map((x) => x.id),
    [0],
  );
  assert.ok(find()[0].exact);
  c.pages[0].text = "另一份资料，与前面的内容无关。";
  assert.equal(find().length, 0);
  c.pages[0].text = "知识点拓展和总结";
  assert.equal(find().length, 1);
  c.version++;
  c.pages[0].on = false;
  assert.equal(find().length, 0);
  c.id = "b";
  c.pages[0].on = true;
  assert.equal(find().length, 1);
});
