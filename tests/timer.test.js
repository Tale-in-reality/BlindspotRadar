import test from "node:test";
import assert from "node:assert/strict";
import { detect } from "../src/methods.js";
import { grade, local } from "../src/learn.js";
import { rebuild } from "../src/intake.js";
import { analyze } from "../src/topics.js";
import { reviseDiagnosis } from "../src/pathway.js";
import {
  current,
  startQuestion,
  submit,
  requestHelp,
  revisitError,
} from "../src/training.js";

const task = "向上计数 TIM_CLK = 50 MHz，PSC = 9，ARR = 99，求溢出周期。";
const equation = "定时周期 T = (PSC+1) × (ARR+1) ÷ TIM_CLK";
test("定时器识别要求有公式或完整的正向计算条件，排除逆算和特殊模式", () => {
  for (const x of [
    task,
    equation,
    task.replace("求", "计算"),
    task.replace("50 MHz", "0.5 MHz"),
  ])
    assert.equal(detect(x), "timerPeriod");
  for (const x of [
    "已知定时器时钟为20MHz，定时时间为1ms，求PSC和ARR",
    "解释 TIM_CLK、PSC 和 ARR，定时周期如何计算？",
    task.replace("ARR = 99", "ARR 未给"),
    task.replace("99", "0"),
    task.replace("50", "0"),
    task.replace("9，", "65536，"),
    task.replace("求溢出周期", "计算占空比"),
    ...["中心对齐", "重复计数器", "外部计数", "双向计数", "单脉冲"].map(
      (x) => x + task,
    ),
    "LC 串联谐振电路，电感两端电压",
    "变换器存在寄生串联电阻",
    "电容的等效串联电阻是 0.1 Ω",
    "交流电路中串联电阻",
  ])
    assert.equal(detect(x), null, x);
  assert.equal(detect("两只电阻串联，求电流"), "series");
});
test("按题干重算全部周期，检查各错步诊断和独立换题", () => {
  const c = {
    scope: "",
    groups: [{}],
    lessons: {},
    history: [],
    files: [
      {
        name: "课件.pptx",
        id: "f",
        results: [
          { text: equation, loc: "页1" },
          { text: "1．简述 PWM。\n2．" + task + "\n3．查阅手册。", loc: "页2" },
        ],
      },
    ],
  };
  rebuild(c);
  const t = analyze(c).find((t) => t.method === "timerPeriod");
  assert.equal(t.refs.length, 2);
  assert.doesNotMatch(c.pages[t.refs[1].id].text, /PWM|手册/);
  c.active = t.page;
  const l = (c.lessons[c.active] = {
    ...local(c.pages[t.page]),
    index: 0,
    stage: "lesson",
  });
  const all = [l.example, ...l.questions];
  assert.equal(new Set(all.map((q) => q.prompt)).size, 12);
  for (const q of all) {
    const [, clock, psc, arr] = q.prompt
      .match(/(\d+) MHz，PSC = (\d+)，ARR = (\d+)/)
      .map(Number);
    const hz = (clock * 1e6) / (psc + 1);
    assert.deepEqual(
      grade(
        q,
        [hz / 1000, arr + 1, ((arr + 1) / hz) * 1e6]
          .map(Math.round)
          .map(String),
      ),
      [],
    );
  }
  for (let i = 0; i < 3; i++) {
    startQuestion(c, l, i > 0);
    const a = current(l).answers;
    requestHelp(l, { action: "hint" });
    submit(c, l, { answers: a.with(i, "0"), confidence: 3 });
    assert.equal(l.result.diagnosis.focus, i);
    reviseDiagnosis(c, undefined, [0, 1, 0][i]);
    assert(l.result.diagnosis.proof.pass);
    revisitError(l);
    startQuestion(c, l);
    submit(c, l, { answers: a, confidence: 3 });
    assert.equal(l.result.independent, false);
  }
  startQuestion(c, l, true);
  submit(c, l, { answers: current(l).answers, confidence: 3 });
  assert(l.result.independent);
});
