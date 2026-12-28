import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { initProvider, configure, searchWeb } from "../src/provider.js";
import { usage } from "../src/meter.js";
import { ask } from "../src/model.js";
const cloud = {
  provider: "deepseek",
  model: "deepseek-flash",
  key: "sk-" + "x".repeat(24),
};
function setup(t, request) {
  const dir = mkdtempSync(join(tmpdir(), "recovery-"));
  initProvider(dir, "");
  configure(cloud);
  const mock = t.mock.method(globalThis, "fetch", request);
  return { dir, count: () => mock.mock.callCount() };
}
const ok = () =>
  Response.json({
    choices: [{ message: { content: '{"ok":true}' } }],
    usage: { prompt_tokens: 10, completion_tokens: 20 },
  });
const model = () => ask("自主复习", "仅本次输入", {}, 300);
const web = () => searchWeb("测试");
for (const task of [model, web]) {
  for (const [status, error] of [
    [429, /限流/],
    [402, /余额/],
    [401, /密钥/],
  ]) {
    test(
      task.name + " " + status + " 不自动重发，明确拒绝释放预留，手动重试一次",
      async (t) => {
        let rejected = true;
        const { count } = setup(t, async () =>
          rejected
            ? new Response("secret", { status })
            : task === model
              ? ok()
              : Response.json({ results: [] }),
        );
        await assert.rejects(task(), error);
        assert.equal(count(), 1);
        assert.equal(usage().reserved, 0);
        assert.equal(usage().cost, 0);
        rejected = false;
        await task();
        assert.equal(count(), 2);
        assert.equal(usage().calls + usage().searches, 1);
      },
    );
  }
  test(task.name + " 连接前失败无需占用预留，不暴露底层错误内容", async (t) => {
    setup(t, async () => {
      throw new TypeError("secret", { cause: { code: "ECONNREFUSED" } });
    });
    await assert.rejects(
      task(),
      (e) => !e.message.includes("secret") && e.message.includes("连接"),
    );
    assert.equal(usage().reserved, 0);
  });
  test(
    task.name + " 请求超时不自动补发或丢掉不确定预留，重启可恢复",
    async (t) => {
      const { dir, count } = setup(t, async () => {
        throw new DOMException("secret", "TimeoutError");
      });
      await assert.rejects(task(), /超时.*预留/);
      const held = usage().reserved;
      assert.ok(held > 0);
      initProvider(dir, "");
      configure({ ...cloud, cap: held });
      assert.equal(usage().reserved, held);
      await assert.rejects(task(), /预算不足/);
      assert.equal(count(), 1);
    },
  );
  test(task.name + " 切换后旧结果不生效，已耗用量仍记账", async (t) => {
    const { count } = setup(t, async () => {
      configure({ provider: "off", forget: true });
      return task === model ? ok() : Response.json({ results: [] });
    });
    await assert.rejects(task(), /切换/);
    assert.equal(usage().calls + usage().searches, 1);
    assert.equal(count(), 1);
  });
}
test("重复提交中的相同请求共享一次调用，结束后不长期缓存资料", async (t) => {
  const { count, dir } = setup(t, ok);
  assert.deepEqual(await Promise.all([model(), model()]), [
    { ok: true },
    { ok: true },
  ]);
  assert.equal(count(), 1);
  assert.equal(usage().calls, 1);
  assert.equal(usage().output, 20);
  await model();
  assert.equal(count(), 2);
  assert.doesNotMatch(
    readFileSync(join(dir, "meter.local"), "utf8"),
    /仅本次输入/,
  );
});
test("中途断流保留预算，完整但格式错误的响应不直接用于学习", async (t) => {
  let broken = true;
  setup(t, async () =>
    broken
      ? new Response(
          new ReadableStream({
            start(c) {
              c.error(new TypeError("secret"));
            },
          }),
        )
      : Response.json({}),
  );
  await assert.rejects(model(), /中断.*预留/);
  const held = usage().reserved;
  assert.ok(held > 0);
  broken = false;
  await assert.rejects(model(), /无效/);
  assert.equal(usage().calls, 1);
  assert.equal(usage().reserved, held);
});
test("本机模型离线不会自动切换云端或产生预留", async (t) => {
  const urls = [];
  setup(t, async (url) => {
    urls.push(url);
    throw new TypeError("secret");
  });
  configure({ provider: "ollama", port: 11434, model: "demo" });
  await assert.rejects(model(), /本机/);
  assert.deepEqual(urls, ["http://127.0.0.1:11434/api/chat"]);
  assert.equal(usage().reserved, 0);
});
