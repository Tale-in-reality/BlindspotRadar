// Answer keys stay on the server. The second question changes a condition
// without reusing an answer from the student's exercise.
const conditions = {
  timerPeriod: [
    [
      "保持输入时钟不变，PSC 从 2 改成 5，计数频率怎样变？",
      ["变成原来的两倍", "降为原来的一半"],
      1,
      "实际分频数由 3 增至 6。",
    ],
    [
      "每拍长度不变，ARR 从 3 改成 7，周期怎样变？",
      ["恰好翻倍", "变为原来的 7/3"],
      0,
      "每轮由 4 拍变为 8 拍。",
    ],
    [
      "计数时钟从 1 MHz 降至 250 kHz，拍数不变，周期怎样变？",
      ["缩为四分之一", "增为四倍"],
      1,
      "拍数不变，总时间与计数频率成反比。",
    ],
  ],
  nfa: [
    [
      "从甲到乙、乙到丙都是 ε 边，丙到丁需要读 b。从甲不读字符能到哪里？",
      ["甲、乙、丙", "甲、乙、丙、丁"],
      0,
      "可以连续走 ε 边，到丁需要额外读 b。",
    ],
    [
      "仅有 1 经 a 到 2，2 经 ε 到 3，3 经 a 到 4。从 1 读一个 a 后呢？",
      ["2、3、4", "2、3"],
      1,
      "走完一次 a 边后只能再走 ε 边。",
    ],
  ],
  first: [
    [
      "若 X 只能推出 x，Y 可空，FIRST(XY) 包含空串吗？",
      ["不包含", "包含"],
      0,
      "串的每个符号都能消失时，整个串才可空。",
    ],
    [
      "若 U → V W 且 W 可空，FOLLOW(U) 中的终结符要加入 FOLLOW(V) 吗？",
      ["不用", "要加入"],
      1,
      "V 右边的整个后缀可以消失，能跟在 U 后的符号也能跟在 V 后。",
    ],
  ],
  ll: [
    [
      "查 M[B,u] 时，B 的两个候选式都能以 u 开头，可以任选一个吗？",
      ["不能，表项冲突", "能，选较短的"],
      0,
      "同一格有多个适用候选式就出现 LL(1) 冲突。",
    ],
    [
      "B → ε，且 z 不属于 FOLLOW(B)，能把这条产生式放进 M[B,z] 吗？",
      ["能", "不能"],
      1,
      "空产生式只放入左部的 FOLLOW 对应列。",
    ],
  ],
  spool: [
    [
      "单台先来先服务，当前还要 3 秒，队列另有 4 秒任务，自己要 6 秒。要等多久？",
      ["7 秒", "13 秒"],
      0,
      "等待只包括开始前的 3 + 4 秒。",
    ],
    [
      "先来先服务，前方 4 秒，自己 3 秒，随后又来 5 秒任务。自己多久完成？",
      ["12 秒", "7 秒"],
      1,
      "后到的作业不插队，完成时间只加上自己的服务时长。",
    ],
  ],
  cache: [
    [
      "按字节编址，主存容量翻倍，Cache 和块大小不变，标记位怎样变？",
      ["多一位", "不变"],
      0,
      "地址多一位，索引与偏移不变，多出的一位归标记。",
    ],
    [
      "直接映射，数据容量不变，块大小翻倍。索引位怎样变？",
      ["多一位", "少一位"],
      1,
      "行数减半，选择行少用一位。",
    ],
    [
      "每块 16 B，从按字节编址改成按 4 B 的字编址，块内偏移用几位？",
      ["2 位", "4 位"],
      0,
      "一块只有 4 个可寻址的字，选择其中一个只需两位。",
    ],
  ],
  series: [
    [
      "两个正电阻改为并联，还能直接相加求总阻值吗？",
      ["不能", "能"],
      0,
      "分支出现后电流分流，串联相加不再适用。",
    ],
    [
      "理想电源电压不变，串联总电阻翻倍，电流怎样变？",
      ["翻倍", "减半"],
      1,
      "电压不变，电流与总阻值成反比。",
    ],
    [
      "串联的两个电阻都翻倍，电源电压保持不变，第二个电阻分压怎样变？",
      ["不变", "翻倍"],
      0,
      "电流减半，电阻翻倍，分压不变。",
    ],
  ],
  cacheTime: [
    [
      "查询 2 ns，未命中总时间 12 ns 已含查询，未命中率 10%。平均访问时间是多少？",
      ["3 ns", "3.2 ns"],
      0,
      "未命中额外代价只有 10 ns。每次的 2 ns 不能重复计算。",
    ],
  ],
  stack: [
    [
      "空栈先压甲再压乙，弹出一次，再压丙。现在弹出的是谁？",
      ["甲", "丙"],
      1,
      "乙已弹出，丙是最后一个尚未弹出的元素。",
    ],
  ],
};

