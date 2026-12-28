// Local exercises: selected by concepts, not by chapter, file name or position.
export function compilerSkill(text) {
  const t = text.replace(/\s/g, '');
  if (/不考|不涉及|不讨论|不讲|排除|忽略|无需掌握|不要求/.test(t)) return null;
  if (/编译器|编译程序/.test(t) && /源语言|源程序/.test(t) && /目标语言|目标程序/.test(t) && /等价|语义不变/.test(t)) return 'compiler';
  if (/(?:文法(?:和语言|与语言)?的?分类|判断文法类型|型文法)/.test(t) &&
      (new Set(t.match(/[0-3]型/g)).size >= 2 || /(?:正规|正则)文法/.test(t) && /上下文无关文法/.test(t))) return 'grammarType';
  if (/(?<![a-z])LR(?:\((?:1|k)\))?分析(?:器(?:的)?(?:逻辑结构|运行)|算法|过程|.{0,15}(?:移进|归约|ACTION))/i.test(t) && !/冲突消解|构造.{0,6}分析表/.test(t)) return 'lrStep';
  return null;
}

const signed = n => n < 0 ? String(n) : '+' + n;
function translation(i) {
  const x = (5*i+7)%13 - 5, a = (i%2 ? -1 : 1)*(2+i%5), b = 2+i%4;
  // Include faulty translations that agree at the supplied input.
  const c = b + Number(i%3 === 2), d = a*b + (i%3 === 1 ? -a : (b-c)*x);
  const source = (x+a)*b, target = x*c+d;
  const same = b === c && a*b === d;
  return {
    prompt:`编译核对：整数运算，无溢出、无副作用。取 x=${x}。源：(x${signed(a)})×${b}；目标：x×${c}${signed(d)}。分别算输出，再判断对所有整数是否等价。`,
    fields:['源程序输出','目标程序输出','全域判断（等价/不等价）'],
    answers:[String(source),String(target),same?'等价':'不等价'],
    steps:[`先算括号：${x}${signed(a)}=${x+a}，再乘 ${b} 得 ${source}。`,
      `目标先乘：${x}×${c}=${x*c}，再算 ${x*c}${signed(d)}=${target}。`,
      `展开源式为 x×${b}${signed(a*b)}，目标式为 x×${c}${signed(d)}。${same?'系数与常数项都相同，故等价。':`两式${b!==c?'系数':'常数项'}不同，故不等价。取 x=${x+1} 时分别为 ${(x+1+a)*b} 和 ${(x+1)*c+d}。`}`],
  };
}

function classification(i) {
  const a = 'abcdefghijkm'[i], b = 'nopqrstuvwxy'[i];
  // Rules of type 1 below also satisfy the stricter context-preserving form.
  const [type, rules, why] = [
    [3,[`S→${a}A`,`A→${b}A`,`A→${a}`],'所有规则统一右线性'],
    [2,[`S→${a}A${b}`,`A→${b}A`,`A→${a}`],'第一条右部把非终结符夹在中间，不是线性边界形式'],
    [1,[`S→${a}A`,`${a}A→${a}${b}A`,`A→${b}`],'第二条在保留左侧终结符的条件下改写 A，左部不再是单个非终结符'],
    [0,[`S→${a}A`,`${a}A→${b}`,`A→${a}`],'第二条把两个符号缩为一个，不满足非收缩条件'],
    [3,[`S→A${a}`,`A→A${b}`,`A→${a}`],'所有规则统一左线性'],
    [2,[`S→${a}A`,`A→S${b}`,`A→${a}`],'第一条右线性，第二条左线性，方向不统一'],
  ][i%6];
  const single = type >= 2, nonshrinking = type !== 0;
  return {
    prompt:`文法分类：开始符号 S，大写为非终结符，小写为终结符。全部产生式：${rules.join('，')}。按非收缩判 1 型；3 型限统一左线性或统一右线性（每条恰含一个终结符）。只判给定文法的最严格类型，不判语言。`,
    fields:['左部均为单个非终结符（是/否）','每条右部长度均不小于左部（是/否）','最严格类型（填 0、1、2 或 3）'],
    answers:[single?'是':'否',nonshrinking?'是':'否',String(type)],
    steps:[`逐条看箭头左边：${rules.map(r=>r.split('→')[0]).join('、')}，${single?'均是单个大写字母。':'第二条含终结符。'}`,
      `左、右长度依次为 ${rules.map(r=>r.split('→').map(s=>s.length).join('→')).join('、')}，${nonshrinking?'没有缩短。':'有缩短。'}`,
      `${why}，结合前两步，最严格为 ${type} 型。`],
  };
}

