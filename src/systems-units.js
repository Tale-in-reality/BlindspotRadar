// Keep all candidates: the registry rejects ambiguous pages across unit families.
export function systemsSkills(text) {
  const t = text.normalize('NFKC').replace(/\s/g, '');
  if (/不考|不涉及|不讨论|不讲|排除|忽略|无需|不需|不要求|除外|不包括|不包含|不采用|不做|不必|不在范围|仅了解|目录/.test(t)) return [];
  if (/FIRST|FOLLOW|LL\(1\)|预测分析表|NFA|DFA|Cache|欧姆定律|需求价格弹性/i.test(t)) return [];
  if (/四元式/.test(t) && /表达式/.test(t) && /基本块/.test(t)) return [];
  const found = [];
  // Bind the action to its operands within a sentence, not across a list of headings.
  const tasks = t.split(/[。!?;]/);
  if (tasks.some(s => /表达式.{0,32}四元式|四元式.{0,16}表达式/.test(s) && /生成|写出|翻译|转换|给出|列出|构造/.test(s)) &&
      !/还原|逆向|反推|恢复|逆转换|定义|布尔|逻辑表达式|关系表达式|正[规则]式|正[规则]表达式|条件表达式|三元式|回填|跳转|短路|赋值|数组|函数调用|一元|单目|优化|公共子表达式/.test(t))
    found.push('quadruples');
  if (tasks.some(s => /划分.{0,8}基本块|基本块的?划分|确定基本块的?入口/.test(s) &&
      /跳转|转移指令|转向语句|入口语句|首指令|三地址|四元式|中间代码|goto/i.test(s)) &&
      !/流图|数据流分析|循环优化|有向无环图|DAG|活跃变量|异常处理/i.test(t))
    found.push('blockLeaders');
  if (/页表/.test(t) && tasks.some(s => /(?:逻辑地址|虚拟地址|虚地址).{0,32}物理地址/.test(s) &&
      /转[换化]|变换|换算|映射到|计算|求|查页表/.test(s)) &&
      !/逆向|反推|定义|段页|多级|[二三四五两2-5]级|反置|快表|TLB|缺页|页面置换|按字编址|越界|访问时间/i.test(t))
    found.push('pageAddress');
  return found;
}

// Split at the last top-level low-precedence operator (binary, left associative).
function quadruples(i) {
  const input = ['a+b*c-d', '(a+b)*(c-d)', 'a-(b-c)*d', 'a-b-c*d',
    'x*(y+z*w)', '(p-q-r)*s', 'a*b+c*d', 'a-(b-(c-d))',
    '(a+b)*(a+b)', 'x*y*z-w', 'm+n-(p+q)', 'u*(v-w)+x'][i];
  const answers = [], steps = [];
  function emit(expr) {
    if (expr.length === 1) return expr;
    let depth = 0, sum = -1, product = -1;
    for (const [j, c] of [...expr].entries()) {
      if (c === '(') depth++;
      else if (c === ')') depth--;
      else if (!depth && '+-'.includes(c)) sum = j;
      else if (!depth && c === '*') product = j;
    }
    const cut = sum < 0 ? product : sum;
    if (cut < 0) return emit(expr.slice(1, -1));
    const left = emit(expr.slice(0, cut)), right = emit(expr.slice(cut + 1));
    const out = `t${answers.length + 1}`, op = expr[cut];
    const row = `(${op},${left},${right},${out})`;
    answers.push(row);
    steps.push(`处理 ${expr}：左边取 ${left}，右边取 ${right}，算 ${left}${op}${right} 存入 ${out}，写 ${row}。`);
    return out;
  }
  emit(input);
  return {
    prompt: `写出算术表达式的三条四元式。括号优先，* 高于同级的 + 和 -，同级左结合。按左子树、右子树、根的顺序，每次运算都生成新临时量 t1、t2、t3，不合并重复项。格式 (运算符,左操作数,右操作数,结果)，保留括号。表达式：${input}`,
    fields: ['第一条四元式', '第二条四元式', '第三条四元式'], answers, steps,
  };
}