const probes = {
  cache: [
    [
      "地址 18 位，直接映射行索引 6 位，块内偏移 4 位。标记用几位？",
      ["12 位", "8 位"],
      1,
      "标记位数为 18 − 6 − 4。",
    ],
    [
      "直接映射，数据容量 2 KB，每块 32 B，1 KB = 1024 B。索引需要几位？",
      ["6 位", "64 位"],
      0,
      "容量先换成 2048 B。共 64 行，用 6 位编码行号。",
    ],
    [
      "按字节编址，每块 8 B，块内偏移需要几位？",
      ["8 位", "3 位"],
      1,
      "偏移量为 0 至 7，三位足够。",
    ],
  ],
  series: [
    [
      "两只 3 Ω 和 5 Ω 的理想电阻串联，总电阻是多少？",
      ["2 Ω", "8 Ω"],
      1,
      "串联没有分支，两段阻值相加。",
    ],
    [
      "串联总电阻为 6 Ω，理想电源 12 V，流过每只电阻的电流是多少？",
      ["2 A", "1 A"],
      0,
      "单一路径各段电流都等于总电流。",
    ],
    [
      "直流电流 2 A 通过 4 Ω 电阻，电压降是多少？",
      ["2 V", "8 V"],
      1,
      "该段压降等于电流乘该段阻值。",
    ],
  ],
  cacheTime: [
    [
      "单级串行查询，每次查 Cache 都需 2 ns，未命中才追加 50 ns。命中时要多久？",
      ["0 ns", "2 ns"],
      1,
      "每次访问都要查询。",
    ],
  ],
  stack: [
    [
      "按甲、乙、丙的顺序入空栈，先弹出谁？",
      ["丙", "甲"],
      0,
      "最后入栈的元素先出栈。",
    ],
  ],

  timerPeriod: [
    [
      "输入 12 MHz，PSC = 5。计数时钟是多少？",
      ["2 MHz", "2.4 MHz"],
      0,
      "要除以 5 + 1。",
    ],
    [
      "从零计数，ARR = 19。溢出相隔多少拍？",
      ["19", "20"],
      1,
      "把零计入后是 20 拍。",
    ],
    [
      "计数频率为 500 kHz，10 拍多长？",
      ["20 μs", "5 μs"],
      0,
      "每拍是 2 μs，10 拍为 20 μs。",
    ],
  ],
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
const alternatives = {
  概念不清: "合上例题，用自己的话说出关键术语，再做第一步自检。",
  用错方法: "先写出适用条件，指出题目中满足每个条件的证据。",
  漏看条件: "把题干的限制逐项打勾，再从头重算。",
  书写或计算失误: "逐项抄回中间结果，与原题逐字符核对。",
};
function focusOf(method, { name, answer }) {
  switch (method) {
    case "timerPeriod":
      return name.includes("时钟") ? 0 : name.includes("次数") ? 1 : 2;
    case "cache":
      return name.includes("标记") ? 0 : name.includes("索引") ? 1 : 2;
    case "series":
      return name.includes("电阻") ? 0 : name.includes("电流") ? 1 : 2;
    case "nfa":
      return name.includes("初始 ε") ? 0 : 1;
    case "first":
      return name.startsWith("FOLLOW") ? 1 : 0;
    case "ll":
      return answer === "ε" ? 1 : 0;
    case "spool":
      return name.includes("完成") ? 1 : 0;
    default:
      return 0;
  }
}
function prompt(row) {
  return row && { question: row[0], choices: [...row[1]] };
}
export function diagnose(l, prev) {
  const groups = new Map();
  for (const e of l.result.errors) {
    const focus = focusOf(l.method, e);
    if (!groups.has(focus)) groups.set(focus, []);
    groups.get(focus).push(e);
  }
  const [primary, ...additional] = [...groups].map(([focus, errors]) =>
    ({ ...diagnoseStep(l.method, focus, errors, prev), errorIndex: l.result.errors.indexOf(errors[0]) }));
  // Keep the first step at the original location for saved single-step attempts.
  if (additional.length) primary.additional = additional;
  return primary;
}

function diagnoseStep(method, focus, errors, prev) {
  const e = errors[0];
  const repeated = !!prev?.errors?.some(
    (x) =>
      errors.some(y => x.name === y.name) ||
      (method === "ll" &&
        x.name.startsWith("M[") &&
        (x.answer === "ε") === (e.answer === "ε") &&
        (x.answer === "×") === (e.answer === "×")),
  );
  const probe = prompt(probes[method]?.[focus]);
  return {
    cause: "待核实",
    probe,
    repeated,
    field: errors.map(x => x.name).join("、"),
    focus,
    advice: probe
      ? "先核对基础规则，再判断条件变化后的结果。"
      : "对照参考步骤复算，记录自己的判断，再换题验证。",
    options: Object.keys(alternatives),
  };
}
function recommendation(d) {
  if (d.corrected) return alternatives[d.corrected];
  if (!d.proof) return d.advice;
  if (!d.conditionProof) return "再做一道条件变化题，单次判断不能确定错因。";
  if (!d.proof.pass) return d.proof.why + " 先复习这条规则，再用不同的题核验。";
  if (!d.conditionProof.pass)
    return d.conditionProof.why + " 请对比两题适用条件，再独立换题。";
  return "两道小测均答对。核对原题的读题与运算过程，再用独立新题检验。";
}
export function diagnosisStep(root, step = 0) {
  const d = step === 0 ? root : root?.additional?.[step - 1];
  if (!Number.isInteger(step) || !d) throw Error("请从当前错题选择错步");
  return d;
}

export function reviseDiagnosis(c, cause, choice, stage = "rule", attemptId, step = 0) {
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
  if (
    !attempt ||
    !r.attemptId ||
    (attemptId !== undefined && attemptId !== r.attemptId) ||
    c.reserved?.includes(attempt.key)
  )
    throw Error("原记录已不可用");
  const d = { ...diagnosisStep(r.diagnosis, step) };
  if (choice === undefined) d.corrected = cause;
  else {
    const second = stage === "condition";
    const row = (second ? conditions : probes)[l.method]?.[d.focus];
    const item = second ? d.condition : d.probe;
    if (
      !row ||
      !["rule", "condition"].includes(stage) ||
      ![0, 1].includes(choice) ||
      (second ? !d.proof || d.conditionProof : d.proof) ||
      item?.question !== row[0] ||
      JSON.stringify(item.choices) !== JSON.stringify(row[1])
    )
      throw Error("诊断小题已完成或不适用");
    const proof = { choice, pass: choice === row[2], why: row[3] };
    if (second) {
      d.conditionProof = proof;
      d.cause =
        !d.proof.pass && !proof.pass
          ? "概念不清"
          : d.proof.pass && !proof.pass
            ? "用错方法"
            : "待核实";
    } else {
      d.proof = proof;
      d.condition = prompt(conditions[l.method]?.[d.focus]);
      d.cause = "待核实";
    }
  }
  d.advice = recommendation(d);
  r.diagnosis = step === 0 ? d : {
    ...r.diagnosis, additional: r.diagnosis.additional.with(step - 1, d),
  };
  attempt.diagnosis = r.diagnosis;
}

// Derive links from the visible history after source filtering. A later hold,
// course edit or scope change must also withdraw its evidence.
export function diagnosisHistory(history) {
  const next = new Map();
  const result = history.slice();
  for (let i = history.length - 1; i >= 0; i--) {
    const a = history[i];
    if (
      !a.valid ||
      !a.verified ||
      !a.source?.revision ||
      !a.key ||
      !a.attemptId ||
      !probes[a.method]
    )
      continue;
    const key = a.source.revision + "|" + a.method;
    const b = next.get(key);
    function validated(d) {
      if (!d.proof) return d;
      const sameStep = b.errors.some((e) => focusOf(a.method, e) === d.focus);
      const validation = {
        attemptId: b.attemptId,
        at: b.at,
        sameStep,
        correct: b.errors.length === 0,
      };
      const advice = sameStep
        ? "在新题里再次出错，请先复习这一步，核对条件后再换题。"
        : validation.correct
          ? "新题已答对，请按计划间隔复测。"
          : "本步已通过，请针对新题的其他错步补习。";
      return { ...d, validation, advice };
    }
    if (a.diagnosis && b && b.key !== a.key && b.at >= a.at) {
      const d = validated(a.diagnosis);
      result[i] = { ...a, diagnosis: d.additional
        ? { ...d, additional: d.additional.map(validated) }
        : d };
    }
    if (
      a.independent &&
      a.confidence >= 3 &&
      !a.repeat &&
      !a.helpLevel &&
      !a.promptSeen &&
      !a.answerSeen &&
      !a.hintUsed &&
      !a.reviewed &&
      !a.solution &&
      !a.manual
    )
      next.set(key, a);
  }
  return result;
}
