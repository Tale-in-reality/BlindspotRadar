// Offline E2 for a local timer lecture. No course files or transcripts are checked in.
import { startBrowserCourse } from "./browser-course.js";
import assert from "node:assert/strict";
import fs from "node:fs";

const file = process.argv[2];
if (!file || !file.endsWith(".pptx"))
  throw Error("请提供含周期公式和课后题的本机 PPTX 文件");
const { base, p, restart, close } = await startBrowserCourse();
try {
  const compact = (s) => s.replace(/\s+/gu, "");
  const errors = [];
  p.on("pageerror", () => errors.push("pageerror"));
  p.on("dialog", async (d) => {
    errors.push("dialog");
    await d.dismiss();
  });
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const see = (s) => p.getByText(s, { exact: false }).first().waitFor();
  const fits = async () =>
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  await p.goto(base + "/library");
  await p.fill("#course", "本机定时器验证");
  await p.setInputFiles("#files", {
    name: "定时器课件.pptx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    buffer: fs.readFileSync(file),
  });
  await p.click("#upload");
  await p.locator("#catalog button").first().waitFor({ timeout: 90000 });
  const id = new URL(p.url()).searchParams.get("id");
  const read = async () => (await fetch(base + "/api/course?id=" + id)).json();
  await p.click("#home");
  await click("确认范围，生成导读 →");
  await see("开始第一节");
  await click("考点地图");
  const c = await read();
  const topic = c.topics.find((t) => t.method === "timerPeriod");
  assert(topic?.canPractice, "未找到可练习的定时器周期考点");
  assert.equal(topic.totalPapers, 0);
  const refs = topic.refs.map((r) => c.pages[r.id]);
  const equation = refs.find((x) => /ARR\s*\+\s*1/.test(x.text));
  const problem = refs.find((x) => /PSC\s*(?:为|=)\s*\d/.test(x.text));
  assert(
    equation && problem && equation.partIndex !== problem.partIndex,
    "题目和规则应分别指向对应原页",
  );
  assert.doesNotMatch(problem.text, /PWM/);
  await p.fill("#topicSearch", topic.name);
  const card = p.locator(".topic:visible").first();
  await card.locator("summary").first().click();
  for (const x of [problem, equation]) {
    const el = card.locator('.source summary[data-source="' + x.id + '"]');
    await el.click();
    const block = el.locator("..");
    assert(
      compact(await block.locator("pre").textContent()) === compact(x.text),
    );
    const url = new URL(
      await block.locator('a[href^="/library"]').getAttribute("href"),
      base,
    );
    assert.equal(url.searchParams.get("file"), x.file);
    assert.equal(+url.searchParams.get("part"), x.partIndex);
    const tab = await p.context().newPage();
    await tab.goto(url.href);
    await tab.locator("#text").waitFor();
    assert(
      compact(await tab.inputValue("#text")).includes(compact(x.text)),
      "回跳页未包含目标片段",
    );
    await tab.close();
  }
  console.log(
    "PASS 无卷课程，题目与规则原页",
    problem.partIndex + 1,
    equation.partIndex + 1,
  );
  await card.getByRole("button", { name: "学习与练习" }).click();
  await see("例题拆解");
  await fits();
  await click("独立做一道新题 →");
  await see("溢出周期 / μs");
  const solve = async (wrong = false) => {
    await p.locator("#answer").waitFor();
    const prompt = await p.locator("article h3").first().innerText();
    const [mhz, psc, arr] = [...prompt.matchAll(/\d+/g)]
      .slice(-3)
      .map((x) => +x[0]);
    const values = [
      (mhz * 1000) / (psc + 1),
      arr + (wrong ? 0 : 1),
      ((arr + 1) * (psc + 1)) / mhz,
    ];
    for (const [i, v] of values.entries())
      await p.locator("[name=answers]").nth(i).fill(String(v));
    await p.selectOption("[name=confidence]", "3");
    await click("提交答案 →");
    await see(wrong ? "需要补习" : "本题答对");
  };
  await click("看不懂题 · 第一步");
  await see("用白话读题");
  await solve(true);
  await click("20");
  await see("规则判断正确");
  await click("恰好翻倍");
  await see("条件变化判断正确");
  await click("补习错步并重做原题");
  await see("补习错步 · 每周期计数次数");
  await click("回到原题 →");
  await solve();
  await click("继续练习 →");
  await p.locator("#answer").waitFor();
  await p.setViewportSize({ width: 390, height: 844 });
  await fits();
  await restart();
  await p.reload();
  await p.locator("#answer").waitFor();
  await solve();
  await fits();
  const history = (await read()).history;
  assert.deepEqual(
    history.map((a) => [a.independent, a.errors.length]),
    [
      [false, 1],
      [false, 0],
      [true, 0],
    ],
  );
  assert.equal(history[0].diagnosis.proof.pass, true);
  assert.equal(history[0].diagnosis.conditionProof.pass, true);
  assert.equal(history[0].diagnosis.cause, "待核实");
  assert.equal(history[0].diagnosis.validation.attemptId, history[2].attemptId);
  assert.notEqual(history[0].key, history[2].key);
  await click("突击计划");
  await p.fill("input[name=start]", "00:00");
  await p.fill("input[name=end]", "23:59");
  await p.fill("input[name=daily]", "300");
  await click("15 小时");
  await click("生成复习路线 →");
  await see("/ 900 分钟");
  const long = (await read()).plan;
  assert(long.used > 90 && long.used <= 900);
  await click("90 分钟");
  await click("按剩余时间重排 →");
  await see("/ 90 分钟");
  const short = (await read()).plan;
  assert(
    short.used > 0 &&
      short.used <= 90 &&
      short.deferred.length > 0 &&
      short.deferred.every((t) => t.why),
  );
  await fits();
  assert.deepEqual(errors, []);
  console.log(
    "PASS 提示、诊断、补习、重启、独立新题、手机布局，排入分钟与延期项数",
    long.used,
    long.deferred.length,
    short.used,
    short.deferred.length,
  );
} finally {
  await close();
}
