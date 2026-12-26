import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, mkdirSync } from "node:fs";
import assert from "node:assert/strict";
mkdirSync("work", { recursive: true });
let child = spawn(process.execPath, ["src/server.js"], {
  windowsHide: true,
  env: { ...process.env, PORT: "4399", STUDY_DATA: mkdtempSync("work/live-") },
  stdio: ["ignore", "pipe", "inherit"],
});
try {
  await once(child.stdout, "data");
  let c;
  async function send(body) {
    const form = body instanceof FormData;
    const r = await fetch(
      "http://127.0.0.1:4399/api/" + (form ? "upload" : "action"),
      {
        method: "POST",
        body: form
          ? body
          : JSON.stringify({ course: c.id, version: c.version, ...body }),
      },
    );
    c = await r.json();
    if (!r.ok) throw Error(c.error);
  }
  let f = new FormData();
  f.set("name", "经济学");
  f.append(
    "files",
    new File(
      [
        "第2章 需求价格弹性。需求价格弹性系数的绝对值是需求量相对变化率的绝对值除以价格相对变化率的绝对值。如价格上涨百分之五，需求量下降百分之十，则弹性系数的绝对值为2。",
      ],
      "教材.txt",
    ),
  );
  await send(f);
  await send({ action: "confirm", ids: [0] });
  await send({ action: "overview" });
  assert.ok(c.overview.essentials.length >= 2);
  console.log("导读：", c.overview.orientation);
  await send({ action: "ai", id: 0 });
  console.log("卡片：", c.lesson.concept);
  await send({ action: "practice" });
  let prompt = c.lesson.question.prompt;
  await send({ action: "answer", answers: ["故意答错"] });
  assert.ok(c.lesson.result.errors[0].help);
  await send({ action: "next" });
  assert.notEqual(prompt, c.lesson.question.prompt);
  console.log("PASS 真模型导读、精讲、练习、错因及换题");
} finally {
  child.kill();
}
