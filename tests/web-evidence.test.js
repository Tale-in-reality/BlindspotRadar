import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rankSources, webStudy } from "../src/web-study.js";
import { sourceTime, disagreement } from "../src/source-check.js";
import { configure, initProvider } from "../src/provider.js";

const row = (site, content, date = null) => ({
  title: "实验课程",
  url: "https://" + site + "/class",
  content,
  summary: "课程资料",
  rerank_score: 2,
  score: 2,
  date,
});
const text =
  "实验课程需先学习测量原理，再设置测量范围，最后检查所有观测记录的单位并保存到本地。";
const other =
  "实验课程的学习要点是理解测量原理，在实验开始以前选好量程。报告需要给出单位和误差分析。";

test("非法日期、北京时间跨日、未来与不完整日期", () => {
  const now = Date.parse("2026-01-01T00:06:00+08:00");
  for (const d of [
    "2025-02-29",
    "2025-13-02",
    "2025-05-32",
    "2025-01-01junk",
    "2025-02-28T25:00:00Z",
    "2025-03-02T20:10+17:00",
    false,
  ])
    assert.ok(Number.isNaN(sourceTime(d)));
  assert.equal(sourceTime("2026-01-01"), now - 6 * 60000);
  for (const [date, count] of [
    ["2026-01-01", 1],
    ["2025-12-31T16:01:00Z", 1],
    ["2026-01-01T00:07:00+08:00", 0],
    ["2025-09-01", 0],
    ["2025-11-31", 0],
  ]) {
    assert.equal(
      rankSources([row("test.edu", text, date)], "实验课程报名", false, now)
        .hits.length,
      count,
    );
  }
});

test("转载正文去重，长前缀相同但改过日期时也要显示分歧", () => {
  const a = row("one.edu", text),
    b = row("two.edu", "编辑转载：" + text.replace("，", " ")),
    c = row("three.org", other);
  const r = rankSources([a, b, c], "实验课程");
  assert.equal(r.hits.length, 2);
  assert.equal(r.copies, 1);
  assert.equal(r.conflict, undefined);
  const notice = text.repeat(3) + "实验课程报名截止日期是12月20日。";
  const changed = rankSources(
    [row("a.edu", notice), row("b.edu", notice.replace("20日", "21日"))],
    "实验课程",
  );
  assert.match(changed.conflict.reason, /日期/);
  assert.equal(changed.conflict.quotes[1].url, "https://b.edu/class");
});

test("只针对相似语句标出否定和量值差异", () => {
  const check = (a, b) => disagreement([a, b].map((passage) => ({ passage })));
  assert.ok(
    check("本学期实验课程允许跨班报名。", "本学期实验课程不允许跨班报名。"),
  );
  assert.ok(check("传感器的额定电压为3.3V", "传感器的额定电压为5V"));
  assert.equal(check("温度设定为25摄氏度", "本次实验需要分成4组"), undefined);
});

test("第三站冲突不交给模型合并，无共识不发布，独立双引文可以追溯", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "web-check-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  initProvider(dir, join(dir, "none"));
  configure({
    provider: "deepseek",
    model: "deepseek-flash",
    key: "sk-" + "f".repeat(20),
  });
  let rows = [
    row("one.edu", text + "实验课程总学时是16小时。"),
    row("two.edu", other),
    row("three.org", "实验课程总学时是20小时。" + other),
  ];
  let verdict = "agree",
    requests = 0;
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    if (url.endsWith("search")) return Response.json({ results: rows });
    requests++;
    const answer = {
      verdict,
      lesson: "先弄清测量原理再选量程。",
      boundary: "限这两个站点给出的条件。",
      quote1: text.slice(0, 20),
      quote2: other.slice(0, 27),
    };
    return Response.json({
      choices: [{ message: { content: JSON.stringify(answer) } }],
    });
  });
  const check = () => webStudy("实验课程", false, true);
  const clash = await check();
  assert.ok(clash.conflict);
  assert.equal(clash.lesson, undefined);
  assert.equal(requests, 0);
  rows = [row("one.edu", text), row("two.edu", other)];
  verdict = "uncertain";
  assert.equal((await check()).lesson, undefined);
  verdict = "agree";
  const r = await check();
  assert.deepEqual(
    r.lesson.quotes.map((x) => x.site),
    ["one.edu", "two.edu"],
  );
  assert.equal(requests, 2);
  assert.ok(r.hits.every((x) => !Object.hasOwn(x, "passage")));
});
