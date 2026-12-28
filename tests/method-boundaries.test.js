import assert from "node:assert/strict";
import test from "node:test";
import { coaching, guidance } from "../src/coaching.js";
import { methods, detect } from "../src/methods.js";
import { template, grade } from "../src/learn.js";
import { manual } from "../src/manual.js";
import { rebuild } from "../src/intake.js";
import { questionKey } from "../src/topics.js";
import { diagnose } from "../src/diagnosis.js";
import { requestHelp, revisitError, startQuestion } from "../src/training.js";

const cases = {
  cacheRole: ["Cache 的空间局部性", "浏览器 Cache 的作用"],
  cacheMapping: ["判断 Cache 是否采用组相联", "判断 Cache 是否命中"],
  cacheHit: ["求 Cache 命中率", "二级 Cache 命中率", "Cache 访问总次数为0，求命中率"],
  cacheTime: ["单级 Cache 平均访存时间", "Cache 并行访存的平均访问时间", "L2 Cache AMAT"],
  cache: ["Cache 直接映射地址划分", "按字编址 Cache 直接映射", "Cache 直接映射判断是否命中"],
  stack: ["栈是后进先出的结构", "双栈入栈出栈", "栈非后进先出", "用栈实现先进先出队列", "不考出栈"],
  series: ["两只电阻串联求电流", "串联电路含电容和电阻", "不涉及串联电路的电流计算"],
  ohm: ["用欧姆定律求电流", "欧姆接触和欧姆定律", "欧姆定律的微分形式", "自由电子论对欧姆定律的解释", "不考欧姆定律", "非线性器件的欧姆定律"],
  firstDefinition: ["什么是 FIRST 集", "不讨论 FIRST 集定义"],
  first: ["计算文法 FIRST 与 FOLLOW 集", "不考 FOLLOW 集计算"],
  ll: ["构造 LL(1) 预测分析表", "不考 LL(1)"],
  nfa: ["NFA 转 DFA", "DFA 转为 NFA"],
  spool: ["单台打印机 SPOOLing", "两台打印机 SPOOLing"],
  timerPeriod: ["TIM_CLK=1MHz，PSC=9，ARR=99，求定时周期", "向下计数 TIM_CLK=1MHz，PSC=9，ARR=99，求定时周期"],
  elasticity: ["需求价格弹性", "中点法需求价格弹性", "需求价格弹性要求带符号", "需求价格弹性，价格变化率为0%", "需求价格弹性的点弹性"],
};

test("方法目录、课堂、提示和手册使用相同边界与步骤", () => {
  assert.deepEqual(Object.keys(cases).sort(), Object.keys(methods).sort());
  for (const [key, [text, ...reject]] of Object.entries(cases)) {
    assert.equal(detect(text), key, text);
    for (const other of reject) assert.equal(detect(other), null, other);
    const card = coaching[key];
    for (const field of ["plain","inputs","terms","use","check"])
      assert.ok(card[field]?.trim(), key + field);
    assert.ok(card.steps.length >= 2);
    const c = { files:[{id:"f",name:"课件.pdf",results:[{loc:"页1",text:"第2章 " + text}]}],
      history:[], groups:[{}], lessons:{}, scope:"第2章" };
    rebuild(c);
    const { markdown } = manual(c);
    for (const part of [card.use,...card.steps,card.check]) assert.ok(markdown.includes(part), key);
    const l = template(key);
    l.index = 0;
    const q = l.questions[0];
    const hints = guidance(c, l, {...q, answers:["PRIVATE_ANSWER"], steps:["PRIVATE_STEP"]});
    assert.equal(hints.length, 5, key);
    assert.equal(hints[3].text, card.steps[0]);
    assert.doesNotMatch(JSON.stringify(hints), /PRIVATE_/);
    assert.equal(guidance(c,l,l.example).length, 4);
    c.reserved = [questionKey(l.example)];
    startQuestion(c,l);
    for (let i=0; i<6; i++) requestHelp(l,{action:"hint"},c);
    assert.equal(l.session.hintStep, 4, key);
    assert.equal(guidance(c,l,q).length, 4);
  }
});

test("Cache 补习按错误字段选择步骤，独立于填空顺序", () => {
  for (const [field, keyword] of ["标记位数","索引位数","偏移位数"].entries()) {
    const l = {...template("cache"), stage:"result", index:0};
    const q = l.questions[0];
    const answers = q.answers.with(field, "?");
    l.result = {answers,errors:grade(q,answers)};
    l.result.diagnosis = diagnose(l);
    revisitError(l);
    assert.ok(l.remedy.rule.includes(keyword), keyword);
  }
});
