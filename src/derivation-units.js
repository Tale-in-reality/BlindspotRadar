export function derivationSkill(text) {
  const t = text.normalize("NFKC").replace(/\s/g, "");
  if (
    /不考|不涉及|不讨论|不讲|排除|忽略|无需掌握|不要求|除外|不包括|不包含/.test(
      t,
    )
  )
    return null;
  // A local exercise on arithmetic expressions is not a solution for dangling else.
  if (
    /二义性|二义文法/.test(t) &&
    /文法|分析树|语法树|推导/.test(t) &&
    !/悬空|else|消除二义性|改写二义|二义文法改造|固有二义/i.test(t)
  )
    return "ambiguity";
  if (
    (/最[左右](?:推导|归约)|规范推导/.test(t) &&
      /文法|句型|非终结符|产生式|最左.*最右|最右.*最左|→/.test(t)) ||
    (/文法/.test(t) && /推导/.test(t) && /句型|产生式|非终结符|归约/.test(t))
  )
    return "derivation";
  if (
    /语法树|分析树/.test(t) &&
    /文法|句型|叶子|叶节点|非终结符/.test(t) &&
    !/抽象语法树|语法制导|属性文法|树遍历|中间代码/.test(t)
  )
    return "syntaxFrontier";
  return null;
}

// Every root here expands to exactly three further rule applications. The
// inverse exercise reverses that specified trace, never an arbitrary handle.
function derive(i) {
  const [initial, A, B, C] = [
    ["ABC", "a", "b", "c"],
    ["AB", "aC", "b", "c"],
    ["AB", "a", "Cb", ""],
    ["ABA", "", "b", null],
    ["BC", "c", "Ab", ""],
    ["BA", "Cb", "a", "a"],
    ["ACB", "aa", "", "c"],
    ["AB", "Cc", "a", ""],
    ["BAB", "a", "a", null],
    ["BA", "aC", "b", "b"],
    ["BCA", "a", "", "b"],
    ["AC", "a", "c", "Bb"],
    ["A", "aBC", "b", "c"],
    ["C", "a", "", "AbB"],
    ["BAC", "", "bb", "a"],
    ["CAB", "c", "a", ""],
    ["AAA", "ab", null, null],
    ["CB", "b", "Aa", ""],
    ["C", "", "a", "ABc"],
    ["BBA", "ab", "", null],
  ][i];
  const rules = { A, B, C };
  const left = i % 2 === 0,
    reverse = i % 4 >= 2;
  const direction = left ? "最左" : "最右";
  const forms = [initial],
    why = [];
  while (forms.length <= 3) {
    const before = forms.at(-1);
    const j = left ? before.search(/[A-Z]/) : before.search(/[A-Z](?!.*[A-Z])/);
    const name = before[j],
      value = rules[name];
    const after = before.slice(0, j) + value + before.slice(j + 1);
    why.push(
      "在 " +
        before +
        " 中选" +
        direction +
        "的非终结符 " +
        name +
        "，按 " +
        name +
        "→" +
        (value || "ε") +
        " 改写，得到 " +
        after +
        "。",
    );
    forms.push(after);
  }
  const lines = Object.entries(rules)
    .filter(([, v]) => v !== null)
    .map(([k, v]) => k + "→" + (v || "ε"));
  const answers = reverse ? forms.slice(0, 3).reverse() : forms.slice(1);
  const steps = reverse
    ? why
        .reverse()
        .map((s, j) => s + "反向撤销这一步，恢复为 " + answers[j] + "。")
    : why;
  return {
    prompt:
      "文法：S→" +
      initial +
      "，" +
      lines.join("，") +
      "。大写是非终结符，小写是终结符，ε 表示空串。已做 S 的第一步展开，随后按" +
      direction +
      "推导到句子。" +
      (reverse
        ? "从最终句子 " + forms.at(-1) + " 开始，逆序撤销后三步，不退回 S。"
        : "从 S 的展开结果开始，向前再改写三步。") +
      "每格只填该步后的完整串，保留大小写。",
    kind: "grammar",
    fields: [1, 2, 3].map(
      (n) => (reverse ? "撤销" : "展开") + "第 " + n + " 步后",
    ),
    answers,
    steps,
  };
}

