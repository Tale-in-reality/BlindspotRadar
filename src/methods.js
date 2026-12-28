// Every scored exercise below is constructed together with its solution.
export const methods = {
  cacheRole: [
    "Cache 作用与局部性",
    "理解",
    12,
    "先看下一次访问的是同一地址还是相邻地址。前者利用时间局部性，后者利用空间局部性。",
  ],
  cacheMapping: [
    "Cache 映射方式判断",
    "理解",
    15,
    "先数一个主存块可选的行数。只有一行是直接映射，限定在一组内多行是组相联，可选任意行是全相联。",
  ],
  cacheHit: [
    "Cache 命中率",
    "计算",
    15,
    "先核对访问总次数和未命中次数是否来自同一轮统计。命中率等于命中次数除以访问总次数。",
  ],
  cacheTime: [
    "Cache 平均访问时间",
    "计算",
    20,
    "先看未命中时间是否包含查 Cache 的时间。只给额外开销时，平均时间等于命中时间加上未命中率乘额外开销。",
  ],
  cache: [
    "Cache 直接映射",
    "计算",
    25,
    "先统一成字节，2ⁿ 个位置需要 n 位。用块大小算偏移，再用容量除以块大小算行数。",
  ],
  stack: [
    "栈操作",
    "应用",
    15,
    "把栈写成从左到右的序列。入栈写在右边，出栈只删最右一项。",
  ],
  timerPeriod: [
    "定时器向上计数周期","计算",20,
    "先确认输入是定时器时钟。计数时钟为 TIM_CLK ÷ (PSC + 1)，从 0 到 ARR 共计 ARR + 1 次。",
  ],
  series: [
    "串联电路",
    "计算",
    20,
    "同一路径的电流处处相等。串联电阻先相加，再用总电压除以总电阻。",
  ],
  ohm: [
    "欧姆定律",
    "计算",
    15,
    "电压用伏特、电阻用欧姆、电流用安培。先圈出已知的两个量，用 U = IR 求第三个量。",
  ],
  ll: [
    "LL(1) 预测分析表",
    "综合",
    30,
    "先圈出能推出空串的符号。按各候选式能读到的首符号填列，能推出空串时还要看左侧非终结符的 FOLLOW。",
  ],
  firstDefinition: [
    "FIRST 集的定义",
    "记忆",
    8,
    "先区分开头和后继。FIRST 关注能出现在串首的终结符，还要考虑是否能推出空串。",
  ],
  first: [
    "FIRST 与 FOLLOW 集",
    "计算",
    20,
    "FIRST 表示开头可能出现什么，FOLLOW 表示某非终结符后面能紧跟什么。空串 ε 不属于 FOLLOW。",
  ],
  nfa: [
    "NFA 转 DFA",
    "应用",
    25,
    "把一组当前可能状态当成 DFA 的一个状态。每读一个字符，先求所有可达状态的并集，再补 ε 闭包。",
  ],
  spool: [
    "SPOOLing 共享打印机排队",
    "应用", 12,
    "打印请求先进入队列。只有单台打印机按先来先服务、没有插队或额外开销时，等待时间才等于前方剩余工作的总时间。",
  ],
  elasticity: [
    "需求价格弹性",
    "计算",
    15,
    "取需求量相对变化率的绝对值，除以价格相对变化率的绝对值。",
  ],
};
// Only positive, complete forward problems and explicit period equations.
// Configuring a target duration is the inverse problem.
function timerPeriodTask(text) {
  const t = text.replace(/\s+/g, "");
  if (!/定时时间|定时周期|溢出周期|更新周期|计数周期/.test(t) ||
      /中心对齐|中心对称|双向计数|向下计数|重复计数器|外部计数|单脉冲|不考|不计算|无需计算|(?:求|设置|配置|确定)(?:出|解)?(?:寄存器)?(?:ARR|PSC)/i.test(t)) return false;
  const equation = /(?:\(ARR\+1\)[*×·]\(PSC\+1\)|\(PSC\+1\)[*×·]\(ARR\+1\))[\/÷]f?TIM_CLK/i;
  if (equation.test(t)) return true;
  const clock = t.match(/(?:TIM_CLK|定时器时钟|定时器输入频率)(?:=|为)(\d+(?:\.\d+)?)[kM]?Hz/i);
  const psc = t.match(/PSC(?:=|为)(\d+)(?![\d.+\-*/])/i);
  const arr = t.match(/ARR(?:=|为)(\d+)(?![\d.+\-*/])/i);
  return Number(clock?.[1]) > 0 && Number(psc?.[1]) <= 65535 &&
    Number(arr?.[1]) > 0 && Number(arr[1]) <= 4294967295 &&
    /(?:计算|求|多少|多长)[^。！？]{0,100}(?:定时时间|周期)|(?:定时时间|周期)(?:是|为|有)?(?:多少|多长)/.test(t);
}