// The only variable in S's right side is A. With one production for
// each left side the handle and the lookahead are unambiguous.
function trace(i) {
  const prefix = ["","p","pq","q"][Math.floor(i/3)];
  const body = ["","a","ab"][i%3], suffix = i%2 ? "cd" : "d";
  const read = prefix + body, states = [0], edges = [];
  for (const [j,sym] of [...read].entries()) {
    const to = 2 + j*3 + i;
    edges.push(states.at(-1)+"—"+sym+"→"+to);
    states.push(to);
  }
  const next = 25+i, from = states[prefix.length];
  edges.push(from+"—A→"+next);
  return {
    prompt:`归约轨迹：S→${prefix}A${suffix}，A→${body||"ε"}。输入为 ${read+suffix}$，状态栈初始为 0。状态转移：${edges.reverse().join("，")}。移进至首次按 A 归约，执行这次归约后停下。求累计移进数、本次弹栈数、新栈顶和向前看符号。`,
    fields:["累计移进数","本次弹出状态数","归约后栈顶","归约后向前看符号"],
    answers:[String(read.length),String(body.length),String(next),suffix[0]],
    steps:[`A 之后必须留下 ${suffix}，前面${read?"的 "+read+" 需移进":"不需移进"}，共 ${read.length} 次。栈为 ${states.join(" ")}。`,
      `A 的右部 ${body||"ε"} 长度为 ${body.length}，只弹这么多，不弹掉前缀或初态。`,
      `弹完栈顶为 ${from}，走 ${from}—A→${next}，压入 ${next}。`,
      `归约不消耗输入，剩 ${suffix}$，先看 ${suffix[0]}。`],
  };
}

function lr(i) {
  const shift = i%4 === 0, n = shift ? 0 : [0,2,0,1][i%4];
  const stack = [0,2+i,16+i,30+i];
  const input = ['ab$','b$','c$','$'][i%4];
  const id = 1+i, from = stack.at(-1-n), next = 50+i;
  const right = ['ε','a','ab'][n], left = i%2 ? 'E' : 'T';
  const action = `ACTION[${stack.at(-1)},${input[0]}]=${shift?'s'+next:'r'+id}`;
  const table = shift ? '' : `产生式${id}：${left}→${right}；` +
    stack.slice(1).map((state,j)=>`GOTO[${state},${left}]=${state===from?next:70+3*i+j}`).join('，')+'。';
  return {
    prompt:`LR 单步：状态栈：${stack.join(' ')}；剩余输入：${input}；${action}。${table}栈顶在右，输入从左读，$ 为结束符。仅执行一次动作，填新栈顶和新的向前看符号。`,
    fields:['动作（移进/归约）','弹出的状态个数','动作后的栈顶状态','下一次向前看符号'],
    answers:[shift?'移进':'归约',String(n),String(next),input[shift?1:0]],
    steps:[`${action}，${shift?'s 表示移进，数值是目标状态。':'r 表示归约，数值是产生式编号。'}`,
      shift?'移进只压入，不弹出，故为 0。':`右部 ${right} 含 ${n} 个符号，故弹 ${n} 个状态。`,
      shift?`直接压入 ${next}，它就是新栈顶。`:`弹出后栈顶为 ${from}，查左部对应的 GOTO[${from},${left}]=${next} 并压入。`,
      shift?`移进用掉 ${input[0]}，下一符号为 ${input[1]}。`:`归约不读输入，下一符号仍为 ${input[0]}。`],
  };
}

