// Only match the operation being taught. A single topic heading is not a task.
export function frontEndSkill(text) {
  const t = text.replace(/\s/g, '');
  if (/不考|不涉及|不讨论|不讲|排除|忽略|无需掌握|不要求|除外|不包括|不包含|不采用/.test(t)) return null;
  const matches = [];
  if (/词法分析/.test(t) && /语法分析/.test(t) && /语义分析/.test(t) && /错误|出错|检查|编译阶段|编译过程/.test(t))
    matches.push('frontCheck');
  else if (/词法分析/.test(t) && /单词|标识符|词素|词法单元/.test(t) && !/自动机|正规(?:表达)?式|正则|NFA|DFA|语义分析/i.test(t))
    matches.push('lexicalScan');
  if (/符号串/.test(t) && /连接|联结|拼接|次幂|空串|字母表/.test(t) && !/集合|连接积|语言的乘积|自动机|产生式/.test(t))
    matches.push('wordJoin');
  if (/算符优先/.test(t) && /优先关系|移进|归约/.test(t) && !/优先函数|构造|求解|求出|FIRSTVT|LASTVT/i.test(t))
    matches.push('precedenceStep');
  return matches.length === 1 ? matches[0] : null;
}

function lexicalScan(i) {
  const input = ['a1=a1+23', 'x==y', 'a=b+c', 'x1==x+1', 'm=m+m', 'p=12+34',
    'ab12+ab12==ab', 'a1 = a 1', 'x===y', 'u+u2+u==v', '12a+34b', 'ab = = ab+ab1'][i];
  const tokens = [], names = [];
  for (let pos = 0; pos < input.length;) {
    const first = input[pos++];
    if (first === ' ') continue;
    const start = pos - 1;
    const name = /[a-z]/.test(first);
    if (name || /[0-9]/.test(first)) {
      const rest = name ? /[a-z0-9]/ : /[0-9]/;
      while (pos < input.length && rest.test(input[pos])) pos++;
    } else if (first === '=' && input[pos] === '=') pos++;
    const word = input.slice(start, pos);
    tokens.push(word);
    if (name) names.push(word);
  }
  const unique = [...new Set(names)];
  return {
    prompt: `只作词法切分。标识符以小写字母开头，后接任意个小写字母或数字；整数为连续数字；运算符有 +、=、==。从左向右取最长合法单词，空格分隔且不计数，不检查语法。输入：${input}`,
    fields: ['单词总数', '标识符出现次数', '不同标识符个数'],
    answers: [tokens.length, names.length, unique.length].map(String),
    steps: [`依次切成 ${tokens.join(' | ')}，共 ${tokens.length} 个单词。`,
      `只保留以字母开头的单词：${names.join('、')}，重复出现也算，共 ${names.length} 次。`,
      `按完整拼写去重，剩 ${unique.join('、')}，共 ${unique.length} 种。`],
  };
}

function frontCheck(i) {
  const input = ['a+b', 'a+1', 'b++1', 'a+@', 'a1', 'b+1+a', 'a+b@', '1+a+1', 'a+', '+b', 'b', 'a++?'][i];
  const invalid = [...input].find(ch => !'ab1+'.includes(ch));
  const parts = input.split('+');
  const bad = parts.findIndex(part => part.length !== 1);
  const stage = invalid ? '词法' : bad >= 0 ? '语法' : parts.includes('b') ? '语义' : '通过';
  return {
    prompt: `按词法→语法→语义分三遍检查，整遍通过才进入下一遍。单字符单词仅 a、b、1、+。表达式为一个或多个操作数用单个 + 连接，操作数是 a、b 或整数 1。变量只有 a 已声明。找最早失败的阶段。输入：${input}`,
    fields: ['词法通过（是/否）', '语法通过（是/否/跳过）', '首错阶段（词法/语法/语义/通过）'],
    answers: [invalid ? '否' : '是', invalid ? '跳过' : bad >= 0 ? '否' : '是', stage],
    steps: [invalid ? `字符 ${invalid} 不在允许的单词表内。` : '所有字符都是允许的单词，词法通过。',
      invalid ? '词法未通过，不能拿残缺的单词流做语法检查。' : bad >= 0 ? `按 + 分段，第 ${bad+1} 段${parts[bad] ? '不止一个操作数' : '缺操作数'}。` : '按 + 分段，每段恰为一个操作数。',
      stage === '通过' ? '形式正确，所有变量均已声明，三遍通过。' : stage === '语义' ? 'b 是合法变量名，但未声明，首错在语义阶段。' : `先在${stage}阶段失败，后续检查不执行。`],
  };
}

