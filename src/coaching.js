import { calculationTeaching } from "./calculation-teaching.js";
import { isolation } from "./papers.js";
import { units } from "./units.js";
import { methods } from "./methods.js";
import { questionKey } from "./questions.js";

// These cards describe the task, never a particular question's solution.
export const coaching = {
  ...Object.fromEntries(Object.entries(units).map(([key,{plain,inputs,terms,use,steps,check}]) =>
    [key,{plain,inputs,terms,use,steps,check}])) ,
  cache: {
    plain: "主存、数据容量和块大小先统一成字节。再问三个问题：块内哪个字节、查哪一行、是不是要找的块。",
    inputs: "先把主存容量、Cache 数据容量与块大小换成字节，区别位置数和位数。",
    terms: "按字节编址时，n 位可区分 2ⁿ 个字节位置。KB 和 MB 分别按 2¹⁰ 和 2²⁰ 字节计算。",
    use: "直接映射、按字节编址且容量和块大小都是二的幂。",
    steps: ["用主存地址总位数减去行索引位和块内偏移位。", "用数据容量除以块大小得到行数，再换成行编号的位数。", "将块内字节数写成二的幂，指数才是偏移位数。"],
    check: "从偏移、索引到标记依次算，三段位数之和应等于主存地址位数。",
  },
  series: {
    plain: "同一条支路上各处电流相等，电源电压由各电阻分担。",
    inputs: "区分电源电压和某一只电阻两端的电压。",
    terms: "电阻 R 用欧姆，电压 U 用伏特，电流 I 用安培；欧姆定律为 U = IR。",
    use: "理想直流电源与两只串联电阻，中间没有分流。",
    steps: ["将串联的两只电阻相加。", "用电源电压除以总电阻。", "把同一支路的电流乘以指定的那只电阻。"],
    check: "分别求两段电压，相加应等于电源电压。",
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

// Independent miniature cases. Never construct an example from the current answers.
const bridges = {
  stagedMotion: ['分清速度、时间和路程，在每段交接处标出速度。','骑车加速后保持匀速，车并没有停下来。加速度为零不等于速度为零。'],
  mixedCircuit: ['先找出分流和汇合的节点，再区分串联与并联。','两盏不同阻值的灯并联时，两端电压相同，但电流并不相同。'],
  reuseValue: ['先区分读取变量和写回变量。','把温度抄在纸上后，室温变化并不会改变纸上的数。'],
  compilerPorts: ['分清语言、平台和翻译路线。','如果只支持一个指定平台，新增一种语言就不必为所有其他平台写模块。'],
  tokenPattern: ['先圈出必需的首字符和完整后缀。','规则要求首字为 b 时，ab 中的 b 是子串却不是匹配前缀。'],
  treeWitness: ['能识别左右子表达式和最后执行的运算。','有两份展开记录但每个节点的孩子相同，仍是同一棵树。'],
  handleStep: ['先区分产生式的左部和右部。','两处字符都能匹配同一条规则，并不说明两处都可作为这一步的句柄。'],
  wordCount: ['先确定哪些位置允许重复取值。','从两种字符中选两个不同字符，第一位选完后只剩一种，不能按允许重复的算法计算。'],
  pageAddress: ["会做带余除法，区分页号和页框号。", "一本书每页十个字，从零编号。编号十的字已经在下一页的开头，不能把偏移写成十。"],
  blockLeaders: ["区分发出跳转的行、跳转目标和跳转的下一行。", "即使一条无条件跳转使下一行不可达，只要题目要求保留全部指令，下一行仍须另起一块。"],
  quadruples: ["能按优先级拆出子表达式，区分左右操作数。", "甲减乙与乙减甲通常不同。即使先算出了右子树，也不能把它放进左操作数的位置。"],
  cache: ["分清字节数、行数与编号所需的二进制位数。", "抽屉从 0 编到 7，只需三位二进制编号，并不需要八位。先数位置，再取指数。"],
  series: ["看清电路有没有分支，再分清整段和局部的电压。", "同一电流流过两只阻值不同的串联电阻时，大电阻分到的电压更高，不能平分电源电压。"],
  nfa: ["先会沿有向边找落点，并区分读字符与不读字符。", "只有 H 经 ε 到 J、J 经 t 到 K。没读输入时可以到 J，却不能到 K：第二条边要消耗字符。"],
  first: ["先判断一个符号串能否整体消失。", "若 D 可空，串 Dp 仍不能消失。不能因为首项可空就把空串加入整串的 FIRST。"],
  ll: ["先分清候选式的 FIRST 和左部的 FOLLOW。", "若 T 只有空产生式，且 FOLLOW(T) 只有 p，那么看到 q 不能自动选空产生式；可空不等于任意列都能填。"],
  spool: ["在时间轴上标出提交、开印和印完三个时点。", "队列里没有人，但机器还在出纸。队列为空不代表设备空闲，要核对当前任务的剩余量。"],
  compiler: ["会按括号和乘法优先级代入，并区分一次相等与恒等。", "两种计费方式一件都收十元，第二件却只有一家打折。一个样本吻合不能证明处处相同。"],
  grammarType: ["分清箭头左右部和两类符号，逐条检查整套规则。", "P→kQ 与 Q→Pr 各自线性，合在一起却方向不一，不能按统一右线性处理。"],
  lrStep: ["把状态栈和未读输入分开记录。", "按 D→uvw 归约时，右部有三个符号。即使规则编号是九，也不是弹九次；编号只用来找规则。"],
  testPartitions: ["先会判断端点能否取到，再按整数划分类别。", "要求整数大于二十，测十九和二十仍只覆盖了同一类无效输入。两个测试值未必代表两类。"],
  decisionCoverage: ["逐个判定记录真、假出口，再去重。", "两次都让第一项为真、第二项为假，虽然全表出现了真和假，每一列仍各缺一个出口。"],
  staticNat: ["先认清报文方向以及哪一端是本地主机。", "外部两台主机分别给同一内部主机回信。若连发件人地址也改成同一个地址，就分不出回信来自谁了。"],
  viable: ["会按当前位置和下一个符号查有向边。", "某状态读同一个符号还能回到自身。位置没变，输入却已前进，轨迹不能按状态名称去重。"],
  derivation: ["会找指定方向上第一个可改写的非终结符。", "若 D→p，在 DqD 上做一次最左改写只得到 pqD，不能把两处一起替换。"],
  ambiguity: ["区分树的结构和生成它的先后顺序。", "同一棵树先展开左孩子或先展开右孩子，节点关系完全没变。两条改写记录未必是两棵树。"],
  syntaxFrontier: ["先分清有孩子的内部节点和没有孩子的叶子。", "P[Q[t]u] 里 Q 有孩子，虽然比 t 更靠左，也不能把 Q 当成叶子读进前沿。"],
  lexicalScan: ["先辨别合法的单词起点和允许的后续字符。", "若数字可跟在字母后，m7 是一个名字，m 7 却被空格分开。不能先删空格再切词。"],
  frontCheck: ["区分字符是否合法、排列是否合规和名字是否声明。", "一个名字拼写合法却没有声明，这不是拼写错误。只有前面的检查通过，才轮到查声明。"],
  wordJoin: ["分清串的顺序、重复次数和字符个数。", "用纸片排出红蓝，重复整组会得到红蓝红蓝，而不是红红蓝蓝。长度相等也可能次序不同。"],
  precedenceStep: ["分清栈内的终结符与向前看的输入符号。", "若表中甲对乙是小于，乙对甲是大于，交换行列就会得到相反动作。不能只看这两个符号是否出现。"],
};
export function bridgeFor(method, blocked) {
  const [prerequisite, counterexample] = bridges[method] ?? [];
  return Object.fromEntries(Object.entries({prerequisite,counterexample})
    .filter(([, text]) => text && !blocked(text)));
}

// Preserve step positions: guided feedback and remediation address a specific step.
export function cardFor(method, q) {
  return coaching[method] ?? calculationTeaching(method, q)?.card;
}
export function foundation(method, blocked, q) {
  const card = cardFor(method, q);
  if (!card || !blocked(JSON.stringify(card))) return card;
  const safe = value => blocked(value) ? "本项暂不可用，请对照本节原文。" : value;
  const filtered = Object.fromEntries(Object.entries(card).map(([k,v]) =>
    [k, Array.isArray(v) ? v.map(safe) : safe(v)]));
  if (!blocked(JSON.stringify(filtered))) return filtered;
}

export function firstMove(method,card) {
  if (method === "staticNat") return "先画报文方向箭头，标出映射表描述的是哪一端，另一端是否属于本地网络？";
  if (method === "cache") return card?.steps[2];
  return card?.steps[0];
}
export function guidance(c, lesson, q, blocked = isolation(c.files || [])) {
  const hints = candidateHints(c,lesson,q).filter(h => !blocked(JSON.stringify(h)));
  return hints.length && !blocked(JSON.stringify(hints)) ? hints :
    [{title:"提示",text:"本题暂无可用提示，请核对已知条件。"}];
}
function candidateHints(c, lesson, q) {
  const card = cardFor(lesson.method, q);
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
    { title: "动手第一步", text: firstMove(lesson.method,card) },
  ];
  const ex = lesson.example;
  if (
    ex && !ex.unverified &&
    questionKey(ex) !== questionKey(q) &&
    !c.reserved?.includes(questionKey(ex))
  ) {
    // Distinct prompts can have identical answers, especially classification tasks.
    // Offer a comparison exercise, not a key to copy into the current fields.
    hints.push({
      title: "同类例题",
      text: `${ex.prompt} 对照两题，圈出变化的条件。先试算这道例题，再按这条规则核对：${card.check}`,
    });
  }
  return hints;
}
