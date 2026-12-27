import { isolation } from "./papers.js";
import { revision } from "./topics.js";
import { matches } from "./questions.js";
import { askBack } from "./model.js";

// Small counterexamples are independent of the graded problem generators.
// Expected choices stay here, never in the result or the practice response.
const lessons = {
  nfa: [
    "把 NFA 的一组可能位置交给 DFA 表示时，为什么读一个字符前后都要考虑 ε 边？",
    /闭包|空边|空串|ε|不读|免费/,
    /集合|并集|合并|可达|状态|位置/,
    [
      "如果去掉所有 ε 边，初始闭包还包含什么？",
      ["空集", "初态本身"],
      1,
      "零次转移也算可达。去掉 ε 边不会去掉初态。",
    ],
    [
      "从 P 读 a 能到 Q 和 R。有人只保留 Q，因为 DFA 每次只能到一个状态。错在哪里？",
      ["应把两个落点合成一个集合再求闭包", "只要 Q 是终态就可以舍弃 R"],
      0,
      "DFA 的一个状态能代表多个 NFA 位置，不能提前丢掉一条路径。",
    ],
  ],
  first: [
    "讲讲求 FIRST(XY) 时要不要看 Y，以及 FOLLOW 中为什么不放 ε。",
    /可空|空串|消失|ε/,
    /首|开头|跟随|后继|FIRST|FOLLOW/i,
    [
      "若 X 不再能推出空串，Y 能以 y 开头。这一条信息能让 y 进入 FIRST(XY) 吗？",
      ["仅凭 Y 不能", "一定能"],
      0,
      "前项不能消失时，首符号必须由 X 产生。",
    ],
    [
      "文法只含开始式 U → V W，W 可空。有人把 ε 加入 FOLLOW(V)。应怎样修正？",
      ["保留 ε，再加结束符", "排除 ε，并继承 FOLLOW(U)"],
      1,
      "后缀可空使左部的后继成为可能，空串本身不是跟随的输入。",
    ],
  ],
  ll: [
    "讲讲如何用栈顶和下一个输入查表，候选式可空时如何处理。",
    /行|栈顶|非终结符/,
    /列|输入|FOLLOW|可空|候选/i,
    [
      "B 的候选式不再可空。只知道 t 属于 FOLLOW(B)，能否据此把该式填入 t 列？",
      ["能", "不能，还需看该式 FIRST"],
      1,
      "只有可空候选式才会因 FOLLOW 被填入该列。",
    ],
    [
      "同一格出现两条不同产生式，有人打算选写在前面的。应怎样处理？",
      ["报告冲突，检查文法是否为 LL(1)", "保留第一条就能确保预测正确"],
      0,
      "相同的向前看符号不能唯一决定选择时，先后顺序不能消除冲突。",
    ],
  ],
  spool: [
    "解释为什么等待时间不含自己的服务时间，并说出累加前方工作量的条件。",
    /等待|排队|开始|前方/,
    /先来|先到|单台|一台|服务|打印|FCFS/i,
    [
      "改为两台可并行打印的设备，能否直接累加全部前方作业的时长？",
      ["不能，还需要设备分配和剩余时间", "仍可直接累加"],
      0,
      "两台设备的服务可能重叠，不能用单台时间轴。",
    ],
    [
      "单台先来先服务，前方还需 9 秒，自己打印 4 秒。有人写等待 13 秒，错在哪里？",
      ["还应算上后来提交的作业", "把完成总耗时当成了等待时间"],
      1,
      "等待在开始服务时结束，自己的 4 秒只计入完成总耗时。",
    ],
  ],
  cache: [
    "解释直接映射中块内偏移、行索引和标记分别由什么决定。",
    /字节|偏移|块/,
    /索引|行数|标记/,
    [
      "按字节编址，Cache 数据容量固定，块大小加倍。偏移位数和行索引位数如何变？",
      ["偏移多一位，索引少一位", "两者都多一位"],
      0,
      "块内位置加倍，而数据行数减半。",
    ],
    [
      "有人把 Cache 的字节容量直接取对数作为行索引位数。哪一步漏了？",
      ["还应加上标记位数", "还应先除以每块的字节数"],
      1,
      "行索引区分各行，不区分每一个字节。",
    ],
  ],
};
export function reflectionPrompt(method) {
  return lessons[method]?.[0];
}
function validateText(text, blocked) {
  if (typeof text !== "string" || !text.trim() || text.length > 600)
    throw Error("请用 1～600 字写下自己的理解");
  if (blocked(text) || matches(text).length)
    throw Error("请用自己的话解释，避免粘贴试题或受限内容");
  return text.trim();
}
export async function reflect(c, b) {
  const page = c.pages[c.active],
    l = c.lessons[c.active],
    r = l?.result;
  const attempt = c.history.findLast((a) => a.attemptId === b.attemptId);
  const cards = lessons[l?.method];
  const blocked = isolation(c.files);
  if (
    !cards ||
    l.stage !== "result" ||
    !r?.attemptId ||
    b.attemptId !== r.attemptId ||
    !attempt ||
    !page?.on ||
    page.unverified ||
    attempt.source?.revision !== revision(page) ||
    c.reserved?.includes(attempt.key) ||
    blocked(JSON.stringify(attempt))
  )
    throw Error("请从当前有效的练习结果进入反向课堂");
  let state = r.reflection;
  if (b.action === "explainBack") {
    if (state) throw Error("已提交复述，请继续追问");
    const text = validateText(b.text, blocked);
    const [prompt, first, second] = cards;
    state = {
      text,
      prompt,
      turns: [],
      at: Date.now(),
      coverage:
        first.test(text) && second.test(text)
          ? "提到了两组关键词，仍需举例核实。"
          : "表述中的关键联系还不明确，请用例子说明。",
    };
    if (b.ai === true) {
      try {
        const question = await askBack(prompt, text);
        if (blocked(question) || matches(question).length) throw Error();
        state.followup = question;
      } catch {
        state.fallback = true;
      }
    }
    state.next = {
      type: "改变条件",
      question: cards[3][0],
      choices: cards[3][1],
    };
  } else {
    if (
      !state?.next ||
      b.turn !== state.turns.length ||
      !Number.isInteger(b.choice) ||
      ![0, 1].includes(b.choice)
    )
      throw Error("请按顺序完成当前追问");
    const i = state.turns.length;
    const item = cards[i + 3];
    if (!item || item[0] !== state.next.question)
      throw Error("追问已变化，请重新练习");
    const text = validateText(b.text, blocked);
    const pass = b.choice === item[2];
    if (!i && state.followup && b.reply)
      state = { ...state, reply: validateText(b.reply, blocked) };
    state = {
      ...state,
      turns: [
        ...state.turns,
        {
          type: state.next.type,
          question: item[0],
          choice: item[1][b.choice],
          text,
          pass,
          why: item[3],
        },
      ],
    };
    if (!i)
      state.next = {
        type: "辨析错误解法",
        question: cards[4][0],
        choices: cards[4][1],
      };
    else {
      delete state.next;
      state.summary = state.turns.every((t) => t.pass)
        ? "两个判断都正确。表达是否清楚可对照理由自查，仍需用新题验证。"
        : "至少一个条件判断有误，可能混淆了适用范围。请根据反馈复述，再独立换题。";
    }
  }
  r.reflection = state;
  attempt.reflection = state;
}
export function verifyReflection(c, attempt) {
  if (!attempt.independent || !attempt.verified || !(attempt.confidence >= 3))
    return;
  const last = c.history.findLast(
    (a) =>
      a.method === attempt.method &&
      a.source?.revision === attempt.source.revision &&
      a.reflection?.summary,
  );
  if (
    !last ||
    last.reflection.validation ||
    last.key === attempt.key ||
    c.reserved?.includes(last.key)
  )
    return;
  last.reflection.validation = {
    at: attempt.at,
    attemptId: attempt.attemptId,
    correct: !attempt.errors.length,
  };
}
