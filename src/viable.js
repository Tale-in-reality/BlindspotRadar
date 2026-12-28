export function viableSkill(text) {
  const t=text.normalize("NFKC").replace(/\s/g,"");
  if (/不考|不涉及|除外|排除|不讲|忽略|无需掌握|不要求/.test(t)) return null;
  return /活前缀/.test(t) && /DFA|确定有限自动机|项目集|项集规范族/i.test(t) ? "viable" : null;
}

// LR(0) item automaton of Z→S, S→xA|yB, A→aA|d, B→bB|c.
// Both arms have a loop and distinct completed items after reducing a suffix.
const graph = [
  {x:1,y:2,S:3}, {A:4,a:5,d:6}, {B:7,b:8,c:9}, {}, {},
  {A:10,a:5,d:6}, {}, {}, {B:11,b:8,c:9}, {}, {}, {},
];
function generate(i) {
  const word=["xaA","ybc","xab","yaB","aA","xaaad","ybB","xAd","ybba","yB","xaac","ybbbc"][i];
  const transitions=graph.flatMap((row,from)=>Object.entries(row).map(([s,to])=>"I"+from+"—"+s+"→I"+to));
  const path=["I0"], moves=[];
  let state=0;
  for(const symbol of word){
    const next=graph[state][symbol];
    if(next===undefined) break;
    moves.push("I"+state+" 读 "+symbol+" 到 I"+next);
    state=next;
    path.push("I"+state);
  }
  const ok=moves.length===word.length;
  return {
    prompt:"给出 LR(0) 活前缀 DFA，初态 I0，所有列出的状态均接受；未列的转移不存在。边："+transitions.join("，")+"。待查符号串："+word+"。每个字母是一个文法符号，大小写有别。到第一次无边就停。",
    fields:["已走过的状态序列（含 I0，用 → 分隔）","首次无边的位置（从 1 数，全部走通填无）","是活前缀吗（是/否）"],
    answers:[path.join("→"),ok?"无":String(path.length),ok?"是":"否"],
    kind:"statePath",
    steps:[moves.length?moves.join("；")+"。":"初态就没有匹配边，只记 I0。",
      ok?"每个符号都已沿相应边读完。":"已读 "+moves.length+" 个，I"+state+" 没有标记为 "+word[moves.length]+" 的边，失败位置为 "+path.length+"。",
      ok?"走完且停在接受态，是活前缀；不保证它本身是句子。":"无法走完，不是活前缀。不能跳过缺边的符号。"],
  };
}
export const viableUnits={viable:{
  title:"沿 LR 项目集自动机验证活前缀", generate,
  plain:"把栈里的文法符号从左到右当成路线。每一步必须从所在状态找到标着当前符号的箭头。",
  terms:"活前缀是规范句型中不越过句柄右端的前缀。句柄是下一次最右推导逆过程要归约的那一段。DFA 是给定状态与符号后至多只有一个去向的自动机。I0 读作初始项目集。",
  inputs:"题目给初态、有向边和待查串。大写非终结符也要沿边走，它可能是归约后压入栈的符号。",
  use:"只验证给定 LR 活前缀自动机中的路径，不把所有普通 DFA 的状态都视为接受态，也不据此断言完整输入可被语法接受。",
  steps:["先写初态。每读一个符号，查当前状态对应的出边，写下到达状态。","无边立即停。失败位置等于已走边数加一。","检查是否走完且停在接受态。"],
  check:"重复进入同一状态也要记下。不能从别的状态借一条边，不能擅自把大写字母展开。",
  deep:"项目里的点标出识别进度。例如 S→x·A 在读到 A 后成为 S→xA·。确定的项目集转移把所有能跨过同一符号的项目推进一位，再补齐可能开始的项目。沿边走完说明这串符号能出现在分析栈上，不等于已完成整句分析。",
  contrast:"别先猜能不能成句。可以用一张纸遮住后面的字母，一次只问当前位置能否走下一步。",
  mini:"示范：仅有 I0—m→I1、I1—N→I2，均为接受态。查 mN，轨迹 I0→I1→I2，走通；把第二个字母改为 n，I1 没有 n 边，停在 I1，第 2 位失败。",
  checks:[["自环走一次，状态要再记一次吗？",["要","不要"],0,"每条边对应一次记录。"],["读完两个符号后无路可走，下一符号在第几位？",["2","3"],1,"从一开始计数。"],["活前缀一定是完整句子吗？",["是","否"],1,"允许只是栈的一段。"]],
  probes:[["走过三条边，含初态共记几项？",["三项","四项"],1,"另加初态。"],["第一个符号无边，填哪一位？",["1","0"],0,"题目从一计数。"],["别的状态有对应边可以借用吗？",["可以","不可以"],1,"只看当前状态。"]],
}};