function mappingTask(t) {
  return /哪种映[射像]|映[射像]方式|(?:判断|是否|辨别).{0,12}(?:直接映[射像]|相联|映[射像]类型)/.test(t);
}

export function detect(text) {
  const t = text.normalize("NFKC");
  if (unsupported(t)) return null;
  if (/打印/.test(t) && !/不考|不涉及|除外/.test(t) &&
      (/(?:spooling|假脱机)/i.test(t) ||
       /(?:单台|一台|1台|单个)/.test(t) && /先来先服务|先到先服务|FCFS|FIFO/i.test(t) && /等待|排队|完成/.test(t))) return "spool";
  if (/cache|高速缓[冲存]/i.test(t)) {
    if (/平均(?:访存|访问|存取)时间|\bAMAT\b/i.test(t)) return "cacheTime";
    if (/命中率|缺失率|失效率/.test(t)) return "cacheHit";
    if (mappingTask(t)) return "cacheMapping";
    if (/作用|用途|局部性|为什么|为何/.test(t)) return "cacheRole";
    if (/直接映[射像]/.test(t)) return "cache";
    return null;
  }
  if (/入栈|出栈|后进先出|先进后出/.test(t) && t.includes("栈")) return "stack";
  if (/LL\s*\(\s*1\s*\)|预测(?:语法)?分析表/i.test(t)) return "ll";
  if (
    /FIRST/i.test(t) &&
    !/FOLLOW|计算|求出|求解|求\s*FIRST/i.test(t) &&
    /定义|含义|概念|什么是|何谓|名词解释|背诵/.test(t)
  )
    return "firstDefinition";
  if (
    /FIRST|FOLLOW/i.test(t) &&
    /文法|产生式|空串|符号|集|求解|求|计算/.test(t)
  )
    return "first";
  if (/NFA|非确定.{0,3}自动机|不确定.{0,3}自动机/i.test(t) && /DFA|确定化|子集构造|化为确定|转(?:换)?为确定/i.test(t))
    return "nfa";
  if (/PSC/i.test(t) && timerPeriodTask(t)) return "timerPeriod";
  if (/串联/.test(t) && /电阻|电流|电压|Ω/.test(t) &&
      !/并联|交流|谐振|寄生|开关管|变换器|浪涌|三极管|二极管|电感|电容|晶体管|非线性|等效串联电阻|分流/.test(t) &&
      /串联电路|电阻.{0,10}串联|串联.{0,8}电阻|Ω.{0,10}串联|串联.{0,10}Ω/.test(t))
    return "series";
  if (/欧姆定律|U\s*=\s*I\s*[·×*]?\s*R\b/i.test(t)) return "ohm";
  if (/需求价格弹性/.test(t)) return "elasticity";
  return null;
}
export function unsupported(t) {
  if (/条件不足|缺少条件|无法确定|信息不足|资料不全/.test(t)) return true;
  if (/(?:不考|不涉及|不讨论|排除|无需计算).{0,8}(?:欧姆定律|串联|栈|需求价格弹性|命中率|平均访存时间)|(?:欧姆定律|串联电路|栈操作|需求价格弹性|命中率).{0,5}(?:不考|除外)/.test(t)) return true;
  if (/栈/.test(t) && /队列|双栈|两[个只]?栈|共享栈|栈满|栈容量|溢出|先进先出|(?:非|不(?:是|按|满足|遵循|符合)?)后进先出/.test(t)) return true;
  if (/需求价格弹性/.test(t) && /中点|弧弹性|点弹性|微分|导数|带符号|保留符号|价格(?:不变|(?:变化|变动)(?:率|幅度)?\s*(?:为|=|是)?\s*(?:零|0(?![\d.])))/.test(t)) return true;
  if (/欧姆定律|U\s*=\s*I\s*[·×*]?\s*R\b|串联/i.test(t) &&
      /欧姆接触|微分形式|自由电子|电导率|电流密度|魏德曼|欧姆定律的解释|微观|非线性|交流|并联|电容|电感|二极管|三极管|晶体管|非纯电阻|闭合电路欧姆定律/.test(t)) return true;
  if (/打印/.test(t) && /抢占|优先级|并行打印|轮转|(?:多|两|[二三四五六七八九十]|[2-9]|\d{2,})\s*台/.test(t)) return true;
  if (/(?:不考|不涉及|不讨论|排除).{0,8}(?:NFA|确定化|FIRST|FOLLOW|假脱机|SPOOLING)|(?:NFA|FIRST|FOLLOW|确定化).{0,4}(?:不考|除外)/i.test(t)) return true;
  if (/(?:只需|只求|仅需|只考).{0,6}(?:最小化|消除左递归)|(?:DFA|确定有限自动机).{0,6}(?:转为|转换为|改为|转成|转|→)\s*(?:NFA|非确定)/i.test(t)) return true;
  if (
    /(?:不(?:讨论|考|是|采用|涉及|讲)|排除|忽略).{0,8}(?:直接映|cache|LL\s*\(1\)|预测分析表)|(?:直接映[射像]|LL\s*\(1\)|预测分析表).{0,4}(?:除外|不考)/i.test(
      t,
    )
  )
    return true;
  if (!/cache|高速缓[冲存]/i.test(t)) return false;
  return (
    /按字编址|多级|两级|二级|三级|\bL[23]\b|并行(?:访存|访问|查询)|(?:浏览器|软件|网页|数据库|HTTP|Redis)\s*(?:的)?(?:缓存|Cache)|是否命中|判断.{0,8}命中情况|替换算法|访问总(?:次数|数)(?:为|=)0(?!\d)/i.test(t) ||
    (/(?:组|全)相联/.test(t) && !mappingTask(t))
  );
}
function grammar(i, table) {
  const x = "adghjkmprtvw"[i],
    y = "bcefilnoqsuz"[i];
  const suffix = i % 2 === 0,
    rhs = suffix ? "A " + y : y + " A";
  const follow = suffix ? y : "#",
    intro =
      "文法 S → " +
      rhs +
      "，A → " +
      x +
      " | ε。S 为开始符号，# 表示输入结束，ε 表示空串。";
  const firstS = suffix ? [x, y].sort().join(",") : y;
  const why = suffix
    ? "A 可空，所以 S 的首符号可能是 " + x + "，也可能是 " + y + "。"
    : "S 必须先读到 " + y + "，不能直接从 A 开始。";
  const after = suffix
    ? "A 后紧跟终结符 " + y + "。"
    : "A 位于右端，继承 FOLLOW(S) 中的结束符 #。";
  if (!table)
    return {
      prompt: intro + " 求下列集合。多个元素用逗号隔开，顺序不限。",
      fields: ["FIRST(A)", "FIRST(S)", "FOLLOW(A)"],
      answers: [x + ",ε", firstS, follow],
      kind: "set",
      steps: ["由 A 的两个候选式得到 " + x + " 和 ε。", why, after],
    };
  const fields = [
    "M[S," + y + "]",
    "M[A," + x + "]",
    "M[A," + follow + "]",
    "M[S," + x + "]",
  ];
  return {
    prompt:
      intro + " 填写预测分析表的指定单元格，只填产生式右部。无可用产生式填 ×。",
    fields,
    answers: [rhs, x, "ε", suffix ? rhs : "×"],
    kind: "grammar",
    steps: [
      why + " 应填入 S 的产生式右部。",
      "看到 " + x + "，选能直接读入它的候选式。",
      after + " 此处用 A → ε，表中没有 ε 输入列。",
      why + (suffix ? " 选择 S 的产生式。" : " 此格为出错项。"),
    ],
  };
}
function problem(key, i) {
  if (key === "timerPeriod") {
    const clock = [48,72,80,96][i % 4], divisor = [1,2,4][i % 3];
    const psc = clock * divisor - 1, arr = 249 + i * 50;
    const count = arr + 1, period = count * divisor;
    return {
      prompt: "STM32 定时器连续向上计数，每次溢出清零，无重复计数。TIM_CLK 为 "+clock+" MHz，PSC = "+psc+"，ARR = "+arr+"。求计数时钟、每周期计数次数和溢出周期，只填数值。",
      kind:"number",
      fields:["计数时钟 / kHz","每周期计数次数","溢出周期 / μs"],
      answers:[String(1000/divisor),String(count),String(period)],
      steps:[
        "计数时钟 = "+clock+" × 1000 ÷ ("+psc+" + 1) = "+(1000/divisor)+" kHz。",
        "从 0 数到 "+arr+"，共 "+count+" 个时钟周期。",
        "每次计数用时 "+divisor+" μs，溢出周期 = "+count+" × "+divisor+" = "+period+" μs。"
      ]
    };
  }
  if (key === "spool") {
    const a = i + 2, b = 2 + (i*3)%7, own = 2 + (i*5)%9;
    const ahead = i % 3 === 2 ? 0 : b;
    return {
      prompt: "SPOOLing 系统中单台打印机先来先服务，每页 1 秒，忽略切换时间。正在打印的作业还剩 " + a + " 页。" +
        (ahead ? "队列中已有一个 " + ahead + " 页的作业。" : "等待队列为空。") +
        "此刻提交 " + own + " 页的新作业，随后又有人提交 8 页。均从此刻计时。",
      fields: ["新作业等待秒数","新作业完成时刻（秒）"],
      answers: [String(a+ahead),String(a+ahead+own)],
      kind: "number",
      steps: ["先印完当前剩余和排在前面的页数：" + a + " + " + ahead + " 秒。后来的作业不插队。","在等待时间上再加自己的 " + own + " 秒。"]
    };
  }
  if (key === "firstDefinition") {
    const [prompt, answer, reason] = [
      [
        "文法符号串能够推出空串时，FIRST 集中应补入哪个符号？用希腊字母表示。",
        "ε",
        "可空表示能推导出长度为零的串，记作 ε。",
      ],
      [
        "表示一个符号串可能以哪些终结符开头的集合叫什么？填大写英文名称。",
        "FIRST",
        "从推导结果的开头取终结符，可空时还包括 ε。",
      ],
      [
        "若一个符号串不能推出空串，它的 FIRST 集能包含 ε 吗？填能或不能。",
        "不能",
        "ε 属于 FIRST 的充要条件是该串可空。",
      ],
      [
        "通常定义下，FIRST 集中除了可能的 ε，其余元素属于终结符还是非终结符？",
        "终结符",
        "继续展开开头的非终结符，直至确定能读到的首个终结符。",
      ],
    ][i];
    return {
      prompt,
      fields: ["术语或符号"],
      answers: [answer],
      steps: [reason],
    };
  }
  if (key === "cacheRole") {
    const same = i % 2 === 0;
    const address = 64 * (i + 1);
    return {
      prompt: `Cache 每块 64 字节，刚读入字节地址 ${address} 所在块，随即再次访问地址 ${address + (same ? 0 : 1)}。这次复用主要体现哪种局部性？`,
      fields: ["填时间或空间"],
      answers: [same ? "时间" : "空间"],
      steps: [
        same
          ? "短期内再次访问同一地址，体现时间局部性。"
          : "两个地址相邻且在同一块内，体现空间局部性。",
      ],
    };
  }
  if (key === "cacheMapping") {
    const lines = 16 * (i + 1),
      mode = i % 3;
    const choices = [1, 4, lines][mode];
    return {
      prompt: `Cache 共 ${lines} 行。每个主存块只能放在固定的 ${choices} 个候选行之一。判断映射方式。`,
      fields: ["直接映射、组相联或全相联"],
      answers: [["直接映射", "组相联", "全相联"][mode]],
      steps: [
        [
          "只有一行可用，属于直接映射。",
          "每块可在固定组内的四行中选择，属于四路组相联。",
          "每行都能放这个块，属于全相联。",
        ][mode],
      ],
    };
  }
  if (key === "cacheHit") {
    const total = 100 * (i + 2),
      missed = (i + 2) * (i + 3);
    return {
      prompt: `同一轮 Cache 访问共 ${total} 次，其中 ${missed} 次未命中。求命中率。`,
      fields: ["命中率 / %"],
      answers: [String(97 - i)],
      steps: [
        `先减去未命中次数，再除以总次数。(${total} − ${missed}) ÷ ${total} = ${97 - i}%。`,
      ],
    };
  }
  if (key === "cacheTime") {
    const hit = i + 1,
      missRate = i + 5,
      penalty = 100;
    const average = hit + (missRate * penalty) / 100;
    return {
      prompt: `单级 Cache 每次查询 ${hit} ns，命中率 ${100 - missRate}%，未命中时另需 ${penalty} ns。求平均访问时间。`,
      fields: ["平均访问时间 / ns"],
      answers: [String(average)],
      steps: [
        `每次都需查询，额外开销只在未命中时发生。${hit} + ${missRate}% × ${penalty} = ${average} ns。`,
      ],
    };
  }
  if (key === "ll" || key === "first") return grammar(i, key === "ll");
  if (key === "nfa") {
    const a = 3 * i,
      b = a + 1,
      c = b + 1,
      extra = i % 2 === 0;
    return {
      prompt:
        "初态为 " +
        a +
        "。仅有边 " +
        a +
        " —ε→ " +
        b +
        "，" +
        b +
        " —a→ " +
        c +
        (extra ? "，" + a + " —a→ " + b : "") +
        "。用子集构造法确定化，填写状态编号集合，用逗号分隔。",
      fields: ["初始 ε 闭包", "从初始闭包读 a 后的闭包"],
      answers: [a + "," + b, extra ? b + "," + c : String(c)],
      kind: "set",
      steps: [
        "不读字符也能从 " + a + " 到 " + b + "，保留初态本身。",
        "逐个检查闭包中状态的 a 边，取并集后再求 ε 闭包。",
      ],
    };
  }
  if (key === "elasticity") {
    const p = i + 2,
      e = ((i * 3) % 5) + 1;
    return {
      prompt:
        "价格上涨 " +
        p +
        "%，需求量下降 " +
        p * e +
        "%。按原值计算，求需求价格弹性系数的绝对值。",
      fields: ["弹性绝对值"],
      answers: [String(e)],
      steps: [
        "需求量变化率除以价格变化率并取绝对值，得到 " +
          p * e +
          " ÷ " +
          p +
          " = " +
          e +
          "。",
      ],
    };
  }
  const r = i + 2,
    s = 2 * (i + 1),
    amp = 2 + (i % 4);
  if (key === "series") {
    const u = (r + s) * amp;
    return {
      prompt:
        "理想直流电源 " +
        u +
        " V，两只电阻 R₁ = " +
        r +
        " Ω、R₂ = " +
        s +
        " Ω 串联。求下列量，只填数值。",
      fields: ["总电阻 / Ω", "总电流 / A", "R₂ 分压 / V"],
      answers: [r + s, amp, s * amp].map(String),
      steps: [
        "串联电阻相加，R = " + r + " + " + s + " = " + (r + s) + " Ω。",
        "I = U / R = " + u + " / " + (r + s) + " = " + amp + " A。",
        "U₂ = I R₂ = " +
          amp +
          " × " +
          s +
          " = " +
          amp * s +
          " V。两段电压之和应为 " +
          u +
          " V。",
      ],
    };
  }
  const u = r * amp;
  return i % 2
    ? {
        prompt: "电阻 " + r + " Ω，端电压 " + u + " V。求电流，只填数值。",
        fields: ["电流 / A"],
        answers: [String(amp)],
        steps: ["I = U / R = " + u + " / " + r + " = " + amp + " A。"],
      }
    : {
        prompt:
          "电阻 " + r + " Ω，通过的电流为 " + amp + " A。求端电压，只填数值。",
        fields: ["电压 / V"],
        answers: [String(u)],
        steps: ["U = IR = " + amp + " × " + r + " = " + u + " V。"],
      };
}
export function lessonFor(key) {
  const [concept, , , hint] = methods[key];
  const teaching = {
    cacheRole: [
      "Cache 把近期可能再用的数据留在处理器附近，减少访问慢速主存的次数。",
      "以下练习假定按字节访问，已读入的块在下次访问前没有被替换。",
    ],
    cacheMapping: [
      "把 Cache 想成一排储物格。映射规则决定每件物品允许放进哪些格子。",
      "只按允许放置的位置判断，不按当前有几行空闲判断。",
    ],
    cacheHit: [
      "如果要读的块已经在 Cache 中，就记为一次命中。",
      "已知同一轮访问总数和未命中数时可直接计算。只有访问序列时还需知道初态、映射和替换规则。",
    ],
    cacheTime: [
      "每次访问都要先查 Cache，找不到时才支付额外等待时间。",
      "本例只考虑单级串行查询。若给的是未命中总时间，先扣掉其中的查询时间。",
    ],
    timerPeriod: [
      "定时器先把输入时钟分慢，再数够一轮。每次加一需要 PSC + 1 个输入时钟，一轮共 ARR + 1 次。",
      "本例限定连续向上计数、没有重复计数。T = (PSC + 1) × (ARR + 1) ÷ TIM_CLK。时钟用 Hz 时，结果为秒。"
    ],
    series: [
      "把串联电阻看成同一根水管上的两段阻力。沿途电流相同，电源电压分摊在各段上。",
      "只适用于同一路径、没有分支的理想电阻。验算时把各段压降相加。",
    ],
    ohm: [
      "同一个线性电阻上，电压增大一倍，电流也增大一倍。",
      "适用于阻值不变的欧姆元件。毫安必须先换算成安培。",
    ],
    ll: [
      "把预测分析表想成按两条线索查阅的索引。行是待展开的非终结符，列是下一个输入字符。",
      "FIRST 是推导串可能的首符号，FOLLOW 是能紧随非终结符的终结符或结束标志。ε 不占输入列。同格出现两个不同产生式说明文法有冲突。",
    ],
    firstDefinition: [
      "FIRST 记录从一个符号串出发，经过推导后最先可能读到哪些终结符。",
      "如果整个串能推出空串，集合还包括 ε。这里只考定义，集合计算要另做验证。",
    ],
    first: [
      "读一句话时，先看它能以什么词开头，再看哪个词可以接在它后面。",
      "求序列的 FIRST 时，只有前面的符号可空，才继续看下一项。右侧余串可空时要继承左部的 FOLLOW。",
    ],
    nfa: [
      "NFA 可以同时沿多条路走。DFA 用一个集合记下所有仍有可能的位置。",
      "闭包包含状态自己。每个不同集合只建一个状态，含原接受态的集合就是接受态。",
    ],
    spool: [
      "把打印请求想成取号。交给系统不等于马上开始打印。",
      "输出井保存待印数据，队列记录请求。打印机空闲后才执行下一个请求。排队计算是补充练习，不是对原课件题目的判分。",
    ],
    elasticity: [
      "需求价格弹性比较需求量变化的相对幅度和价格变化的相对幅度。",
      "这里采用以原值为基准的百分比，题目若要求弧弹性或中点法，请改用相应定义。",
    ],
  }[key];
  return {
    concept,
    intro: teaching[0],
    points: [hint, teaching[1]],
    example: problem(key, 0),
    questions: Array.from(
      { length: key === "firstDefinition" ? 3 : 11 },
      (_, i) => problem(key, i + 1),
    ),
    source: "本地方法课 · 按题目条件计算",
    method: key,
  };
}