function wordJoin(i) {
  const [u,v,n,m] = [['ab','a',2,1], ['b','ab',0,2], ['ba','ε',2,3], ['ε','ba',1,2],
    ['ab','b',1,0], ['a','bb',3,2], ['b','a',0,0], ['ba','ab',1,2],
    ['aa','b',2,3], ['ε','b',0,1], ['a','ba',2,2], ['bb','a',1,3]][i];
  const left = u === 'ε' ? '' : u.repeat(n), right = v === 'ε' ? '' : v.repeat(m);
  return {
    prompt: `字母表为 {a,b}，空串写 ε，连接时不加分隔符。u=${u}，v=${v}，求 u 的 ${n} 次幂接 v 的 ${m} 次幂。`,
    fields: ['左串的幂', '连接结果', '结果长度'],
    answers: [left || 'ε', (left + right) || 'ε', String(left.length + right.length)],
    steps: [`将整个 ${u} 连写 ${n} 次得 ${left || 'ε'}。零次幂为空串。`,
      `右边连写后是 ${right || 'ε'}。把它接在左边之后，空串不添字符，得 ${(left+right) || 'ε'}。`,
      `按符号个数相加：${left.length} + ${right.length} = ${left.length+right.length}。`],
  };
}

const relations = ['+<*','+>+','+>)','*>+','*>*','*>)','(=)','(<+','(<*'];
function precedenceStep(i) {
  const [stack,next] = [['#N+N','*'], ['#N*N','+'], ['#(N',')'], ['#N+N','+'],
    ['#(N*N',')'], ['#(N','+'], ['#(N+N',')'], ['#N*N','*'], ['#(N','*'],
    ['#N+(N',')'], ['#N+N*N','+'], ['#(N+N','*']][i];
  const top = stack.at(-2);
  const relation = relations.find(pair => pair[0] === top && pair[2] === next)[1];
  const action = relation === '>' ? '归约' : '移进';
  return {
    prompt: `算符优先分析，只判下一动作。栈顶在右，N 是非终结符，# 为栈底。优先关系（栈内终结符在左）：${relations.join('、')}。栈：${stack}，向前看：${next}。`,
    fields: ['栈顶最近的终结符', '优先关系（<、=、>）', '下一动作（移进/归约）'],
    answers: [top,relation,action],
    steps: [`从右往左跳过 N，第一个终结符是 ${top}。`, `以 ${top} 为行、${next} 为列，读得 ${top}${relation}${next}。`,
      relation === '>' ? '栈内终结符优先，先归约，当前输入不前移。' : `关系为 ${relation}，将 ${next} 移进栈。`],
  };
}