// A binary root must split at depth zero. A full outer pair is a unary
// production, not a choice of root operator.
function trees(s) {
  if (s === "x") return { count: 1, splits: [], witnesses: ["x"] };
  let depth = 0;
  const splits = [],
    witnesses = [];
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "(") depth++;
    if (s[i] === ")") depth--;
    if (depth !== 0 || !"+*".includes(s[i])) continue;
    const a = trees(s.slice(0, i)),
      b = trees(s.slice(i + 1));
    splits.push({ pos: i + 1, left: a.count, right: b.count });
    for (const x of a.witnesses)
      for (const y of b.witnesses) witnesses.push("[" + x + s[i] + y + "]");
  }
  if (!splits.length) {
    if (!s.startsWith("(") || !s.endsWith(")"))
      throw Error("表达式不能按本题文法展开");
    const inside = trees(s.slice(1, -1));
    return {
      count: inside.count,
      splits,
      witnesses: inside.witnesses.map((v) => "(" + v + ")"),
    };
  }
  return {
    count: splits.reduce((n, x) => n + x.left * x.right, 0),
    splits,
    witnesses,
  };
}
function ambiguity(i) {
  const text = [
    "x+x*x",
    "x*x+x",
    "x+(x*x)",
    "(x+x)*x",
    "x+x+x",
    "x*(x+x+x)",
    "(x+x*x)",
    "x+x*x+x",
    "(x+x)+(x*x)",
    "x*x*(x+x)",
    "(x*x+x)*x",
    "x*(x+(x*x))",
  ][i];
  const { count, splits, witnesses } = trees(text);
  return {
    prompt:
      "给定文法 E→E+E | E*E | (E) | x，以 E 开始，不另规定优先级或结合性。句子：" +
      text +
      "。把运算符的位置按字符从 1 起算，括号也占位。若根用 E→(E)，根运算符候选位置数为 0。统计树，不统计改写顺序。",
    fields: [
      "根可选的运算符位置数",
      "不同分析树总数",
      "该句能否证明给定文法二义（能/不能）",
    ],
    answers: [String(splits.length), String(count), count > 1 ? "能" : "不能"],
    steps: [
      splits.length
        ? "根只能在括号外切分，可选字符位置为 " +
          splits.map((s) => s.pos).join("、") +
          "。"
        : "整个句子被一对括号包住，根只能用 E→(E)，括号内的运算符不能担当根。",
      (splits.length
        ? "各根位置的左右树数相乘，再相加：" +
          splits.map((s) => s.left + "×" + s.right).join(" + ") +
          " = " +
          count +
          "。"
        : "去掉最外层括号，内层有 " + count + " 棵树；包回括号不改变树数。") +
        "用方括号标每次二元合并，所有结构：" +
        witnesses.join("、") +
        "。",
      count > 1
        ? "同一终结符串至少有两种树形，已经给出这套文法二义的反例证据。"
        : "本句只有一种树形，不能用它作二义见证；这并不说明整个文法无二义。",
    ],
  };
}