function blockLeaders(i) {
  // Conditional jump, optional unconditional jump, instruction to locate.
  const [branch, yes, jump, to, selected] = [
    [2,5,4,7,3], [3,1,0,0,6], [2,6,5,6,6], [4,7,6,2,4],
    [1,4,3,7,1], [3,6,4,2,5], [5,3,0,0,2], [2,4,6,1,7],
    [3,5,5,7,5], [4,2,7,1,7], [1,6,5,3,4], [6,1,0,0,6],
  ][i];
  const code = ['x=a', 'y=x+1', 'x=x-1', 'z=x+y', 'y=y+1', 'x=x+2', 'z=x'];
  code[branch - 1] = `if a>0 goto ${yes}`;
  if (jump) code[jump - 1] = `goto ${to}`;
  const ordered = list => [...new Set(list)].sort((a,b) => a-b);
  const targets = ordered(jump ? [yes,to] : [yes]);
  const after = [branch,jump].filter(n => n && n < code.length).map(n => n + 1);
  const leaders = ordered([1, ...targets, ...after]);
  const start = leaders.findLast(n => n <= selected);
  const next = leaders.find(n => n > selected);
  const range = `${start}-${next ? next - 1 : code.length}`;
  return {
    prompt: `划分基本块，不删不可达代码。前两栏按行号升序去重，用逗号分隔；第 ${selected} 条所在块填起止行号，如 3-4，单行也写两端。指令：${code.map((s,j) => `${j+1}:${s}`).join('；')}`,
    fields: ['跳转目标行', '全部入口行', `包含第 ${selected} 条的块`],
    answers: [targets.join(','), leaders.join(','), range],
    steps: [`第 ${branch} 条跳到 ${yes}${jump ? `，第 ${jump} 条跳到 ${to}` : ''}。只收 goto 后的数，去重得 ${targets}。`,
      `第 1 条、目标 ${targets}、跳转后紧邻的 ${after} 合并，入口为 ${leaders}。`,
      `从第 ${selected} 条往前找最近的入口 ${start}，${next ? `到下个入口 ${next} 之前` : '直到末行'}，范围 ${range}。`],
  };
}

function pageAddress(i) {
  const [size, address, frames] = [
    [1024, 2307, [6,2,5,1]], [256, 255, [4,3,7,1]], [512, 512, [2,0,6,1]],
    [1024, 4095, [1,7,2,5]], [4096, 8192, [4,6,3,0]], [256, 777, [5,3,7,0]],
    [512, 1056, [6,4,1,7]], [2048, 3000, [3,7,6,2]], [4096, 0, [2,5,1,3]],
    [1024, 1023, [0,3,7,2]], [2048, 6154, [1,2,5,6]], [256, 511, [6,4,0,7]],
  ][i];
  const page = Math.floor(address / size), offset = address % size;
  const frame = frames[page], physical = frame * size + offset;
  return {
    prompt: `分页地址转换，按字节编址，编号从 0 开始，各页均有效且已驻留。每页 ${size} B，逻辑地址 ${address}。页表（页号→页框号）：${frames.map((f,p) => `${p}→${f}`).join('，')}。均填十进制整数，不写单位。`,
    fields: ['逻辑页号', '页内偏移', '物理地址'],
    answers: [page, offset, physical].map(String),
    steps: [`${address} ÷ ${size} 的整数商是 ${page}。前面跨过几整页，页号就是几，不加 1。`,
      `减去前面整页的字节数：${address} - ${page} × ${size} = ${offset}，小于 ${size}。`,
      `查第 ${page} 页对应的页框 ${frame}，从框首地址 ${frame * size} 再走 ${offset} 字节：${frame} × ${size} + ${offset} = ${physical}。`],
  };
}

