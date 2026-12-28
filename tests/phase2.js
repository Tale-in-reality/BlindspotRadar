import { prerequisiteFlows } from "./prerequisite-ui.js";
import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "node:net";
import { local } from "../src/learn.js";
fs.mkdirSync("work", { recursive: true });
const dir = fs.mkdtempSync("work/phase2-");
const socket = createServer().listen(0, "127.0.0.1");
await once(socket, "listening");
const port = socket.address().port,
  base = "http://127.0.0.1:" + port;
await new Promise((done) => socket.close(done));
let server, browser;
async function start() {
  server = spawn(process.execPath, ["src/server.js"], {
    windowsHide: true,
    env: {
      ...process.env,
      PORT: String(port),
      STUDY_DATA: dir,
      AI_ENDPOINT: "",
      AI_MODEL: "",
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  await once(server.stdout, "data");
}
async function stop() {
  if (server && server.exitCode === null) {
    const end = once(server, "exit");
    server.kill();
    await end;
  }
}
const file = (name, text) => ({
  name,
  mimeType: "text/plain",
  buffer: Buffer.from(text),
});
const text = "第2章 重点：LL(1) 预测分析表。根据 FIRST 和 FOLLOW 选择产生式。λ 表示空串，输入结束符记为 $。";
const docs = [
  file("配套课件.txt", text),
  file("作业.txt", "第2章 构造 LL(1) 预测分析表。文法为 S → A b, A → a | ε。"),
  file("教材.txt", "第2章 LL(1) 分析表的每一列对应输入符号。λ 表示到达率。"),
  file("真题甲.txt", "第2章 根据给定文法构造 LL(1) 预测分析表。"),
  file(
    "补充讲义.txt",
    "第1章 求 FIRST 与 FOLLOW 集，先分析空串。\n第3章 NFA 转 DFA 需要子集构造。\n第4章 Cache 直接映射与块内偏移。\n第5章 栈操作：入栈和出栈。\n第6章 串联电阻的总电流。\n第7章 需求价格弹性。",
  ),
];
try {
  await start();
  browser = await chromium.launch({ channel: "msedge" });
  const p = await browser.newPage({ viewport: { width: 1320, height: 940 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("dialog", async (d) => {
    errors.push(d.message());
    await d.dismiss();
  });
  p.setDefaultTimeout(10000);
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const see = (s) => p.getByText(s, { exact: false }).first().waitFor();
  const shot = (name) => p.screenshot({ path: "work/study-" + name + ".png" });
  const fits = async () =>
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  await p.goto(base + "/library");
  await p.fill("#course", "编译原理 · 期末复习");
  await p.fill("#range", "第1～7章");
  await p.setInputFiles("#files", docs);
  await p.click("#upload");
  await p
    .locator("#catalog button")
    .nth(docs.length - 1)
    .waitFor();
  const id = new URL(p.url()).searchParams.get("id");
  const read = async () =>
    await (await fetch(base + "/api/course?id=" + id)).json();
  assert.equal(
    await p.locator("#catalog button em").filter({ hasText: "成功" }).count(),
    docs.length,
  );
  await p.locator("summary").filter({ hasText: "质量报告" }).click();
  await see("可读内容已导入");
  await p.locator("#catalog button").first().click();
  await p.click("#main");
  await see("取消主资料");
  assert.match(await p.locator("#catalog button").first().innerText(),/主资料/);
  await p.check("#holdBatch");
  await p.fill("#bundle", "预留组");
  await p.setInputFiles("#files", [
    file(
      "盲测卷.txt",
      "第2章 PAPER_CANARY\n" +
        local({ text: "Cache 直接映射" }).questions[0].prompt,
    ),
    file("配套答案.txt", "第2章 ANSWER_CANARY"),
  ]);
  await p.click("#upload");
  await p.locator("#catalog button").nth(6).waitFor();
  await p.waitForFunction(() => document.body.style.cursor === "");
  assert.doesNotMatch(
    JSON.stringify(await read()),
    /PAPER_CANARY|ANSWER_CANARY/,
  );
  await p.click("#home");
  await click("确认范围，生成导读 →");
  await see("开始第一节");
  await shot("guide");
  await click("考点地图");
  await see("试卷 1 套 / 共 1 套");
  await p.getByText("分级规则 · 第 1 版").click();
  await p.fill("#priority [name=papers]", "2");
  await click("保存分级规则");
  await see("分级规则 · 第 2 版");
  await p.fill("#topicSearch", "LL(1)");
  await see("共 1 个考点");
  await p.locator(".topic:visible summary").first().click();
  assert.equal(await p.locator(".topic:visible .source").count(), 4);
  const original=p.locator(".topic:visible .originals");
  await original.locator("[data-paper]").click();
  await original.getByText("根据给定文法构造",{exact:false}).first().waitFor();
  assert.match(await original.innerText(),/卷 1 · 题号待核对/);
  await p.selectOption(".topic:visible [data-rank]", "B");
  await p.waitForFunction(() =>
    document.body.textContent.includes("人工调整 自动 → B"),
  );
  await p.fill("#topicSearch", "LL(1)");
  await p.locator(".topic:visible summary").first().click();
  await see("人工调整 自动 → B");
  await p.selectOption(".topic:visible [data-rank]", "");
  await p.waitForFunction(() =>
    document.body.textContent.includes("人工调整 B → 自动"),
  );
  assert.equal((await read()).topics.find((t) => t.method === "ll").rank, "S");
  await shot("map");
  const source = p.locator(".topic").filter({hasText:"LL(1)"}).first();
  await source.locator("summary").first().click();
  await source.locator('[name=evidence]').first().check();
  await p.click("#exchange summary");
  const downloading = p.waitForEvent("download");
  await click("导出所选引用");
  const path = await (await downloading).path();
  const pack = JSON.parse(fs.readFileSync(path, "utf8"));
  assert.equal(pack.fragments.length, 1);
  pack.candidates[0].name = "跨资料归类测试";
  await p.setInputFiles("#evidenceFile", file("refs.json", JSON.stringify(pack)));
  await click("预览归类");
  await see("确认应用归类");
  assert(!(await read()).topics.some(t => t.name === "跨资料归类测试"));
  await p.fill("#topicSearch","LL(1)");
  const untouched = p.locator(".rename input").last();
  await untouched.evaluate(el=>{el.value="尚未保存的改名";});
  await click("确认应用归类");
  await see("撤销上次归类");
  assert((await read()).topics.some(t => t.name === "跨资料归类测试"));
  await click("撤销上次归类");
  await p.locator("#exchange:not([open])").waitFor();
  await p.waitForFunction(() => !document.body.textContent.includes("撤销上次归类"));
  assert(!(await read()).topics.some(t => t.name === "跨资料归类测试"));
  assert.equal(await p.inputValue("#topicSearch"),"LL(1)");
  assert.equal(await p.locator('.topic:visible [name=evidence]:checked').count(),1);
  assert.equal(await p.locator('.rename input').last().inputValue(),"尚未保存的改名");
  console.log("PASS 选择来源、下载、离线预览、应用与撤销");
  await click("突击计划");
  await p.fill("input[name=start]", "00:00");
  await p.fill("input[name=end]", "23:59");
  await click("15 小时");
  await click("生成复习路线 →");
  await see("900 分钟");
  await p.locator(".timeline").first().waitFor();
  let data = await read();
  assert(data.plan.used > 90 && data.plan.used <= 900);
  assert.equal(data.exam.budget,900);
  assert(data.plan.tasks.some(t=>t.rest));
  assert.equal(data.plan.used,data.plan.tasks.reduce((s,t)=>s+t.minutes,0));
  assert.doesNotMatch(JSON.stringify(data.plan),/PAPER_CANARY|ANSWER_CANARY/);
  const foundationTopic = data.topics.find(t=>t.method==="first");
  const ll = data.topics.find(t=>t.method==="ll");
  assert(ll.needed.includes(foundationTopic.id));
  const order=data.plan.tasks.map(t=>t.topic);
  assert(order.includes(foundationTopic.id) && order.indexOf(foundationTopic.id)<order.indexOf(ll.id));
  const firstVersion = data.version;
  const llrow = p.locator(".task").filter({ hasText: "LL(1)" });
  await llrow.locator("button").first().click();
  await see("例题拆解");
  await see("λ · 释义有差异");
  const pre = p.locator("#precheck");
  await pre.getByText("{a, ε}", {exact:true}).click();
  await pre.locator(".reminder[open] summary[data-source]").waitFor();
  assert.match(await pre.innerText(), /先补习再换题/);
  await pre.getByText("换一道短测").click();
  await pre.getByText("d 列", {exact:true}).click();
  assert.match(await pre.innerText(), /可以继续看填表示例/);
  assert.equal((await read()).history.length, data.history.length);
  const defs=p.locator(".notation details").first();
  assert.match(await defs.innerText(),/λ 表示空串[\s\S]*λ 表示到达率/);
  assert.match(await defs.locator("a").first().getAttribute("href"),/\/library\?id=.*&part=0/);
  const opened = (await read()).topics.find((t) => t.method === "ll");
  assert.equal(opened.state, "已接触");
  assert.equal(opened.passed, 0);
  await click("独立做一道新题 →");
  await see("填写预测分析表");
  const compact = await read();
  assert(compact.practicing);
  assert.equal(await p.locator("#precheck").count(), 0);
  assert.doesNotMatch(
    JSON.stringify(compact),
    /answers|example|steps|correct|PAPER_CANARY|ANSWER_CANARY|到达率|reading|originals/,
  );
  await p.locator("[name=answers]").first().fill("cA");
  await p.selectOption("[name=confidence]","4");
  await see("哪条条件让你有把握");
  await p.fill("[name=reason]","栈顶对应行，看输入选列");
  await click("看不懂题 · 第一步");
  await see("用白话读题");
  for (const title of ["已知与所求", "术语速查", "动手第一步", "同类例题"]) {
    await click("下一步 · " + title);
    await p.locator(".tip strong").filter({ hasText: title }).waitFor();
    assert.doesNotMatch(
      JSON.stringify(await read()),
      /"answers"|"correct"|"steps"|"solution"/,
    );
  }
  await see("先圈出");
  await click("收起提示，返回原题");
  await p.reload();
  await see("展开提示");
  await click("展开提示");
  await p.locator(".tip strong").filter({ hasText: "同类例题" }).waitFor();
  await click("回看讲义");
  await click("回到原题 →");
  await p.locator("#answer").waitFor();
  assert.equal(await p.locator("[name=answers]").first().inputValue(), "cA");
  assert.equal(await p.inputValue("[name=reason]"),"栈顶对应行，看输入选列");
  await p.reload();
  await p.locator("#answer").waitFor();
  assert.equal(await p.locator("[name=answers]").first().inputValue(), "cA");
  const answer = async (vals, confidence) => {
    for (let i = 0; i < vals.length; i++)
      await p.locator("[name=answers]").nth(i).fill(vals[i]);
    await p.selectOption("[name=confidence]", confidence);
    await click("提交答案 →");
  };
  await answer(["cA", "d", "d", "×"], "4");
  await see("需要补习");
  data = await read();
  assert.equal(data.history[0].helpLevel, 2);
  assert.equal(data.history[0].hintStep, 5);
  assert.equal(data.completed[0].minutes, 1);
  assert.equal(data.exam.budget, 899);
  assert.equal(data.history[0].independent, false);
  assert.equal(data.completed.length, 1);
  assert.equal(data.history[0].reasoning.reason,"栈顶对应行，看输入选列");
  await p.locator(".reflect summary").click();
  await p.fill("#reflect textarea","看行和列来选产生式，空串不占一列。");
  await click("开始追问");
  await see("改变条件");
  await p.check('#reflect [value="1"]');
  await p.fill("#reflect textarea","不能只看 FOLLOW。");
  await click("提交判断和理由");
  await see("辨析错误解法");
  await stop();
  await start();
  await p.reload();
  await see("辨析错误解法");
  await p.check('#reflect [value="0"]');
  await p.fill("#reflect textarea","同格有两条候选式说明冲突。");
  await click("提交判断和理由");
  await see("两个判断都正确");
  assert.equal((await read()).history.length,1);
  await click("盲区复习");
  await see("高自信答错");
  await shot("radar");
  await click("开始复习 →");
  await see("填写预测分析表");
  await stop();
  await start();
  await p.reload();
  await see("填写预测分析表");
  await answer(["Ae", "g", "ε", "Ae"], "3");
  await see("本题答对");
  assert.equal((await read()).history[0].reflection.validation.correct,true);
  console.log("PASS 交卷前理由、反向课堂跨重启与独立新题复核");
  await click("突击计划");
  await click("90 分钟");
  await click("按剩余时间重排 →");
  await see("/ 90 分钟");
  data = await read();
  assert.equal(data.completed.length, 2);
  assert(data.plan.deferred.length > 0);
  assert(data.plan.used <= 90);
  assert(data.plan.deferred.every(t=>t.why?.trim()));
  assert.doesNotMatch(JSON.stringify(data.plan),/PAPER_CANARY|ANSWER_CANARY/);
  assert.equal(data.topics.find((t) => t.method === "ll").state, "待复测");
  const stale = await fetch(base + "/api/action", {
    method: "POST",
    body: JSON.stringify({
      course: id,
      version: firstVersion,
      action: "scope",
      scope: "第2章",
    }),
  });
  assert.equal(stale.status, 400);
  await shot("plan");
  await fits();
  await p.setViewportSize({ width: 390, height: 844 });
  for (const tab of ["突击计划", "考点地图", "盲区复习", "课程导读"]) {
    await click(tab);
    await fits();
  }
  await shot("mobile");
  await click("考点地图");
  await p
    .locator(".topic")
    .filter({ hasText: "Cache" })
    .locator("button")
    .first()
    .click();
  await click("独立做一道新题 →");
  await p.locator("#answer").waitFor();
  assert.match((await read()).lesson.question.prompt, /主存 32 MB/);
  await p.locator("[name=answers]").first().fill("13");
  await click("考点地图");
  const [download] = await Promise.all([
    p.waitForEvent("download"),
    click("导出方法手册（Markdown）"),
  ]);
  const handbook = fs.readFileSync(await download.path(), "utf8");
  assert.match(handbook, /考试常见题型与解题方法手册/);
  assert.match(handbook, /预测分析表/);
  assert.doesNotMatch(handbook, /CANARY|主存 128 MB|主存 32 MB/);
  await click("速成课堂");
  await p.locator("#answer").waitFor();
  assert.equal((await read()).lesson.helpLevel, 2);
  assert.equal(await p.locator("[name=answers]").first().inputValue(), "13");
  await p.setViewportSize({ width: 1280, height: 900 });
  const cache = local({ text: "Cache 直接映射" }).questions;
  const begin = async (source) => {
    await click("＋ 新建课程");
    await p.setInputFiles("#files", [
      file("合成课件.txt", "第3章 Cache 直接映射，计算主存地址划分。" + source),
    ]);
    await click("解析课程资料 →");
    await click("确认范围，生成导读 →");
    await click("开始第一节 →");
    await see("例题拆解");
  };
  const latest = async () => {
    const { courses } = await (await fetch(base + "/api/list")).json();
    return (await fetch(base + "/api/course?id=" + courses[0].id)).json();
  };
  await begin("\n原题：" + cache[0].prompt + "\n原题答案：12/10/5");
  await p.locator("summary").filter({ hasText: "查阅原文" }).click();
  await see("原题答案：12/10/5");
  await click("独立做一道新题 →");
  await p.locator("#answer").waitFor();
  await see("主存 128 MB");
  await stop();
  await start();
  await p.reload();
  await p.locator("#answer").waitFor();
  await answer(cache[0].answers, "4");
  await see("本题答对");
  const exposed = await latest();
  await begin("");
  await click("独立做一道新题 →");
  await p.locator("[name=answers]").first().fill("13");
  await p.reload();
  await p.locator("#answer").waitFor();
  assert.equal(await p.locator("[name=answers]").first().inputValue(), "13");
  await click("考点地图");
  await click("速成课堂");
  await p.locator("#answer").waitFor();
  const resumed = await latest();
  assert.deepEqual(
    [exposed.topics[0].passed, resumed.lesson.helpLevel],
    [0, 0],
  );
  assert(exposed.history[0].answerSeen);
  assert.equal(await p.locator("[name=answers]").first().inputValue(), "13");
  await p.locator("[name=answers]").nth(1).fill("10");
  await p.selectOption("[name=confidence]", "3");
  await p.reload();
  await p.locator("#answer").waitFor();
  assert.equal(await p.locator("[name=answers]").nth(1).inputValue(), "10");
  assert.equal(await p.inputValue("[name=confidence]"), "3");
  await answer(cache[0].answers, "4");
  await see("本题答对");
  const clean = await latest();
  assert.equal(clean.topics[0].passed, 1);
  assert.equal(clean.history[0].firstAnswers[0], "13");
  assert.equal(clean.history[0].answers[0], "12");
  await click("继续练习 →");
  await click("看不懂题 · 第一步");
  await see("先统一成字节");
  await answer(cache[1].answers, "3");
  await see("本题答对");
  await click("继续练习 →");
  await click("查看本题解析");
  await see("参考答案");
  await p.reload();
  await see("参考答案");
  await answer(cache[2].answers, "3");
  await see("本题答对");
  await click("盲区复习");
  await see("提示后答对 1");
  await see("看答案或解析后答对 1");
  const [stats] = (await latest()).topics;
  assert.deepEqual([stats.passed, stats.hinted, stats.explained], [1, 1, 1]);
  await click("开始复习 →");
  await p.locator("#answer").waitFor();
  await click("盲区复习");
  await p.locator("summary[data-hint]").click();
  await click("速成课堂");
  await see("先统一成字节");
  assert.equal((await latest()).lesson.helpLevel, 1);
  await answer(cache[3].answers, "3");
  await see("本题答对");
  console.log("PASS 同题原文与重启、导航、无帮助草稿、首次答案、三类正确统计");
  await click("突击计划");
  await p.fill("[name=sharedDaily]", "60");
  await p.fill("[name=start]", "00:00");
  await p.fill("[name=end]", "23:59");
  await click("生成复习路线 →");
  await see("第 1 版");
  await stop();
  await start();
  await p.reload();
  await click("突击计划");
  assert.equal(await p.inputValue("[name=sharedDaily]"), "60");
  const first = await (
    await fetch(base + "/api/course?id=" + id + "&view=library")
  ).json();
  const second = await latest();
  assert.equal(first.sharedDaily, 60);
  const tasks = [...first.plan.tasks, ...second.plan.tasks].sort(
    (a, b) => a.start - b.start,
  );
  assert(first.plan.tasks.length && second.plan.tasks.length);
  for (let i = 1; i < tasks.length; i++)
    assert(tasks[i].start >= tasks[i - 1].end);
  const byDay = Map.groupBy([...tasks, ...data.completed], (t) =>
    new Date(t.at ?? t.start).toDateString(),
  );
  for (const day of byDay.values())
    assert(day.reduce((s, t) => s + t.minutes, 0) <= 60);
  console.log("PASS 共享每日 60 分钟、实耗扣减、重启和无重叠");
  await click("＋ 新建课程");
  await p.setInputFiles("#files", [
    file(
      "范围样例.txt",
      "第1章 引言\n第3章 3.1 加法\n第3章 3.2 减法\n第4章 浮点数\n沿用上一页的例子，本页计算尾数、阶码与对阶结果。\n第8章 总结",
    ),
  ]);
  await p.fill("[name=scope]", "第 1～6、8 章，排除第 4 章浮点数");
  await click("解析课程资料 →");
  await click("确认范围，生成导读 →");
  await see("开始第一节");
  const scopeCourse = await latest();
  assert.doesNotMatch(
    JSON.stringify([scopeCourse.groups, scopeCourse.topics]),
    /浮点数|尾数|阶码/,
  );
  await click("资料与范围");
  await p.fill("[name=scope]", "只考第3章第2节");
  await click("重新识别");
  await p.waitForFunction(
    () => document.querySelectorAll("[name=ids]:checked").length === 1,
  );
  await click("确认范围，生成导读 →");
  await see("开始第一节");
  assert.deepEqual(
    (await latest()).pages.filter((x) => x.on).map((x) => x.section),
    ["3.2"],
  );
  console.log("PASS 章节排除和只考小节重新确认");
  await p.goto(base + "/library");
  await p.selectOption("#courses", "");
  await p.fill("#course", "试卷与作业核对");
  const batch = async (docs, group, count, hold = false) => {
    await p.fill("#bundle", group);
    await p.setChecked("#holdBatch", hold);
    await p.setInputFiles("#files", docs);
    await p.click("#upload");
    await p.waitForFunction(
      (n) =>
        document.querySelectorAll("#catalog button").length === n &&
        !document.body.style.cursor,
      count,
    );
  };
  const paperText =
    "第3章 综合题\n1.（10分）分析电路。\n（1）欧姆定律求电压\n（2）计算串联电阻的电流";
  await batch(
    [
      file("2025年试卷A.txt", paperText),
      file("试卷A副本.txt", paperText.replace("分析", "分 析")),
      file("试卷B.txt", "第3章\n1、计算题（5分）欧姆定律求电流"),
      file("独立答案.txt", "1. CROSS_KEY"),
      file("课件.txt", "例题：HIDDEN_PAPER_CANARY\n答案：HIDDEN_KEY_CANARY"),
    ],
    "",
    5,
  );
  await batch(
    [
      file("期末试卷.txt", "第1题（3分）HIDDEN_PAPER_CANARY"),
      file("试卷答案.txt", "1. HIDDEN_KEY_CANARY"),
    ],
    "预留卷",
    7,
    true,
  );
  await batch(
    [
      file("作业.txt", "1. 求串联电阻 R1 与 R2 的电流"),
      file("作业答案.txt", "1. HOMEWORK_ANSWER"),
      file(
        "实验指导书.txt",
        "实验一 串联电路\n实验原理：电阻串联\n思考题：串联电路各段电流为何相等？",
      ),
    ],
    "作业一",
    10,
  );
  await p.getByText("实验记录 · 1 份").click();
  await p.locator("#evidence summary").filter({ hasText: "· 指导书" }).click();
  await see("电阻串联");
  await p.getByText("作业与思考题 · 2 题").click();
  await p.locator("#evidence summary").filter({ hasText: "待确认" }).click();
  await click("确认此答案");
  await see("已选用");
  const eId = new URL(p.url()).searchParams.get("id");
  await stop();
  await start();
  await p.reload();
  await p.getByText("作业与思考题 · 2 题").click();
  await see("第 1 题 · 已确认");
  await p.check("#reviewQueue");
  assert.equal(await p.locator('[data-review="done"]:visible').count(),0);
  assert.equal(await p.locator('[data-review="pending"]:visible').count(),1);
  await p.uncheck("#reviewQueue");
  await p.locator("#reviewList summary").click();
  await p.selectOption("#reviewKind","题目核对");
  assert.equal(await p.locator("#reviewEntries [data-open-review]").count(),1);
  await p.locator("#reviewEntries [data-open-review]").click();
  await p.locator('[data-review="pending"][open]').waitFor();
  await p.locator('[data-review="done"] summary').click();
  await click("解除关联");
  await see("已解绑");
  assert.equal(await p.locator("#reviewEntries [data-open-review]").count(),2);
  await click("确认此答案");
  await see("已选用");
  assert.equal(await p.locator("#reviewEntries [data-open-review]").count(),1);
  console.log("PASS 统一复核区筛选、定位、解除关联与重新确认");
  await p.click("#home");
  await click("确认范围，生成导读 →");
  await click("考点地图");
  await p.getByText("试卷分析 · 2 套").click();
  await see("已识别 10 分");
  await see("已识别 5 分");
  await p
    .locator(".paper-question summary")
    .filter({ hasText: "10 分" })
    .first()
    .click();
  await see("欧姆定律 · 计算");
  await see("串联电路 · 计算");
  assert.equal(await p.locator(".paper-target:visible").count(), 2);
  await p.selectOption("#ability", "记忆");
  assert.equal(await p.locator(".paper-target:visible").count(), 0);
  await p.selectOption("#ability", "计算");
  assert.equal(await p.locator(".paper-target:visible").count(), 2);
  await p.selectOption("#ability", "");
  const evidence = await latest();
  assert.doesNotMatch(
    JSON.stringify(evidence),
    /HIDDEN_|CROSS_KEY|HOMEWORK_ANSWER/,
  );
  for (const f of evidence.files.filter((x) => x.hold || x.overlap)) {
    const params = "course=" + eId + "&id=" + f.id;
    assert(!(await fetch(base + "/api/file?" + params)).ok);
    const details = await (
      await fetch(base + "/api/media?op=details&" + params)
    ).json();
    assert.deepEqual(details.results, []);
  }
  assert.equal(evidence.files.filter((x) => x.hold || x.overlap).length, 3);
  await click("＋ 新建课程");
  await p.setInputFiles("#files", [
    file(
      "考法.txt",
      "第2章 复习题\n1. 简述 FIRST 的定义。\n2. 求 FIRST 和 FOLLOW 集。\n3. 构造 LL(1) 预测分析表。\n4. 将 NFA 转 DFA。\n5. 解释 Cache 作用。",
    ),
    file("需核对.txt", "第2章 □□ 未校对串联电路电流"),
    file("坏文件.pdf", "BROKEN-PDF"),
  ]);
  await click("解析课程资料 →");
  await see("需核对.txt · 部分成功");
  await see("坏文件.pdf · 失败");
  await click("全选");
  assert.equal(await p.locator("[name=ids]:disabled").count(), 1);
  assert.equal(await p.locator("[name=ids]:disabled:checked").count(), 0);
  const before = await latest();
  const forged = await fetch(base + "/api/action", {
    method: "POST",
    body: JSON.stringify({
      course: before.id,
      version: before.version,
      action: "confirm",
      ids: before.pages.map((p) => p.id),
    }),
  });
  assert.equal(forged.status, 400);
  assert.match((await forged.json()).error, /校对/);
  await click("确认范围，生成导读 →");
  await click("考点地图");
  for (const [ability, name] of Object.entries({
    记忆: "FIRST 集的定义",
    理解: "Cache 作用",
    计算: "FIRST 与 FOLLOW",
    应用: "NFA 转 DFA",
    综合: "预测分析表",
  })) {
    await p.selectOption("#ability", ability);
    await see("共 1 个考点");
    assert((await p.locator(".topic:visible h3").innerText()).includes(name));
  }
  for (const [ability, name] of [
    ["计算", "FIRST 与 FOLLOW 集"],
    ["应用", "NFA 转 DFA"],
  ]) {
    await p.selectOption("#ability", ability);
    await p.locator(".topic:visible button").first().click();
    await click("独立做一道新题 →");
    await p.locator("#answer").waitFor();
    const first = (await latest()).lesson;
    await p.locator("[name=answers]").first().fill("待修正");
    await click("看不懂题 · 第一步");
    for (const title of ["已知与所求", "术语速查", "动手第一步", "同类例题"])
      await click("下一步 · " + title);
    await click("收起提示，返回原题");
    await p.reload();
    await see("展开提示");
    await answer(
      first.question.fields.map(() => "待修正"),
      "3",
    );
    await click("补习错步并重做原题");
    await see("补习错步 · " + first.question.fields[0]);
    await p.reload();
    await click("回到原题 →");
    await p.locator("#answer").waitFor();
    assert.equal((await latest()).lesson.key, first.key);
    assert.equal(
      await p.locator("[name=answers]").first().inputValue(),
      "待修正",
    );
    await answer(local({ text: name }).questions[0].answers, "3");
    await see("本题答对");
    const retry = (await latest()).history.at(-1);
    assert(retry.repeat && retry.reviewed && !retry.independent);
    await click("继续练习 →");
    await p.locator("#answer").waitFor();
    const next = (await latest()).lesson;
    assert(next.key !== first.key && !next.repeat && !next.helpLevel);
    await click("考点地图");
  }
  console.log(
    "PASS 导入三态、校对限制、五类能力、方法手册、分步补习、原题重做及独立换题入口",
  );
  // Simulate a v4 course with an old, incorrectly selected unreadable page.
  await click("速成课堂");
  await p.locator("[name=answers]").first().fill("迁移前草稿");
  await click("考点地图");
  await p.locator("#ability").waitFor();
  await stop();
  const db = new DatabaseSync(dir + "/study.sqlite");
  const snapshot = () =>
    JSON.parse(
      db.prepare("SELECT content FROM courses WHERE id=?").get(before.id)
        .content,
    );
  const legacy = snapshot();
  legacy.studySchema = 4;
  const pendingPage = legacy.pages.find((p) => p.unverified);
  pendingPage.on = true;
  pendingPage.unverified = false;
  legacy.overview = { orientation: "旧资料摘要" };
  db.prepare("UPDATE courses SET content=? WHERE id=?").run(
    JSON.stringify(legacy),
    legacy.id,
  );
  db.close();
  await start();
  await p.reload();
  await p.locator("#answer").waitFor();
  assert.equal(
    await p.locator("[name=answers]").first().inputValue(),
    "迁移前草稿",
  );
  await click("考点地图");
  await p.locator("#ability").waitFor();
  const upgraded = await (
    await fetch(base + "/api/course?id=" + before.id + "&view=library")
  ).json();
  assert.equal(
    upgraded.pages.find((p) => p.file === pendingPage.file).on,
    false,
  );
  assert.equal(upgraded.overview, null);
  assert.doesNotMatch(JSON.stringify(upgraded.groups), /未校对/);
  const corrected = await fetch(base + "/api/action", {
    method: "POST",
    body: JSON.stringify({
      course: before.id,
      version: upgraded.version,
      action: "manage",
      op: "edit",
      file: pendingPage.file,
      index: 0,
      text: "第2章 串联电路电流",
    }),
  });
  assert.equal(corrected.status, 200);
  const restored = await corrected.json();
  assert(restored.pages.find((p) => p.file === pendingPage.file).on);
  assert.equal(
    restored.files.find((f) => f.id === pendingPage.file).report.status,
    "成功",
  );
  assert.equal(restored.history.length, legacy.history.length);
  console.log("PASS 模拟旧课升级、隔离未核对页、草稿与历史保留、校对恢复");
  await stop();
  const oldDb = new DatabaseSync(dir+"/study.sqlite");
  const v5=JSON.parse(oldDb.prepare("SELECT content FROM courses WHERE id=?").get(before.id).content);
  v5.studySchema=5;
  const staleMethod=v5.pages.find(p=>p.file===pendingPage.file);
  v5.active=staleMethod.id;
  v5.lessons[staleMethod.id]={...local({text:"单台打印机 SPOOLing"}),stage:"lesson",index:0};
  oldDb.prepare("UPDATE courses SET content=? WHERE id=?").run(JSON.stringify(v5),before.id);
  oldDb.close();
  await start();
  const v6=await (await fetch(base+"/api/course?id="+before.id)).json();
  assert.equal(v6.active,null);
  assert.equal(v6.lesson,null);
  assert.deepEqual(v6.pages.map(x=>x.text),v5.pages.map(x=>x.text));
  assert.equal(v6.history.length,v5.history.length);
  await stop();
  const db8 = new DatabaseSync(dir+"/study.sqlite");
  v5.studySchema=8;
  staleMethod.text="自由电子论对欧姆定律的解释";
  v5.lessons[staleMethod.id]={...local({text:"欧姆定律"}),stage:"lesson",index:0};
  db8.prepare("UPDATE courses SET content=? WHERE id=?").run(JSON.stringify(v5),before.id);
  db8.close();
  await start();
  const v9=await (await fetch(base+"/api/course?id="+before.id)).json();
  assert.equal(v9.active,null);
  assert.equal(v9.lesson,null);
  assert.deepEqual(v9.pages.map(x=>x.text),v5.pages.map(x=>x.text));
  assert.equal(v9.history.length,v5.history.length);
  console.log("PASS 版本 8 误配课堂失效，原段和历史保留");
  await p.setViewportSize({ width: 390, height: 844 });
  await fits();
  console.log(
    "PASS 试卷去重与分值、预留及重复原件隔离、实验核对、作业答案确认重启",
  );
  await prerequisiteFlows({base,dir,p,start,stop});
  await p.goto(base+"/library");
  await p.fill("#course","五类来源归类");
  const roles=["课件","教材","作业","试卷","实验"];
  const bodies=roles.map((role,i)=>"第2章 "+(i+1)+"号材料 "+role+" 中的栈操作与入栈出栈。");
  await p.setInputFiles("#files",roles.map((r,i)=>file(r+".txt",bodies[i])));
  await p.click("#upload");
  await p.locator("#catalog button").nth(4).waitFor();
  await p.click("#home");
  await click("确认范围，生成导读 →");
  await see("开始第一节");
  await click("考点地图");
  const stack=p.locator(".topic").filter({hasText:"栈操作"}).first();
  await stack.locator("summary").first().click();
  for (const [i,role] of roles.entries()){
    const row=stack.locator(".source").filter({hasText:"选入 · "+role});
    await row.locator("summary").click();
    assert.equal(await row.locator("pre").textContent(),bodies[i]);
    assert.match(await row.locator('a[href^="/library"]').getAttribute("href"),/file=.+&part=0/);
  }
  const lessonSource=stack.locator(".source").filter({hasText:"选入 · 课件"});
  await lessonSource.locator("input[name=title]").fill("新栈操作");
  await lessonSource.getByRole("button",{name:"保存归类"}).click();
  const renamed=p.locator(".topic").filter({hasText:"新栈操作"}).first();
  await renamed.locator(".source summary").click();
  await renamed.locator('a[href^="/library"]').click();
  await p.fill("#text",bodies[0]+"特别说明。");
  await p.click("#edit");
  await p.locator("#page").filter({hasText:"已校对"}).waitFor();
  await p.click("#home");
  await see("资料与范围");
  if(await p.locator("#confirm").count()) await click("确认范围，生成导读 →");
  await click("考点地图");
  await see("有旧归类需要核对");
  await stack.locator("summary").first().click();
  await see("旧归类未沿用");
  assert.equal(await lessonSource.locator("input[name=title]").inputValue(),"");
  await lessonSource.getByRole("button",{name:"保存归类"}).click();
  await p.getByText("有旧归类需要核对",{exact:false}).waitFor({state:"detached"});
  console.log("PASS 五类来源回查、校对后归类失效与手动清除");
  await p.goto(base+"/library");
  await p.fill("#course","章节候选回查");
  await p.fill("#range","第5章");
  await p.setInputFiles("#files",[
    file("课件甲.txt","第5章 自适应滤波概述"),
    file("教材乙.txt","第5章 设计自适应滤波电路"),
    file("摘录.txt","自适应滤波"),
  ]);
  await p.click("#upload");
  await p.locator("#catalog button").nth(2).waitFor();
  await p.locator("#catalog button").filter({hasText:"摘录.txt"}).click();
  const advice=p.locator(".chapter-review");
  await advice.getByText("第 5 章候选").waitFor();
  assert.equal(await advice.locator("a").count(),2);
  assert.match(await advice.locator("a").first().getAttribute("href"),/file=.+&part=0/);
  await click("填入第 5 章");
  await see("尚未保存");
  assert.equal(await p.inputValue("#chapter"),"5");
  await p.click("#assignRange");
  await p.locator("#undoRange").waitFor();
  assert.equal(await advice.count(),0);
  await stop();await start();
  await p.reload();
  await p.locator("#catalog button").filter({hasText:"摘录.txt"}).click();
  await p.locator("#undoRange").click();
  await advice.getByText("第 5 章候选").waitFor();
  console.log("PASS 术语建议、两处原文链接、手动区间跨重启与撤销");
  assert.deepEqual(errors, []);
  console.log(
    "PASS 预留组 → 4 处来源 → 排程 → 提示与草稿 → 高自信错题 → 重启复测 → 90 分钟重排 → 手机宽度",
  );
} finally {
  await browser?.close();
  await stop();
}