export const compilerUnits = {
  compiler: {
    title:'编译前后语义等价核对', generate:translation, practiceCount:23,
    plain:'编译器把源程序译成目标程序。写法可以变，但题目约定的输入输出关系不能变。',
    terms:'源程序是翻译前的程序，目标程序是翻译结果。这里的语义只指一个整数表达式对各输入给出的值。',
    inputs:'先圈同一个输入 x，再分两行写源式和目标式。题目既问这个输入，也问全部输入。',
    use:'只讨论没有溢出、舍入和副作用的整数一次式，不是任意程序的等价判定。',
    steps:['源式先算括号，再乘。','目标式独立代入，按乘法优先计算。','用分配律展开，比较 x 的系数与常数项。'],
    check:'找出一个反例即可否定等价；单个输入相等不能证明等价。',
    deep:'(x+a)×b=bx+ab。若对所有整数都相等，取 x=0 可确定常数项，再取 x=1 可确定系数。反过来，两项都相同就处处相等。',
    contrast:'把源和目标看作两张价目表：单价和固定费都相同，任意购买量才收费相同。',
    mini:'最简示范：(x+1)×2 展开得 2x+2。若目标是 3x+2，x=0 都得 2，但 x=1 分别得 4、5，故不等价。',
    checks:[['(x+3)×4 先算哪一步？',['加法','乘法'],0,'括号优先。'],['x×4+3 中哪一项不随 x 变化？',['4','3'],1,'3 是常数项。'],['某次试算相同能证明等价吗？',['不能','能'],0,'需要覆盖全部允许输入。']],
    probes:[['(2+5)×3 中要乘 3 的是？',['5','整个和'],1,'乘数作用于整个括号。'],['x×2−1，x=3 时结果？',['5','3'],0,'先乘后减。'],['两式在一个输入上不同，能否否定等价？',['可以','不可以'],0,'一个反例就足够。']],
  },
  grammarType: {
    title:'按产生式判文法类型', generate:classification,
    plain:'产生式是一条替换规则。判文法类型要逐条检查，不能只挑看上去最简单的一条。',
    terms:'箭头左边是被替换的串，右边是替换结果。大写字母能继续改写，叫非终结符；小写字母是终结符。',
    inputs:'看全部产生式的左右部，每个字母算一个符号。最严格指满足的限制最多，按 3、2、1、0 依次尝试。',
    use:'只处理无空串、左部含非终结符的文法。判的是这套规则，不是它生成的语言能否改用更严格的文法描述。',
    steps:['左部全是单个非终结符才可能为 2 型或 3 型。','逐条比长度。若左部不全为单个非终结符，无缩短为 1 型，否则为 0 型。','左部合格时检查右部：全为 a 或 aB，或全为 a 或 Ba，是 3 型；其余为 2 型。'],
    check:'a 表示任一终结符，B 表示任一非终结符。检查整套方向，不能把左右线性混用算成 3 型。',
    deep:'3 型（正规）在 2 型（上下文无关）上进一步限制右部。无空串时单符号左部一定不收缩。本题用非收缩规则判 1 型，0 型允许缩短。',
    contrast:'先把每个箭头左侧框起来，再在右侧标记大写字母的位置。只要有一条越界，就要退到更宽松的一类。',
    mini:'最简示范：S→aS，S→b。左部都是 S，长度不缩短，右部统一右线性，故为 3 型。把第一条改成 S→aSb，就只能判 2 型。',
    checks:[['aA 能算单个非终结符吗？',['能','不能'],1,'a 也占一个符号。'],['AB 改写为 ab 会缩短吗？',['不会','会'],0,'两边长度都是 2。'],['右部 aAb 符合本题 3 型吗？',['不符合','符合'],0,'非终结符夹在中间。']],
    probes:[['左部 AB 是几个符号？',['一个','两个'],1,'分别计数。'],['aB 改写为 b 是非收缩吗？',['否','是'],0,'长度由 2 变为 1。'],['一条右线性是否足以判整个文法为 3 型？',['是','否'],1,'必须逐条满足同一方向。']],
  },
  lrStep: {
    title:'LR 分析器单步与归约轨迹', generate:lr,
    plain:'LR 分析器从左到右读输入。移进是读入一个符号；归约是把已识别的右部换成左部，不读新符号。',
    terms:'状态栈记录分析进度。向前看符号是尚未读入的第一个符号。ACTION 决定动作，GOTO 给出识别一个非终结符后进入的状态。ε 为空串。',
    inputs:'栈顶在右，剩余输入的首符号在左。本地示例自带表项，不复原课件插图或教师原题。',
    use:'按确定的表项执行一步，或按给定文法和转移跟踪到首次归约，不涉及建表、冲突、接受或报错。',
    steps:['按当前栈顶和向前看符号查 ACTION，s 是移进，r 是归约。','移进不弹栈。归约按右部长度弹状态，空串弹 0 个。','移进压入 s 后的状态；归约按弹出后栈顶和左部查 GOTO，再压入。','移进才越过一个输入符号。归约保留原来的向前看符号。'],
    check:'r 后面是规则编号，不是目标状态。只数状态栈，不把文法符号也算进去。',
    deep:'每读入或归并出一个文法符号，就多记录一个到达状态。归约先撤销右部对应的状态，再走左部转移，所以栈高变为原高减右部长度加一。',
    contrast:'一只手标栈顶，另一只手指输入。归约时输入那只手不动，栈顶先退再前进。',
    mini:'最简示范：栈 0 4，输入 b$。若查到 s7，压 7 后输入为 $。若改为按 A→a 归约，弹 4，查 GOTO[0,A]=6，栈为 0 6，输入仍是 b$。',
    checks:[['r5 的 5 是什么？',['状态','规则编号'],1,'r 表示按规则归约。'],['空串归约弹几个状态？',['0','1'],0,'空串长度为 0。'],['归约用哪个栈顶查 GOTO？',['弹出前','弹出后'],1,'先撤销右部。'],['移进会消耗几个输入符号？',['一个','零个'],0,'移进读入当前符号。']],
    probes:[['s6 是什么动作？',['移进','归约'],0,'s 表示移进。'],['按 B→xy 归约弹几个状态？',['一个','两个'],1,'按右部长度弹栈。'],['按 A→a 归约应查哪列 GOTO？',['a','A'],1,'按左部非终结符查列。'],['归约前向前看为 b，归约后呢？',['仍是 b','跳过 b'],0,'归约不读输入。']],
  },
};

export function compilerLesson(key, units = compilerUnits) {
  const u = units[key];
  return {
    method:key, concept:u.title, intro:u.plain, points:[u.mini,u.deep,u.check],
    example:u.generate(0), questions:Array.from({length:u.practiceCount ?? 11},(_,i)=>u.generate(i+1)).concat(key==="lrStep" ? Array.from({length:12},(_,i)=>trace(i)) : []),
    source:'本地补充示范与变式 · 资料提供主题，非教师原题或考频依据',
  };
}
