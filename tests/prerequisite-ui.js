import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { local } from "../src/learn.js";

// Keep all dates and reference answers in the temporary browser fixture.
export async function prerequisiteFlows({ base, dir, p, start, stop }) {
  const first = "第1章 求 FIRST 与 FOLLOW 集。";
  const ll = "第2章 构造 LL(1) 预测分析表。";
  let c;
  const create = async (texts, scope = "") => {
    const form = new FormData();
    form.set("name", "前置验证");
    form.set("scope", scope);
    for (const [i, text] of texts.entries())
      form.append("files", new Blob([text]), "课件" + i + ".txt");
    c = await (
      await fetch(base + "/api/upload", { method: "POST", body: form })
    ).json();
    await act("confirm", { ids: c.pages.filter((x) => x.on).map((x) => x.id) });
  };
  const act = async (action, b = {}) => {
    const response = await fetch(base + "/api/action", {
      method: "POST",
      body: JSON.stringify({ course: c.id, version: c.version, action, ...b }),
    });
    c = await response.json();
    assert.ok(response.ok, c.error);
  };
  const open = async (id) => {
    await act("open", { id, restart: true });
    await p.goto(base + "/?course=" + c.id);
  };
  const config = {
    exam: Date.now() + 3 * 86400000,
    start: 0,
    end: 1439,
    goal: 80,
    budget: 90,
    daily: 90,
    sharedDaily: null,
  };
  const solve = async () => {
    await act("train", { id: 0 });
    const target = local({ text: first }).questions.find(
      (q) => q.prompt === c.lesson.question.prompt,
    );
    await act("answer", { answers: target.answers, confidence: 4 });
    assert.ok(c.history.at(-1).independent);
  };
  await create([first, ll]);
  await solve();
  await act("plan", { config });
  const task = () => c.plan.tasks.find((t) => t.page === 1);
  assert.deepEqual(task().skipped, [
    c.topics.find((t) => t.method === "first").id,
  ]);
  await open(1);
  const skipped = p.locator("#skipPrerequisite");
  await skipped.getByText(/可暂跳/).waitFor();
  assert.equal(await p.locator("#precheck").count(), 0);
  await p
    .getByRole("button", { name: "突击计划", exact: true })
    .first()
    .click();
  await p.locator(".skipReason summary").first().click();
  await p
    .locator(".skipReason")
    .getByText(/仍需间隔复测/)
    .waitFor();
  // Simulate the passage of one day, keeping the actual submitted attempt.
  await stop();
  const db = new DatabaseSync(dir + "/study.sqlite");
  const course = JSON.parse(
    db.prepare("SELECT content FROM courses WHERE id=?").get(c.id).content,
  );
  course.history[0].at -= 86400001;
  db.prepare("UPDATE courses SET content=? WHERE id=?").run(
    JSON.stringify(course),
    c.id,
  );
  db.close();
  await start();
  await solve();
  assert.ok(c.history[1].delayed);
  await open(1);
  await skipped.getByText(/已通过间隔复测/).waitFor();
  await skipped.locator("summary[data-source='0']").click();
  await skipped.locator("pre").waitFor();
  assert.match(await skipped.locator("pre").innerText(), /求 FIRST/);
  await create([first, ll], "第2章，第1章不考");
  await act("plan", { config });
  assert.equal(c.topics.length, 1);
  assert.equal(task().minutes, 35);
  await open(1);
  const check = p.locator("#precheck");
  await check.getByText(/仅为理解，不计考点/).waitFor();
  await check.getByText("{a, ε}", { exact: true }).click();
  await check.locator("summary[data-source='0']").click();
  await check.locator("pre").waitFor();
  assert.ok(
    (await check.locator("a").last().getAttribute("href")).includes(
      c.pages[0].file,
    ),
  );
  const after = await (await fetch(base + "/api/course?id=" + c.id)).json();
  assert.ok(after.version > c.version);
  assert.equal(after.history.length, 0);
  assert.equal(after.pages[0].on, false);
  assert.equal(after.plan.used, 35);
  await create(
    ["第1章 欧姆定律 U=IR。", "第2章 串联电阻的总电流。"],
    "第2章，第1章不考",
  );
  await act("plan", { config: { ...config, focus: true } });
  assert.equal(task().bridge.minutes, 5);
  await open(1);
  await check.getByText("3 A", { exact: true }).click();
  await check.locator(".reminder[open]").getByText(/伏特/).waitFor();
  await check.getByText("换一道短测").click();
  await check.getByText("2 V", { exact: true }).click();
  assert.match(await check.innerText(), /这一步正确/);
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  console.log(
    "PASS 已独立待复测、模拟隔日通过、排除章节原文、第二门课补习与换题",
  );
}