export const systemsUnits = {
  pageAddress: {
    title: '查页表把逻辑地址转换为物理地址', generate: pageAddress,
    plain: '程序以为自己的书页挨在一起，内存却可能把每页放在不同格子里。页表告诉你去哪一格，页内第几个字节不用换。',
    terms: '页是程序地址空间中的一段，页框是内存中等大的位置。页号查表得页框号，页内偏移是距这一页起点的字节数。',
    inputs: '给定逻辑地址、每页字节数和页表，找到程序实际读写的内存位置。',
    use: '单级页表，按字节编址，页和页框等大且从 0 编号，只计算有效且已驻留的页。',
    steps: ['把逻辑地址除以每页字节数，整数商是页号。', '余数是页内偏移，刚好整除表示到了新页的第一个字节。',
      '用页号查表。页框号乘每页字节数得到框首地址，再加原偏移。'],
    check: '用物理地址反除页大小，商应为表中的页框号，余数应与逻辑地址的余数一致。',
    deep: '页表搬动的是整页，页内字节顺序不变。若每页有 2 的 n 次方个字节，地址的低 n 位就是偏移；转换只替换高位。',
    contrast: '页号像目录里的章节号，页框号像书架的格号。拿章节号直接乘页大小再加偏移，只会算回逻辑地址。',
    mini: '最简示范：每页 16 B，地址 35 = 2 × 16 + 3。表中 2→5，实际位置是 5 × 16 + 3 = 83。',
    checks: [['每页 8 B，地址 8 属于哪页？',['第 0 页','第 1 页'],1,'第 0 页只含地址 0 到 7。'],
      ['页大小为 8 B，最大偏移是？',['7','8'],0,'从 0 开始数八个字节。'],
      ['页表给出 3→6，第 3 页要乘页大小的是？',['3','6'],1,'6 才是内存里的页框号。']],
    probes: [['页号用除法的哪一部分？',['商的整数部分','余数'],0,'只数前面跨过的完整页。'],
      ['地址刚好是页大小的整数倍，偏移为？',['页大小','0'],1,'整除时没有余量。'],
      ['查到页框 0，偏移 5，物理地址是？',['5','0'],0,'框首为 0，仍要加偏移。']],
  },
  blockLeaders: {
    title: '按跳转指令划分基本块', generate: blockLeaders,
    plain: '把指令清单剪成几段。进入一段后就能一路顺着读到段尾，中途没人能跳进来，也不会提前跳走。编译器可以在段内分析哪些计算能复用。',
    terms: '基本块是满足这种条件的最长连续指令段。入口是第一条指令。goto 后的行号是目标，if 表示有条件地跳。',
    inputs: '按行号读中间代码，先圈跳转目标，再补齐入口，最后定位指定指令属于哪一块。',
    use: '只含顺序语句和直接跳转，按静态清单划分，不推断条件真假，不删除不可达指令。',
    steps: ['逐行找 goto，抄它后面的目标行号，不抄跳转指令自己的行号。',
      '加上首行和每次跳转的下一行（若存在），排序去重。无条件跳转也切断原块。',
      '从一个入口到下个入口前一行是一个块，末块到清单结尾。'],
    check: '各块不重不漏；跳转只能在块尾，所有跳转目标必须是块首。单行也能成块。',
    deep: '跳转目标可能从别处直接到达，所以不能放在块中间。跳转后不一定顺序执行，所以也要断开。剩下的相邻指令没有出入口，才能合成最长的一段。',
    contrast: '把箭头的落点标成新段的开头，把箭头的起点标成旧段的结尾。两处标记可能紧挨着。',
    mini: '最简示范：共五行，只有第 2 行 if x>0 goto 5。目标是 5，补首行 1 和跳转后继 3，划为 1-2、3-4、5-5。',
    checks: [['第 2 行 goto 6，目标是？',['6','2'],0,'箭头落在第 6 行。'],
      ['两处跳到同一行，该行算几个入口？',['两个','一个'],1,'按行号去重。'],
      ['相邻入口为 3、7，前一块到哪行？',['6','7'],0,'第 7 行已是下一块的开头。']],
    probes: [['向前跳回第 1 行也记目标吗？',['不记','记'],1,'方向不影响入口判断。'],
      ['最后一条是跳转，补清单外的下一行吗？',['不补','补'],0,'入口必须实际存在。'],
      ['入口为 2 和 3，第 2 行所在块是？',['2-3','2-2'],1,'两个入口不能属于同一个块。']],
  },
  quadruples: {
    title: '算术表达式翻译为四元式', generate: quadruples,
    plain: '一条指令只做一次运算。把长算式拆成小算式，每算完一步就给结果贴个名字，后面直接用这个名字。',
    terms: '四元式的四格依次是运算符、左操作数、右操作数、存放结果的名字。t1 等是编译器新取的临时名。',
    inputs: '读清括号、优先级和结合方向，把表达式翻译成后续生成机器指令时可用的中间代码。',
    use: '只处理二元加、减、乘；先左子树再右子树，不做优化，不生成赋值或跳转。',
    steps: ['圈出最后做的运算，再往下拆。先处理左边，直到找到两边都是现成值的运算，结果记 t1。',
      '把算过的部分整体换成临时名。按原顺序找下一对就绪的操作数，结果记 t2。',
      '最后写最外层运算，左、右位置照抄，结果记 t3。减法尤其不能交换。'],
    check: '从最后一行开始，把每个临时名换回带括号的算式，应还原原来的运算顺序。',
    deep: '运算要等两个操作数都算好才能发出，这就是后序遍历。a-b-c 等于 (a-b)-c，最后做右边的减号；a-(b-c) 则相反。',
    contrast: '优先级决定分组，不规定两组独立运算谁先写。例如 (a+b)-c*d 按题约先写左边的加法，再写右边的乘法。',
    mini: '最简示范：a-b*c 先写 (*,b,c,t1)，把乘积替成 t1，剩 a-t1，写 (-,a,t1,t2)。',
    checks: [['a+b*c 先算哪部分？',['a+b','b*c'],1,'乘法先和它的两个操作数组成一组。'],
      ['两处相同的 a+b 要合并吗？',['不合并','合并'],0,'本题不做公共子表达式优化。'],
      ['x-t2 的右操作数是？',['x','t2'],1,'第二个操作数写在第三格。']],
    probes: [['a-b-c 的第一次运算是？',['a-b','b-c'],0,'无括号时减法左结合。'],
      ['(a+b)*(c-d) 左边已存 t1，下一步算？',['乘法','c-d'],1,'右边也要先得到一个可用的值。'],
      ['a-(b*c) 的乘积存 t1，最终算？',['a-t1','t1-a'],0,'临时名替换的是减号右边。']],
  },
};
