// Supplementary tasks need an operation as well as a subject. These rules
// do not inspect the contents of reserved papers or the course directory.
export function supplementSkill(text) {
  const t = text.normalize('NFKC').replace(/\s/g, '');
  if (/不考|不涉及|不讨论|不讲|不包含|排除|忽略|无需|不要求|除外|不包括|不采用|不适用/.test(t)) return null;
  // A generation task and a separate optimization heading are not evidence
  // for a straight-line value trace. Keep both cues in the same sentence.
  if (!/循环优化|寄存器分配|四元式|基本块|跳转|控制流图|数据流分析/.test(t) &&
      t.split(/[。!?;]/).some(s => /中间代码/.test(s) && /优化/.test(s))) return 'reuseValue';
  if (/编译器|编译程序/.test(t) && /前端/.test(t) && /后端/.test(t)) return 'compilerPorts';
  if (/(?:正规|正则)表达式/.test(t) && /单词|词法分析|自动机|正规文法/.test(t) && !/反向引用|回溯|贪婪/.test(t)) return 'tokenPattern';
  if (/分析树|语法树/.test(t) && /二义性/.test(t) && /推导|产生式|文法/.test(t) && !/else|消除二义|固有二义|改写二义/i.test(t)) return 'treeWitness';
  if (/短语/.test(t) && /句柄/.test(t) && /句型|分析树/.test(t)) return 'handleStep';
  if (/字母表/.test(t) && /符号串/.test(t) && !/编码|进制/.test(t)) return 'wordCount';
  if (/算符优先/.test(t) && /文法/.test(t) && !/优先函数|构造|求解|求出|FIRSTVT|LASTVT/i.test(t)) return 'precedenceStep';
  return null;
}

function reuseValue(i) {
  const x = 2 + i % 4, y = 3 + Math.floor(i / 4);
  const mid = ['x=x+1','y=y+2','z=x+1','x=y','z=y','y=x','x=y+2','y=x+1','z=y+2','x=x','y=y','z=x'][i % 12];
  const op = i >= 12 ? '-' : i % 2 ? '*' : '+';
  const value = (a,b) => op === '*' ? a*b : op === '-' ? a-b : a+b;
  const v = mid.endsWith('+1') ? x+1 : mid.endsWith('+2') ? y+2 : mid.endsWith('y') ? y : x;
  const a = mid[0] === 'x' ? v : x, b = mid[0] === 'y' ? v : y;
  const old = value(x,y), next = value(a,b);
  return {
    prompt:`优化直线中间代码（数学整数，无溢出）：初始 x=${x}，y=${y}。执行 t=x${op}y; ${mid}; u=x${op}y。仅针对本次输入，把最后一行改为 u=t 是否保持 u 的值？`,
    fields:['原 t','未优化的 u','本次可替换（是/否）'], answers:[String(old),String(next),old===next?'是':'否'],
    steps:[`更新前计算 ${x}${op}${y} 得 ${old}，保存为 t。`,`执行 ${mid} 后，按 x=${a}、y=${b} 重新算得 ${next}。`,`比较 ${old} 和 ${next}。本次${old===next?'相同':'不同'}；一次相同不能证明所有输入都安全。`],
  };
}

function compilerPorts(i) {
  const m = 2 + i%4, n = 2 + Math.floor(i/4), extra = i%2 ? '目标平台' : '源语言';
  return {
    prompt:`需要支持 ${m} 种源语言到 ${n} 种目标平台的全部组合。直接方案每对各写一个翻译模块；共享中间表示方案每种语言写一个前端，每个平台写一个后端。不计其他组件。再增加一种${extra}，求新增的直接模块数。`,
    fields:['原直接方案模块总数','原共享方案模块总数','直接方案新增数'], answers:[m*n,m+n,i%2?m:n].map(String),
    steps:[`每种语言都需要 ${n} 个目标，故 ${m}×${n}=${m*n}。`,`前端与后端分别计数，${m}+${n}=${m+n}。`,`新增${extra}要与另一侧逐一配对，需 ${i%2?m:n} 个直接模块。`],
  };
}