function frontier(i) {
  // Nested brackets label expanded nodes; upper-case leaves are deliberately
  // unexpanded. The frontier is read in ordered-tree (not breadth-first) order.
  const notation = [
    "S[A[a]B[b]]",
    "S[A[aC[c]]B]",
    "S[A[ε]B[b]]",
    "S[A[a]B[C[ε]b]]",
    "S[A[bC]B[aa]]",
    "S[C[ε]aA[B[b]]]",
    "S[A[ε]BA[a]]",
    "S[AC[cB[b]]]",
    "S[B[A[aB[b]]c]C[ε]]",
    "S[AB[C[ε]c]]",
    "S[A[aa]B[ε]C[cA]]",
    "S[aA[B[ε]C[b]]c]",
  ][i];
  const leaves = [...notation].filter(
    (ch, j) => ch !== "[" && ch !== "]" && notation[j + 1] !== "[",
  );
  const form = leaves.filter((ch) => ch !== "ε").join("");
  const complete = !/[A-Z]/.test(form);
  return {
    prompt:
      "给定一棵从 S 开始的有序部分分析树：" +
      notation +
      "。每个字母是一个符号，节点后方括号内为其从左到右的孩子。大写是非终结符，小写是终结符，ε 画成一枚叶子但读串时删去。句子是只含终结符的完整结果。",
    kind: "grammar",
    fields: [
      "叶子个数（包括 ε）",
      "树的前沿串（保留未展开的大写字母）",
      "是否已是句子（是/否）",
    ],
    answers: [String(leaves.length), form, complete ? "是" : "否"],
    steps: [
      "有孩子的节点不算叶子。按从左到右的次序，叶子为 " +
        leaves.join("、") +
        "，共 " +
        leaves.length +
        " 枚。",
      "去掉 ε 而不是删掉非终结符，剩余字符按原顺序连成 " + form + "。",
      complete
        ? "前沿只剩终结符，已经得到句子。"
        : "前沿还有 " +
          form.match(/[A-Z]/g).join("、") +
          " 待展开，所以只是句型，还不是句子。",
    ],
  };
}

