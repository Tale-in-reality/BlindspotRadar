import { methods } from "./methods.js";
import { questionKey } from "./questions.js";

// These cards describe the task, never a particular question's solution.
export const coaching = {
  timerPeriod: {
    plain:"把输入时钟看作节拍器。预分频器决定隔多少拍加一，自动重装载值决定数到哪里再回零。",
    inputs:"核对 TIM_CLK、PSC 和 ARR。若只给总线频率，还要先核对定时器时钟树。",
    terms:"TIM_CLK 是定时器输入时钟，PSC 是预分频寄存器值，ARR 是自动重装载值。1 MHz 对应 1 μs 的时钟周期。",
    use:"连续向上计数且没有重复计数，求两次溢出之间的时间。中心对齐、外部计数或重复计数要另行分析。",
    steps:["把输入频率换成 kHz，除以 PSC + 1。","从 0 数到 ARR，包含两个端点。","用计数次数除以计数频率。频率用 kHz 时先得到毫秒，再乘 1000 换成微秒。"],
    check:"固定时钟和 PSC 时，若 ARR + 1 翻倍，周期也应翻倍。"
  },
  spool: {
    plain:"大家可以同时提交，打印机仍一次只印一个作业。",
    inputs:"区分正在打印的剩余页数、前方等待的页数、自己和后来者。",
    terms:"假脱机（SPOOLing）用磁盘暂存输入输出。输出井存数据，队列管顺序。先来先服务就是按到达顺序处理。",
    use:"本练习限定单台、先来先服务和恒定速度。多台或抢占式调度不能照搬。",
    steps:["先把自己之前的工作圈出来。","用前方剩余总页数除以每秒打印页数，得到等待时间。","加上自己的打印时间，得到从提交到完成的总时长。"],
    check:"后来的作业不影响自己；自己的耗时不计入等待。"
  },
  first: {
    plain: "先找每个符号串能从什么字符开始，再找指定符号后面可以紧跟什么。",
    inputs:
      "题干给出文法、开始符号和候选式。先分别列出每条候选式，区分所求的是 FIRST 还是 FOLLOW。",
    terms:
      "大写字母代表非终结符，能继续展开。ε 表示空串，# 表示输入结束。FIRST 看串首，FOLLOW 看紧邻的后继。",
    use: "给出上下文无关文法，要求计算首符号集或后继集。",
    steps: [
      "标出能推出 ε 的符号。",
      "从左到右并入各项 FIRST 中的非空元素，前项可空才继续。全串可空才加入 ε。",
      "将 # 放入开始符号的 FOLLOW。对每个非终结符，加入后缀 FIRST 的非空元素。后缀可空时再并入产生式左部的 FOLLOW。反复扫描到集合不变。",
    ],
    check: "FOLLOW 里不能有 ε。位于产生式末尾时也要检查左部的 FOLLOW。",
  },
  ll: {
    plain:
      "把选产生式的规则做成一张查找表。拿到行、列两个线索后，决定应该展开成什么。",
    inputs:
      "题干给出产生式和开始符号。逐格读 M[行,列]，写可用产生式的右部，无可用产生式时按题目约定标记。",
    terms:
      "行表示待展开的非终结符，列表示下一个输入符号。ε 表示不消耗输入，# 表示输入结束。FIRST 看候选式能以什么开头，FOLLOW 看左部后面能接什么。",
    use: "已知文法，要构造 LL(1) 预测分析表或判断填表冲突。",
    steps: [
      "先圈出能推出空串的候选式，求出各候选式的 FIRST。",
      "对 A → α，把 α 填到 A 行、FIRST(α) 中各非空终结符对应的列。",
      "若 α 可空，还要把 α 填到 FOLLOW(A) 中各符号对应的列。",
    ],
    check: "ε 不占输入列。同一格出现两个不同候选式时应报告冲突，不能任选一个。",
  },
  nfa: {
    plain:
      "把同一时刻可能到达的全部位置装进一个集合。这个集合就是确定化后的一个状态。",
    inputs:
      "题干给出初态和带标记的边。先看不读字符能走到哪里，再看读指定字符后能走到哪里。",
    terms:
      "ε 边允许不读字符就转移。ε 闭包是从一组状态沿零条或多条 ε 边能到达的全部状态。DFA 的一次转移只能指向一个集合。",
    use: "已知非确定有限自动机的转移边，用子集构造法转成 DFA。",
    steps: [
      "从初态开始求 ε 闭包，保留初态本身。",
      "对集合里每个状态查指定字符的出边，合并所有落点，再求 ε 闭包。",
      "将新集合加入待处理队列，直到不再出现新集合。包含原接受态的集合为接受态。",
    ],
    check: "重复集合只编号一次。要求完整 DFA 时，空集也要作为陷阱状态处理。",
  },
};

export function guidance(c, lesson, q) {
  const card = coaching[lesson.method];
  if (!card)
    return [
      {
        title: "第一步",
        text:
          methods[lesson.method]?.[3] ||
          "先回忆原文中对这个词的定义。若看过原文，再换一道题独立验证。",
      },
    ];
  const hints = [
    { title: "用白话读题", text: card.plain },
    {
      title: "已知与所求",
      text: card.inputs + " 本题要填的是 " + q.fields.join("、") + "。",
    },
    { title: "术语速查", text: card.terms },
    { title: "动手第一步", text: card.steps[0] },
  ];
  const ex = lesson.example;
  if (
    ex &&
    questionKey(ex) !== questionKey(q) &&
    !c.reserved?.includes(questionKey(ex))
  ) {
    hints.push({
      title: "同类例题",
      text: [
        ex.prompt,
        ...ex.steps,
        ex.fields.map((f, i) => f + " = " + ex.answers[i]).join("，"),
      ].join(" "),
    });
  }
  return hints;
}