export const frontEndUnits = {
  lexicalScan: {
    title: '词法切分与标识符计数', generate: lexicalScan,
    plain: '先给连续字符划分边界，再数单词。像把一句话剪成纸条，同名的纸条也可能出现多次。',
    terms: '词素是原文中切下来的片段，单词有类别。这里变量名归为标识符，数字串归为整数，运算符也算单词。',
    inputs: '圈出词法规则，分别求全部单词数、名字出现次数、不同名字数。',
    use: '仅按题面给出的小写字母、数字、运算符和空格处理。不是完整编程语言的词法规则。',
    steps: ['每次从未读部分的开头取最长合法单词，空格不计。','按首字符识别标识符，同名重复计次。','对标识符按完整拼写去重，比较去重前后的数量。'],
    check: '按原顺序拼回所有单词，应得到去除空格的原输入。不同名字数不超过出现次数。',
    deep: '最长匹配只比较同一位置起始的候选。字母开头时后续数字仍能并入名字；数字开头时遇到字母就结束整数。两个等号之间有空格时不能合并。',
    contrast: '数出场次数像点名记录，数不同拼写像整理名单。x 和 x1 是两个人。',
    mini: '最简示范：t2==t2 切为 t2 | == | t2。共 3 个单词、2 次标识符、1 种名字。',
    checks: [['x1 切为几个单词？',['两个','一个'],1,'数字可以跟在首字母后。'],['a+a 中出现几次标识符？',['两次','一次'],0,'两处都出现了名字。'],['p 和 p2 算同一种吗？',['是','否'],1,'比较完整拼写。']],
    probes: [['= = 可以合并成 == 吗？',['不能','可以'],0,'空格切断匹配。'],['2k 中的标识符是？',['2k','k'],1,'数字不能开头，2 单独成整数。'],['a+a+b 有几种名字？',['两种','三种'],0,'只保留 a 和 b。']],
  },
  frontCheck: {
    title:'词法、语法与语义的首错定位', generate:frontCheck,
    plain:'先查有没有不认识的字符，再看单词队形，最后查名字是否声明。哪一遍先失败就停在哪一遍。',
    terms:'词法检查单词是否合法，语法检查排列能否组成表达式，语义检查这里的变量名能否使用。',
    inputs:'先看允许的单词和表达式格式，再看已声明变量表，按指定顺序定位首错。',
    use:'题设简化为单字符单词和分遍检查；不代表真实编译器一定按此顺序报告错误。',
    steps:['遍历全部字符，对照允许集合。','词法通过后检查每个加号两边是否都有操作数，操作数之间有无运算符。','前两遍通过才对照变量声明；整数不需要声明。'],
    check:'出现不合法字符时，不给语法下结论。合法的名字也可能没有声明。',
    deep:'每一遍以前一遍的输出为输入。语法只要求操作数位置有合法名字或整数，并不保证名字有定义。分遍检查时，靠后的非法字符也会先于语法错误被发现。',
    contrast:'把“能拼出来”“能组成句子”“指得出对象”分成三列，前一列失败就停笔。',
    mini:'最简示范：1+b 中每个字符合法，两个操作数由 + 连接，形式正确。但只声明了 a，故 b 在语义检查失败。',
    checks:[['未声明的 b 属于允许的单词吗？',['是','否'],0,'声明不影响词法。'],['1++a 中间缺了什么？',['声明','操作数'],1,'两个加号之间需要一个操作数。'],['整数 1 要先声明吗？',['不用','要'],0,'本题只检查变量声明。']],
    probes:[['先见到 ++，末尾又有非法字符，哪一遍先失败？',['语法','词法'],1,'整遍词法先完成。'],['只有一个 a 时结构完整吗？',['完整','不完整'],0,'允许单个操作数。'],['b+1 的 b 未声明，首错属于？',['词法','语义'],1,'字符与结构都合法。']],
  },
  wordJoin: {
    title:'符号串的幂与连接', generate:wordJoin,
    plain:'把一整串当作一块印章，先按次数盖章，再把右边的结果接到左边。',
    terms:'字母表是可用符号的集合。符号串是有限个符号的有序排列，空串 ε 含零个符号。串长就是符号数。',
    inputs:'找出左右两个串和各自次数，再读清连接顺序。',
    use:'只处理单个串的非负整数次幂。串不是串的集合，不做语言的乘积或闭包。',
    steps:['左串整体重复，零次时取 ε。','同样求右串的幂，按左右顺序连接，ε 不写入非空结果。','分别算两边的长度再相加。'],
    check:'检查结果开头和结尾，再用次数乘原串长验算。长度相同不等于串相同。',
    deep:'连接不改变任何一边的内部顺序，因此长度相加。重复 n 次的长度为原长的 n 倍。零次幂取 ε，才能再接一次就恢复原串。',
    contrast:'ab 连写两次是 abab，不是分别重复每个字母得到 aabb；ab 接 a 与 a 接 ab 也不同。',
    mini:'最简示范：ba 的零次幂为 ε，接上 a 的三次幂得到 aaa，长度为 0 + 3 = 3。',
    checks:[['非空串的零次幂是？',['ε','原串'],0,'没有写下任何符号。'],['ε 接 ab 得？',['εab','ab'],1,'空串不添加符号。'],['ε 的长度是？',['0','1'],0,'ε 只是空串记号。']],
    probes:[['ba 连写两次得？',['bbaa','baba'],1,'重复的是整个块。'],['b 接 a 得？',['ba','ab'],0,'左边先写。'],['ab 的三次幂长多少？',['3','6'],1,'每次写两个符号。']],
  },
  precedenceStep: {
    title:'算符优先分析的下一步', generate:precedenceStep,
    plain:'在栈里找离栈顶最近的终结符，和输入端即将读到的符号配对，决定先读入还是先整理栈。',
    terms:'栈顶在右。终结符是实际运算符或括号，N 代表已经归约出的非终结符。向前看是尚未移进的输入符号。',
    inputs:'给出栈、下一个输入和优先关系。先找查表的行与列，只判一个动作。',
    use:'只对给定且无冲突的关系判一步，不构造优先表，不涉及结束标记的接受动作。',
    steps:['从栈顶向左跳过 N，找到最近终结符。','栈内符号在左，输入符号在右，按有序对查关系。','小于或等于时移进，大于时归约。'],
    check:'归约不消耗当前输入。优先关系的等号不要求两个符号长得相同。',
    deep:'优先关系定义在终结符之间。小于表示可以进入新短语，等于可连接同一结构的两个边界，大于提示栈中的短语已经到达右边界，应先归约。',
    contrast:'栈顶的 N 像一张折叠好的纸条，查优先关系时越过它，但不要真的把它弹出。',
    mini:'最简示范：栈 #(N，输入 )，查 ( 与 ) 得 =，所以移进右括号，而不是直接归约。',
    checks:[['栈 #N+N 中用哪个符号查行？',['N','+'],1,'跳过非终结符 N。'],['查表的列由谁给出？',['输入','栈底'],0,'向前看符号在右。'],['关系为 > 时下一步？',['移进','归约'],1,'先处理栈内短语。']],
    probes:[['跳过 N 是要从栈中删去它吗？',['否','是'],0,'仅查找时跳过。'],['栈内 +，输入 *，要查哪一对？',['* 与 +','+ 与 *'],1,'行列不可交换。'],['括号关系为 = 时？',['移进','归约'],0,'本题等于和小于均移进。']],
  },
};
