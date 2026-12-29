import { calculationTeaching } from "./calculation-teaching.js";
import { isolation } from "./papers.js";
import { units } from "./units.js";
import { coaching, bridgeFor } from "./coaching.js";

// These checks teach a decision, not an answer from the independent question pool.
const paths = {
  ...Object.fromEntries(Object.entries(units).map(([key,u]) =>
    [key,{need:u.inputs,boundary:u.use,deep:u.deep,contrast:u.contrast,checks:u.checks}])) ,
  cache: {
    need: "地址要唯一定位一个字节，先看块内，再看行，最后核对标记。",
    boundary: "组相联用组号而非行号，按字编址也要先调整位置数。",
    deep: "每行放一块，行数乘块大小得到数据容量。主存地址除去这两段后剩下的高位用来比较标记。",
    contrast: "找书时先看架号，再核对书名，最后翻到页码。架号相同不能保证是同一本书。",
    checks: [
      ["同一行的不同主存块靠哪段区分？", ["标记", "偏移"], 0, "行相同不代表主存块相同。"],
      ["容量不变，块变大，行数怎么变？", ["增多", "减少"], 1, "行数等于容量除以块大小。"],
      ["偏移定位的是哪里？", ["块内位置", "行号"], 0, "偏移不跨块。"],
    ],
  },
  series: {
    need: "先确认流过两只电阻的是同一电流，才能从总量反推局部电压。",
    boundary: "有分支时不能把各支路的电阻直接相加。",
    deep: "两段电压相加得到总电压，把每段写成电流乘电阻，再提取公共电流，就得到等效电阻。",
    contrast: "把两段看成两道连续的坡，经过它们的车流相同，各段高度差加起来才是总落差。",
    checks: [
      ["串联增加一个正电阻，总电阻怎么变？", ["变小", "变大"], 1, "串联电阻相加。"],
      ["中间没有支路，两段电流如何？", ["相等", "按阻值分配"], 0, "稳态时中间节点不积累电荷。"],
      ["相同电流下哪段分压更高？", ["小电阻", "大电阻"], 1, "电压与电阻成正比。"],
    ],
  },
  nfa: {
    need: "先分清读一个字符和不读字符，否则会把两次转移合成一步。",
    boundary: "题目若要求最小化，还需划分等价状态；确定化本身不保证状态最少。",
    deep: "设当前集合为 S。先对 S 的所有 a 边取并集，再对并集求 ε 闭包。每步结束时，集合恰好表示读完该前缀后所有可能的位置。",
    contrast:
      "画两栏：左栏写不读字符的位置，先写起点；右栏只写读一次字符的落点，再沿免费边扩展。两栏不能直接合并。",
    checks: [
      [
        "门口没有免费通道。还没读任何字符时，起点算可达吗？",
        ["不算，必须走过边", "算，允许走零条边"],
        1,
        "闭包包含集合本身，即使没有 ε 边。",
      ],
      [
        "读完一个字符落到某点，那里还有 ε 边，应该怎么办？",
        ["沿 ε 边补齐可达点", "再读一次相同字符"],
        0,
        "一次转移只消耗一个输入字符。",
      ],
    ],
  },
  first: {
    need: "先判断一个符号能否消失，才能知道后面的字符有没有机会排到最前面。",
    boundary:
      "求 FIRST 看能以什么开头，求 FOLLOW 看它右边能接什么；不要把两者混成一套规则。",
    deep: "逐轮把新符号并入集合，直到没有新增元素。FOLLOW 的传播沿可空后缀向左部追溯。",
    contrast:
      "用一张纸遮住产生式左部。先看目标符号右边，右边可全部消失时再揭开左部，继承它的 FOLLOW。",
    checks: [
      [
        "若前一个符号可空，求整个串的 FIRST 时还要看后一项吗？",
        ["要", "不用"],
        0,
        "前项消失，后一项就可能成为开头。",
      ],
      [
        "右侧后缀可空，FOLLOW 应当补什么？",
        ["空串本身", "产生式左部的 FOLLOW"],
        1,
        "空串不是一个实际跟随的输入符号。",
      ],
    ],
  },
  ll: {
    need: "先会算 FIRST 和 FOLLOW。它们分别决定普通候选式和可空候选式要填到哪些列。",
    boundary: "同一格出现两条不同产生式时有冲突，不能靠任选一条消除冲突。",
    deep: "预测集合由候选式 FIRST 的非空部分组成。若候选式可空，再并入左部 FOLLOW。相同左部的各预测集合应两两不交。",
    contrast:
      "把每个候选式单独写在卡片上，用输入字符作抽屉标签。可空卡片还要放进后继字符的抽屉。一个抽屉挤进两张不同卡片就要报冲突。",
    checks: [
      [
        "预测表的行表示什么？",
        ["输入符号", "待展开的非终结符"],
        1,
        "先找待展开符号对应的行。",
      ],
      [
        "候选式可空时，还需检查哪些列？",
        ["左部 FOLLOW 的各列", "专门的 ε 列"],
        0,
        "空串不消耗输入，不是输入列。",
      ],
    ],
  },
  spool: {
    need: "先分清提交、开始打印和打印完成，否则会把排队时间当成全部耗时。",
    boundary: "只有一台、按到达顺序、不插队时才能直接累加前方的工作量。",
    deep: "数据先落到输出井，打印进程异步取出。物理设备仍串行服务，共享的是提交入口而非同时出纸。",
    contrast:
      "画时间轴：现在 → 前方印完 → 自己印完。第一段是等待，前两段相加才是完成时间。",
    checks: [
      [
        "自己的打印时间是否属于自己的等待时间？",
        ["不属于", "属于"],
        0,
        "开始服务时，等待就结束了。",
      ],
      [
        "先来先服务时，自己之后到达的请求会推迟自己吗？",
        ["会", "不会"],
        1,
        "后到请求排在自己后面。",
      ],
    ],
  },
};
function lessonQuestion(l) {
  return l.session || l.stage === "result" || l.result || l.remedy
    ? l.questions?.[l.index % l.questions.length] : l.example;
}
export function pathway(l, p, blocked = () => false, q = lessonQuestion(l)) {
  const teaching = calculationTeaching(l.method, q);
  const path = teaching?.path ?? paths[l.method];
  if (!path) return;
  const card = teaching?.card ?? coaching[l.method];
  const notation = [];
  if (["first", "ll"].includes(l.method) && p.text.includes("$"))
    notation.push(
      "资料出现 $，本练习用 # 表示输入结束。请在原文确认 $ 的含义，作答按本题约定。",
    );
  if (/[εϵ]/.test(card.terms) && /[ϵλ]/.test(p.text))
    notation.push(
      "原文含 ϵ 或 λ，本练习用 ε 表示空串。符号不一定等义，请核对原文。",
    );
  const index = l.remedy?.focus ?? 0;
  const result = {
    ...path,
    notation,
    checks: path.checks
      .map(([question, choices, answer, why], i) => ({
        question,
        choices,
        answer,
        why,
        index: i,
      }))
      .filter(item => !blocked(JSON.stringify(item)))
      .sort((a, b) => Number(b.index === index) - Number(a.index === index)),
  };
  const enriched = { ...result, ...bridgeFor(l.method, blocked) };
  if (!blocked(JSON.stringify(enriched))) return enriched;
  if (!blocked(JSON.stringify(result))) return result;
}
const alternatives = {
  概念不清: "合上例题，用自己的话说出关键术语，再做第一步自检。",
  用错方法: "先写出适用条件，指出题目中满足每个条件的证据。",
  漏看条件: "把题干的限制逐项打勾，再从头重算。",
  书写或计算失误: "逐项抄回中间结果，与原题逐字符核对。",
};
const probes = {
  cache: [
    ["只扩大主存，块大小和行数不变，哪段需要加长？", ["行索引", "标记"], 1, "新增的主存高位要参与标记比较。"],
    ["行数翻倍，行号位数如何变化？", ["加一位", "翻倍"], 0, "多一位就能区分两倍的位置。"],
    ["块不变，只增加行数，块内偏移呢？", ["变长", "不变"], 1, "块内位置数没有变化。"],
  ],
  series: [
    ["两只相同正电阻串联，等效电阻是单只的多少？", ["两倍", "一半"], 0, "同一电流下两段电压相加。"],
    ["总电压不变，串联电阻增加，电流怎样变？", ["增大", "减小"], 1, "电流和总电阻成反比。"],
    ["求第一段电压，应把电流乘以什么？", ["第一段电阻", "总电阻"], 0, "量要对应同一段。"],
  ],
  ...Object.fromEntries(Object.entries(units).map(([key,u]) => [key,u.probes])),
  nfa: [
    [
      "只存在 P 到 Q 的 ε 边。从 P 出发不读输入，哪些状态可达？",
      ["仅 Q", "P 和 Q"],
      1,
      "走零步也算可达，闭包不是只收集新状态。",
    ],
    [
      "读入一个字符后有两个可能落点，下一步保留哪个？",
      ["合并两个落点，再求闭包", "只选编号较小的落点"],
      0,
      "不能把非确定选择提前丢掉。",
    ],
  ],
  first: [
    [
      "X 能推空串，Y 只能推出 u。FIRST(XY) 一定含什么？",
      ["空串", "u"],
      1,
      "X 可消失，但整个串未必可空。",
    ],
    [
      "若有 U → V z，FOLLOW(V) 一定包含什么？",
      ["z", "空串"],
      0,
      "看 V 右侧紧跟的终结符。",
    ],
  ],
  ll: [
    [
      "栈顶为 B，下个输入为 k。查哪个表项？",
      ["M[k,B]", "M[B,k]"],
      1,
      "行找栈顶非终结符，列找输入。",
    ],
    [
      "B 可直接推出空串且 k 属于 FOLLOW(B)，空产生式应否放入 M[B,k]？",
      ["应放入", "不放入"],
      0,
      "可空候选式需要查 FOLLOW。",
    ],
  ],
  spool: [
    [
      "打印机还要工作 6 秒，等待队列为空。现在提交能立刻打印吗？",
      ["能", "不能"],
      1,
      "等待队列不含正在执行的作业。",
    ],
    [
      "等待 3 秒，服务 2 秒。从提交到完成多久？",
      ["5 秒", "2 秒"],
      0,
      "完成时刻要把排队和服务两段相加。",
    ],
  ],
};
function safeProbe(l, index, blocked) {
  const probe = (calculationTeaching(l.method, lessonQuestion(l))?.probes ?? probes[l.method])?.[index];
  if (!probe) return;
  const [question, choices, correct, why] = probe;
  if (!blocked(JSON.stringify({question,choices,why})) &&
      !blocked("答案：" + choices[correct])) return probe;
}
// Match observable differences first. These are hypotheses, not a new grader.
function errorSignal(method, q, e, index) {
  const given = String(e.given ?? "").normalize("NFKC").trim();
  const expected = String(e.answer);
  if (q?.kind === "set") {
    const terms = s => new Set(s.replace(/[{}]/g, "").trim().split(/[,、;\s]+/));
    const actual = terms(given), wanted = terms(expected);
    const extra = [...actual].some(x => !wanted.has(x));
    const missing = [...wanted].some(x => !actual.has(x));
    if (!extra && !missing)
      return ["书写或计算失误", "集合元素相符，但分隔或括号格式不同。请用逗号分隔各项。"];
    if (method === "first" && index === 1 && actual.has("ε"))
      return ["概念不清", "把空串列作了后继。检查它能否作为一个实际输入符号出现。"];
    if (method === "nfa" && !index && !extra && !actual.has(q.prompt.match(/初态为 (\d+)/)?.[1]))
      return ["漏看条件", "集合漏了初态。先检查不走任何边时所在的位置。"];
    if (!extra) return ["漏看条件", "已列出的元素都符合，但集合不完整。逐条标记已检查的分支。"];
    if (!missing) return ["用错方法", method === "nfa" ? "多列了状态。核对每条路径实际消耗了几个字符。" : "多列了符号。逐项指明它来自哪条产生式、哪种可空条件。"];
  }
  if (method === "pageAddress" && index === 2 && Number(given) === Number(expected) - Number(q.answers[1]))
    return ["漏看条件", "写到了页框起点，检查原来的页内偏移是否保留。"];
  if (method === "blockLeaders" && index === 1 && given === q.answers[0])
    return ["漏看条件", "只列了跳转目标。检查首行和各条跳转后的下一行。"];
  if (method === "quadruples") {
    const [op,left,right,out] = expected.split(",");
    if (given.replace(/\s/g, "") === [op,right,left,out].join(","))
      return ["用错方法", "左右操作数次序颠倒。对照表达式树检查两侧的位置。"];
  }
  if (method === "ll" && ["ε", "×"].includes(given) && ["ε", "×"].includes(expected))
    return ["概念不清", "空产生式与无可用产生式混用了。前者仍然是一条合法规则。"];
  if (method === "compiler" && index === 2 && given === "等价" && q?.answers[0] === q?.answers[1])
    return ["用错方法", "单次输出相同，但题目问所有输入。试着改变输入，比较两式的变化量。"];
  if (method === "testPartitions" && index < 2 && Math.abs(Number(given) - Number(expected)) === 1)
    return ["漏看条件", "与有效边界相差一个整数。把端点代回，特别检查等号。"];
  if (method === "cache" && index > 0 && Number(given) === 2 ** Number(expected))
    return ["概念不清", "填的是可区分的位置数，题目要的是编号所需位数。"];
  if (/^-?\d+(?:\.\d+)?$/.test(expected)) {
    if (/^-?\d+(?:\.\d+)?\s*(?:秒|页|位|次|%|V|Ω|A|ns|B)$/.test(given) && parseFloat(given) === Number(expected))
      return ["书写或计算失误", "数值相符，但数字栏带了单位。核对量纲后只填数值。"];
    if (Number(given) === -Number(expected) && Number(expected) !== 0)
      return ["书写或计算失误", "绝对值吻合，正负号不同。逐项核对括号与符号。"];
    if (method === "spool" && Number(given) === Number(q?.answers[1-index]))
      return ["用错方法", "填入的是另一栏的时长。区分开始服务与服务结束两个时点。"];
  }
}
function nextAction(d, blocked) {
  const cause = d.corrected || d.cause;
  const base = alternatives[cause];
  const task = d.proof?.pass ? "小测已通过，回到原题，单独重做出错的一栏。" :
    d.proof ? "先看讲义的反例，解释小测里所选做法为什么不成立，再重做错步。" :
    d.repeated ? "这一步再次出错，换一个条件试着找反例。" : "";
  const advice = base + task;
  return !blocked(advice) ? advice : !blocked(base) ? base : "";
}
export function diagnose(l, prev, blocked = () => false) {
  const r = l.result;
  const e = r.errors[0];
  if (!e) return;
  const index = currentField(l, e);
  const repeated = !!prev?.errors?.some(
    (x) =>
      x.name === e.name ||
      (l.method === "ll" &&
        x.name.startsWith("M[") &&
        (x.answer === "ε") === (e.answer === "ε") &&
        (x.answer === "×") === (e.answer === "×")),
  );
  const probe = safeProbe(l,index,blocked);
  const q = l.questions?.[l.index % l.questions.length];
  const signal = errorSignal(l.method, q, e, index);
  const [cause, reason] = signal ?? (repeated ?
    ["用错方法", "上一次也在这一步出错，先检查规则是否适用。"] :
    r.confidence >= 3 ? ["用错方法", "有把握但未答对，尚不能区分选法和执行失误。"] :
    ["概念不清", "现有作答不足以确定原因，先核对基本概念。"]);
  return {
    cause,
    reason: blocked(reason) ? undefined : reason,
    probe: probe ? { question: probe[0], choices: probe[1] } : undefined,
    repeated,
    field: e.name,
    focus: index,
    advice: nextAction({cause,repeated}, blocked),
    options: Object.keys(alternatives),
  };
}
function currentField(l, e) {
  if (Object.hasOwn(units,l.method) || ["cache", "series", "mixedCircuit", "stagedMotion"].includes(l.method))
    return l.questions[l.index % l.questions.length].fields.indexOf(e.name);
  if (l.method === "nfa") return e.name.includes("初始 ε") ? 0 : 1;
  if (l.method === "first") return e.name.startsWith("FOLLOW") ? 1 : 0;
  if (l.method === "ll") return e.answer === "ε" ? 1 : 0;
  return e.name.includes("完成") ? 1 : 0;
}
export function reviseDiagnosis(c, cause, choice) {
  const l = c.lessons[c.active],
    r = l?.result;
  if (
    l?.stage !== "result" ||
    !r?.diagnosis ||
    (choice === undefined && !Object.hasOwn(alternatives, cause))
  )
    throw Error("请从当前错题选择错因");
  const attempt = c.history.findLast(
    (x) => x.attemptId === r.attemptId && x.diagnosis,
  );
  if (!attempt || !r.attemptId || c.reserved?.includes(attempt.key))
    throw Error("原记录已不可用");
  const updated = { ...r.diagnosis };
  const blocked = isolation(c.files || []);
  const probe = safeProbe(l,updated.focus,blocked);
  if (updated.reason && blocked(updated.reason)) delete updated.reason;
  if (!probe) {
    delete updated.probe;
    delete updated.proof;
  }
  if (choice !== undefined) {
    if (
      !probe ||
      updated.proof ||
      ![0, 1].includes(choice) ||
      updated.probe?.question !== probe[0]
    )
      throw Error("诊断小题已完成或不适用");
    const pass = choice === probe[2];
    updated.proof = { choice, pass, why: probe[3] };
    updated.cause = !pass ? "概念不清" : updated.cause === "书写或计算失误" ? updated.cause : "漏看条件";
  } else updated.corrected = cause;
  updated.advice = nextAction(updated, blocked);
  r.diagnosis = updated;
  attempt.diagnosis = updated;
}