// Vary mandatory suffixes, empty repetitions, impossible starts and partial matches.
const scans = [
  ['a','b','aba'], ['b','a','baa'], ['a','a','aab'], ['b','b','bb'],
  ['a','a','ababa'], ['b','a','bba'], ['a','b','aa'], ['b','a','aaba'],
  ['a','a','abb'], ['b','b','bab'], ['b','b','b'], ['a','a','baab'],
  ['a','ab','ab'], ['b','aa','baaab'], ['a','ba','aba'], ['b','ab','bbaba'],
  ['b','ba','bba'], ['a','aa','aaaaa'], ['b','bb','abbb'], ['a','ab','aababba'],
  ['a','ba','abbaab'], ['b','aa','bbbaaa'], ['a','bb','abbabb'], ['b','ab','bab'],
];
function tokenPattern(i) {
  const [first, last, word] = scans[i];
  const starts = word.startsWith(first), lengths = [];
  // The leading character cannot also take part in the required suffix.
  if (starts) for (let end = 1 + last.length; end <= word.length; end++) {
    if (word.slice(end - last.length, end) === last) lengths.push(end);
  }
  const longest = lengths.at(-1) ?? 0;
  return {
    prompt:`词法规则 ${first}(a|b)*${last}，* 表示前一组可重复零次或多次，| 表示任选其一。输入 ${word}。只从首字符开始，求最长匹配前缀；没有匹配填 0。`,
    fields:['首字符符合（是/否）','整串匹配（是/否）','最长匹配前缀长度'],
    answers:[starts?'是':'否',longest === word.length?'是':'否',String(longest)],
    steps:[`首字符是 ${word[0]}，与 ${first} ${starts?'相同':'不同'}。`,
      `必须以 ${first} 开始、以 ${last} 结束，至少 ${1+last.length} 个字符。${word} ${longest === word.length?'符合':'不符合'}全部条件。`,
      longest ? `合法终点从 1 计为 ${lengths.join('、')}，最远读到 ${word.slice(0,longest)}，长度 ${longest}。` : '没有合法前缀，长度填 0，不能跳过开头。'],
  };
}

// Four operator pairs, each tested with and without explicit grouping.
// Parentheses are terminals here, not an alternative way of annotating a tree.
function treeWitness(i) {
  const [x,y] = ['+*','**','*+','++'][Math.floor(i/6)];
  const [a,b,c] = i%6 < 3 ? 'abc' : 'cab';
  const left = a+x+b, right = b+y+c;
  const form = i%3;
  const word = [left+y+c,`(${left})${y}${c}`,`${a}${x}(${right})`][form];
  const group1 = form === 1 ? '无' : a+x+'['+(form === 2 ? `(${right})` : right)+']';
  const group2 = form === 2 ? '无' : '['+(form === 1 ? `(${left})` : left)+']'+y+c;
  return {
    kind:'grammar',
    prompt:`文法 E→E+E|E*E|(E)|a|b|c，不另设优先级或结合性。目标串 ${word}。按从左到右的顺序分别尝试让两个运算符作根。能作根就照抄原串，用一对方括号包住包含另一个运算符的整个子串（保留原圆括号，如 a+[b*c] 或 [(a+b)]*c）；不能则填“无”。`,
    fields:['第一个运算符为根','第二个运算符为根','该串能否证明文法二义（是/否）'],
    answers:[group1, group2, form === 0 ? '是' : '否'],
    steps:[form === 1 ? `第一个运算符在 (${left}) 内，不能切开圆括号，填无。` : `第一个运算符外露，左子树是 ${a}，右子树含第二个运算符：${group1}。`,
      form === 2 ? `第二个运算符在 (${right}) 内，不能作为根，填无。` : `第二个运算符外露，右子树是 ${c}，左子树含第一个运算符：${group2}。`,
      form === 0 ? '两棵树的根切分位置不同，去掉方括号后叶序相同，足以证明文法二义。' : '圆括号限定了内部运算，本串只能得到一棵树。它不能作证，不代表整个文法无二义。'],
  };
}

