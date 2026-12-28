import { coaching } from "./coaching.js";

// These checks teach a decision, not an answer from the independent question pool.
const paths = {
  timerPeriod: {
    need:"先区分寄存器中的数和实际经过的拍数，避免漏掉从零开始的那一拍。",
    boundary:"连续向上计数，时钟来自给定 TIM_CLK。不能把主频直接当成定时器时钟。",
    deep:"一个计数节拍用时 (PSC + 1) / TIM_CLK 秒。溢出前依次经历 0 到 ARR，周期是单个节拍乘以 ARR + 1。",
    contrast:"横向先画一串等长的输入脉冲，按 PSC + 1 分组。再把每组依次编号为 0 到 ARR，数出一轮共有多少组。",
    checks:[
      ["PSC = 3，每隔几个输入时钟计数一次？",["3 个","4 个"],1,"分频数是 PSC + 1。"],
      ["计数器从 0 数到 7 后回零，一轮有几拍？",["8 拍","7 拍"],0,"0 也是一个计数状态。"],
      ["1 MHz 时钟的一拍有多长？",["1 ms","1 μs"],1,"周期是频率的倒数。"]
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
export function pathway(l, p) {
  const path = paths[l.method];
  if (!path) return;
  const card = coaching[l.method];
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
  return {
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
      .sort((a, b) => Number(b.index === index) - Number(a.index === index)),
  };
}
export { diagnose, reviseDiagnosis } from "./diagnosis.js";