export const derivationUnits = {
  derivation: {
    title: "最左、最右推导与逆向还原",
    generate: derive,
    practiceCount: 19,
    plain:
      "推导就像按规则展开缩写。每一步只换掉一个尚未展开的符号，其他位置不动。",
    terms:
      "大写非终结符可以展开，小写终结符不再改写。推导中得到的整串叫句型，只有终结符时叫句子；ε 表示空串。",
    inputs:
      "先圈出当前全部大写字母，按方向选一个，再找箭头左边恰好是它的产生式。",
    use: "本组题每个非终结符只有一个产生式。若有多条候选，方向只规定选哪个符号，不替你选产生式。",
    steps: [
      "先从 S 展开后所得的串开始，按指定方向找非终结符。",
      "替换选中的一个位置，ε 不写进新串；每一步都重新选位置。",
      "逆向题先列完整正向轨迹，再倒着读，不要随便找子串压回去。",
    ],
    check:
      "保留未替换的前后缀。逆向每一步都应能按原方向再展开一次，回到刚才的串。",
    deep: "若当前串为 αAβ，且 A→γ，则一步变为 αγβ。最左推导要求 α 不含非终结符，最右推导则要求 β 不含非终结符。最左推导倒读是最右归约，最右推导倒读是最左归约。",
    contrast:
      "把每步写成一行，给这次要展开的大写字母画框。反向题先录好正放过程，再逐帧倒放。",
    mini: "最简示范：S→AB，A→a，B→ε。最左：S⇒AB⇒aB⇒a；最右：S⇒AB⇒A⇒a。次序不同并不能证明有两棵分析树。",
    checks: [
      ["aBC 中最左非终结符？", ["a", "B"], 1, "a 已是终结符。"],
      ["A→ε，bAc 变为什么？", ["bc", "bεc"], 0, "空串不占位置。"],
      [
        "倒读最左推导是什么？",
        ["最左归约", "最右归约"],
        1,
        "归约先还原最后展开的部分。",
      ],
    ],
    probes: [
      ["aBbC 最右先改谁？", ["C", "B"], 0, "找最右大写。"],
      ["A→a，AA 最左改写一次？", ["aa", "aA"], 1, "一次只改一个位置。"],
      [
        "从终串回到上一步看哪一行？",
        ["正向倒数第二行", "正向第一行"],
        0,
        "先撤销最后一步。",
      ],
    ],
  },
  ambiguity: {
    title: "用不同分析树验证文法二义性",
    generate: ambiguity,
    plain:
      "同一句话若能按同一套规则搭成两棵不同的树，这个句子就足以证明这套文法有二义性。",
    terms:
      "根是最外层展开。根切分位置指把完整表达式分成左右子表达式的运算符所在位置。不同的推导顺序可能只是同一棵树。",
    inputs:
      "核对文法有没有规定优先级，用括号深度筛选最外层运算符。只统计给定串。",
    use: "本组只讨论题给的二元表达式文法，括号显式分组。不能把通常的乘法优先级强加给文法，更不能用一个句子证明整个文法无二义。",
    steps: [
      "扫描括号，遇左括号加一、右括号减一；深度为零的运算符才可作根。",
      "逐个根切分，左右子树数相乘，再对不同根求和。单个 x 有一棵树，整体外括号只包一层。",
      "同一个串至少两棵树即可证明给定文法二义。",
    ],
    check:
      "擦掉用于标记结构的方括号，两种结构都必须还原为同一个原串。不能把另加圆括号后的新输入当作原句。",
    deep: "根切分不同，树必不同。根相同，每棵左树都能与任一右树组合；固定左右两棵树后根就确定，所以不多计、不漏计。根位置唯一时，某棵子树仍可能有二义性。",
    contrast:
      "看一道算式最后合并哪两块，再追问每一块内部还有几种分法。运算结果是否相等与树的形状无关。",
    mini: "最简示范：E→E+E | x，x+x+x 可读为 [[x+x]+x] 或 [x+[x+x]]。擦掉方括号都是原串，根不同，所以文法二义。",
    checks: [
      ["x*(x+x) 中哪个符号能作根？", ["*", "+"], 0, "加号在括号内。"],
      ["固定根，左右各两棵树，共几棵？", ["2", "4"], 1, "左右独立组合。"],
      [
        "一个串只有一棵树就能证明文法无二义吗？",
        ["不能", "能"],
        0,
        "其他串仍可能有多棵树。",
      ],
    ],
    probes: [
      [
        "整个串为 (x+x)，最外层能选加号作根吗？",
        ["能", "不能"],
        1,
        "先展开括号。",
      ],
      ["两个不同根位置各有两种结构，总共？", ["4", "2"], 0, "不同根相加。"],
      [
        "同一树的最左与最右推导不同，能证明二义吗？",
        ["能", "不能"],
        1,
        "必须有不同树。",
      ],
    ],
  },
  syntaxFrontier: {
    title: "分析树读出句型与句子",
    generate: frontier,
    plain: "从左到右读一棵分析树最外沿的叶子，就知道推导进行到哪个句型。",
    terms:
      "孩子是某个节点直接展开的结果，没有孩子的节点叫叶子。前沿串是读出叶子并略去 ε 后形成的串。",
    inputs:
      "看清方括号的归属。先列叶子，再读串，最后判断是否还有待展开的非终结符。",
    use: "按题中 ε 单独画一枚叶子的约定计数。若教材画法不同，以题目约定为准。本题给定的是合法的部分分析树。",
    steps: [
      "从根的第一个孩子起逐棵子树读完，再读右边的兄弟；只数叶子。",
      "删去 ε，把其他叶子按原顺序写成串。",
      "若还含大写非终结符，就是尚未展开完的句型；否则已是句子。",
    ],
    check: "不要按层序读，也不要把方括号前的父节点重复写入结果。",
    deep: "树上每次展开一个叶节点，前沿串中对应的一个非终结符就变成其孩子的串，等价于一次产生式改写。因此从开始符号展开得到的树前沿一定是句型。",
    contrast:
      "把一层层目录摊平，读完左文件夹里的末级条目再去右边。文件夹本身不是末级条目。",
    mini: "最简示范：S[A[a]B] 的叶子为 a、B，串为 aB，还不是句子。若 B 展开成 ε，S[A[a]B[ε]] 仍有两枚叶子，但读出 a，已是句子。",
    checks: [
      ["A[a] 的叶子是？", ["A", "a"], 1, "A 有孩子。"],
      ["叶子 a、ε、B 读作？", ["aB", "aεB"], 0, "ε 不占字符。"],
      ["aB 是句子吗？", ["是", "否"], 1, "B 还未展开。"],
    ],
    probes: [
      ["ε 画成叶子时，计入叶子数吗？", ["计入", "不计"], 0, "按题面定义计数。"],
      ["S[A[a]b] 读出什么？", ["ba", "ab"], 1, "先读完左子树。"],
      ["全部是终结符的合法句型是句子吗？", ["是", "否"], 0, "不再含非终结符。"],
    ],
  },
};