function handleStep(i) {
  const [a,b,c] = ['abc','bca','cab'][i%3], left = a.repeat(1+i%2), right = c.repeat(1+Math.floor(i/6));
  const root = i%4 < 2 ? 'AB' : 'BA';
  const rules = {A:left+b, B:b+right};
  const word = rules[root[0]] + rules[root[1]];
  return {kind:'grammar',prompt:`文法 S→${root}，A→${rules.A}，B→${rules.B}。句子 ${word}。按最右推导的逆序归约，先填第一次归约所替换的句柄，再填两次归约后的完整句型。`,
    fields:['第一个句柄（填符号串）','第一步后','第二步后'], answers:[rules[root[0]],root[0]+rules[root[1]],root],
    steps:[`最右推导先展开 ${root[1]}，最后展开 ${root[0]}，倒放先收回 ${rules[root[0]]}。`,`保留右侧 ${rules[root[1]]}，左侧换成 ${root[0]}。`,`再收回右侧，恢复 ${root}，尚未归约到 S。`]};
}

function wordCount(i) {
  const k = 2+i%3, n = 2+Math.floor(i/3);
  return {prompt:`字母表为 {${[...'abcd'].slice(0,k).join(',')}}。允许重复使用字符，考虑长度恰为 ${n} 的所有符号串，求总数及以 a 开头、不以 a 开头的串数。`,
    fields:['全部','以 a 开头','不以 a 开头'],answers:[k**n,k**(n-1),(k-1)*k**(n-1)].map(String),
    steps:[`每位有 ${k} 种选择，共 ${k}^${n}=${k**n} 种。`,`首位固定，剩余 ${n-1} 位自由选择，共 ${k**(n-1)} 种。`,`首位还有 ${k-1} 种选法，乘以后续选择数，得到 ${(k-1)*k**(n-1)}。`]};
}

// Short checks and diagnostic probes ask about the rule, not the live operands.
function card(generate,title,plain,terms,use,steps,mini,check,checks,probes) {
  return {generate,title,plain,terms,use,practiceCount:[reuseValue,compilerPorts,treeWitness,tokenPattern].includes(generate) ? 23 : 11,inputs:steps[0],steps,mini,check,deep:check,contrast:mini,checks,probes};
}
export const supplementUnits = {
  reuseValue:card(reuseValue,'中间代码优化的值追踪','同样的算式，变量变了，结果也可能变。','赋值右边先求值，左边再更新；临时量存的是当时的值。','仅比较给定输入，不证明普遍等价。',
    ['记录第一次计算时的两个操作数。','执行中间赋值，再用新值算第二次。','比较替换前后的最终值。'],'x=2 时 t=x+x 得 4；改成 x=3 再算得 6，旧值不可复用。','若要证明所有输入都安全，必须证明沿途没有影响表达式值的变化。',
    [['t=x 后修改 x，t 自动变吗？',['会','不会'],1,'赋值不是绑定。']], [['先读左边还是先算右边？',['右边','左边'],0,'先取右值。'],['y=x 改了谁？',['x','y'],1,'写左侧。'],['一次相同能证明恒等吗？',['能','不能'],1,'可能只是巧合。']]),
  compilerPorts:card(compilerPorts,'编译器前后端的组合与复用','把语言和平台分置两列，画出每条翻译路线。','前端把源语言转成统一表示，后端把这种表示转为目标代码。','只在共用中间表示且所有组合都支持时使用。',
    ['数出左右两列的所有配对。','共享后只数两列节点。','给新增节点连线，数对面的节点。'],'两种语言到三个平台，直接写六个模块；共享时写两个前端和三个后端。','模块数不等于运行成本；单条路线经过一个前端、一个后端。',
    [['新平台对应哪端？',['前端','后端'],1,'后端面向平台。']], [['一对多要几条直接路线？',['一条','多条'],1,'每对各一条。'],['共享时同一前端能复用吗？',['能','不能'],0,'表示统一。'],['新增一种语言，直接方案看哪边？',['平台','语言'],0,'需要覆盖每个平台。']]),
  tokenPattern:card(tokenPattern,'正规表达式的最长前缀识别','读一个单词时先固定起点，再挑能停下的最远位置。','前缀从首字符开始；星号只修饰紧邻的组。','本组中间部分可以为空，开头与固定后缀都要完整读入，不能共用字符。',
    ['比较起点。','检查长度和结尾。','从右向左找完整后缀，保证开头和后缀不重叠。'],'规则 a(a|b)*b 读 aba：整串失败，但 ab 是长度二的匹配前缀。','删掉最后一个字符，检查能否得到更短的合法前缀。',
    [['星号允许零次吗？',['允许','不允许'],0,'零次即空串。']], [['前缀可以跳过开头吗？',['可以','不可以'],1,'必须从首字符开始。'],['两端相同能共用一个字符吗？',['能','不能'],1,'两个位置各读一次。'],['有多个终点取哪个？',['最远','最近'],0,'要求最长。']]),
  treeWitness:card(treeWitness,'构造两种分组证明文法二义性','同一行表达式可以有不同的运算层次。','树根运算连接左右两个子表达式，括号仅标出分组。','不另设优先级和结合性；原串圆括号内的运算不能作外层根。',
    ['先看第一个运算符是否在圆括号外；若是，用方括号标记右子树。','检查第二个运算符能否作根；若能，标记左子树。','只有两次都合法且树不同，才能用本串证明二义。'],'a+b+c 有 a+[b+c] 和 [a+b]+c 两种分组；a+(b+c) 只能写成 a+[(b+c)]。','只改变展开左右孩子的先后，不改变树的结构，不足以证明二义。',
    [['根运算在括号里吗？',['在','不在'],1,'根连接两个子树。']], [['第一个为根，哪边有两个操作数？',['右','左'],0,'根左侧只有一个。'],['第二个为根，哪边要分组？',['右','左'],1,'前两个操作数同组。'],['两个不同句子能证明二义吗？',['能','不能'],1,'必须是同一句子。']]),
  handleStep:card(handleStep,'按最右推导倒推句柄','先把推导演一遍，再倒着撤销。','句柄是逆向一步应收回的产生式右部；不是任意匹配的子串。','开始式展开为两个非终结符，各自只有一条终结串规则。',
    ['确定最右推导最后展开的是谁。','把对应的那段换回左部，其他字符不动。','再撤销上一次展开，检查大写符号的次序。'],'S→XY，X→u，Y→v。最右推导 XY⇒Xv⇒uv；反过来先收 u。','将收回的符号重新展开，应还原前一步。',
    [['先撤销哪个动作？',['最后','最早'],0,'倒序操作。']], [['最右推导先展开哪边？',['右','左'],0,'先找最右非终结符。'],['一步能同时收回两段吗？',['能','不能'],1,'每次只撤销一条规则。'],['还原后能交换两段吗？',['能','不能'],1,'次序不变。']]),
  wordCount:card(wordCount,'字母表与定长符号串计数','把串看作一排格子，逐格数选择。','字母表是可用字符的集合，串有顺序。','每位独立选择，字符可以重复。',
    ['按位乘选择数。','固定首位后只数剩余位置。','首位排除一个字符，其余位置照旧。'],'字母表 {a,b} 的二位串是 aa、ab、ba、bb，其中两串以 a 开头。','按首位分成互斥两类，两类之和应等于总数。',
    [['ab 与 ba 是同一个串吗？',['是','不是'],1,'顺序不同。']], [['两个位置的选择数如何合并？',['乘','加'],0,'逐位独立。'],['固定首位后首位有几种选择？',['零','一'],1,'只能取指定字符。'],['不以 a 开头能在末尾用 a 吗？',['能','不能'],0,'仅限制第一位。']]),
};
