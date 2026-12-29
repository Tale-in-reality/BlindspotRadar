import {grade} from "./learn.js";
import {questionKey} from "./questions.js";
import {revision} from "./topics.js";
import {questionVersion} from "./outcomes.js";
import {unseenKeys} from "./training.js";
import {foundation, bridgeFor, firstMove} from "./coaching.js";

function supported(c,q,blocked){
  return q && !q.unverified && q.fields.length > 1 && q.fields.length===q.answers.length &&
    q.fields.length===q.steps.length && !c.reserved?.includes(questionKey(q)) && !blocked(JSON.stringify(q));
}
function available(c,l,blocked){
  const p=c.pages[c.active];
  return p?.on && !p.unverified && c.groups.length && l?.stage==="lesson" &&
    !l.session && supported(c,l.example,blocked) && !!foundation(l.method,blocked,l.example);
}
export function guidedQuestion(c,l,blocked){
  if(!available(c,l,blocked))return;
  const g=l.guided;
  if (!g || g.rev!==revision(c.pages[c.active])) return;
  const q=[l.example,...l.questions].find(x=>questionVersion(x)===g.version);
  if(supported(c,q,blocked))return q;
}
// The tag calculation includes both other values, so it must be shown last.
function column(method,q,position){
  return method==="cache" ? q.fields.length-1-position : position;
}
// Field order and rule order are not identical in every template. Do not pick
// a hint by inspecting the current answer (especially for empty LL cells).
function taskFor(method,field,i,card){
  if(method==="staticNat" && i===0)return firstMove(method,card);
  if(method==="precedenceStep" && i===2)return "只依据刚查出的优先关系选择动作，不要按算术习惯猜测。";
  if(method==="ll")return "先定位行列，逐条核对候选式的 FIRST。可空时再查左部 FOLLOW，最后判断是否有可用规则。";
  if(method==="first")return card?.steps[field.startsWith("FOLLOW") ? 2 : 1];
  if(method==="spool")return card?.steps[i+1];
  if(method==="lrStep" && field==="累计移进数")return "先标出归约前必须读完的前缀。每越过一个输入符号才记一次移进。";
  if(method==="derivation")return field.startsWith("撤销") ? card?.steps[2] : card?.steps[1];
  return card?.steps[i];
}
export function guidedView(c,l,blocked){
  if (!l?.guided) return;
  const q=guidedQuestion(c,l,blocked);
  if(!q)return;
  const g=l.guided, complete=g.done.length===q.fields.length;
  const done=g.done.map((record,j)=>{
    const i=column(l.method,q,j);
    return {helped:record.helped,mistakes:record.mistakes,name:q.fields[i],why:q.steps[i],answer:q.answers[i]};
  });
  const i=column(l.method,q,done.length);
  const view={prompt:q.prompt,example:q===l.example,field:q.fields[i],total:q.fields.length,
    done,errors:g.errors,round:g.round,complete,feedback:""};
  if(complete){
    view.review=done.filter(x=>x.helped || x.mistakes).map(x=>x.name);
  } else {
    const card=foundation(l.method,blocked,q);
    const task=taskFor(l.method,view.field,i,card);
    if(task && !blocked(task))view.task=task;
    if(g.misses){
      const {prerequisite,counterexample}=bridgeFor(l.method,blocked);
      const feedback=g.misses===1 ? `这一步还不对。核对「${view.field}」的前置条件：`+(prerequisite || card?.inputs || "重新圈出本步需要的条件。") :
        g.misses===2 && counterexample ? "换个反例："+counterexample :
        "先停一下，回到已知条件。"+(card?.check || "")+" 仍卡住可只看本步。";
      if(!blocked(feedback))view.feedback=feedback;
    }
  }
  if(!blocked(JSON.stringify(view)))return view;
}
export function guideStep(c,b,blocked){
  const l=c.lessons[c.active],p=c.pages[c.active];
  if(b.op==="start"){
    if(!available(c,l,blocked))throw Error("请从有分步示范的讲义开始");
    if(guidedQuestion(c,l,blocked))throw Error("请继续当前带做");
    // Reserve the first eligible independent item even if other items are blocked.
    const fresh=unseenKeys(c,l);
    const choices=l.questions.filter(x=>fresh.has(questionKey(x)) && supported(c,x,blocked));
    const q=choices.findLast(x=>questionKey(x)!==questionKey(choices[0])) || l.example;
    l.guided={rev:revision(p),version:questionVersion(q),done:[],errors:0,misses:0,round:1};
    const key=questionKey(q);
    c.seen=[...new Set([...(c.seen||[]),key])];
    c.exposures??={};
    c.exposures[key]=Math.max(1,c.exposures[key]||0);
    return;
  }
  const q=guidedQuestion(c,l,blocked);
  if(!q)throw Error("题目或资料已变化，请重新进入讲义");
  const g=l.guided,i=column(l.method,q,g.done.length);
  if(b.op==="retry"){
    g.done=[];g.misses=0;g.round++;return;
  }
  if(g.done.length>=q.fields.length||!["try","show"].includes(b.op))throw Error("请先刷新带做进度");
  if(b.op==="try"){
    const errors=grade(q,q.answers.with(i,b.value));
    if(errors.length){g.errors++;g.misses++;return;}
  }
  g.done.push({helped:b.op==="show",mistakes:g.misses});
  g.misses=0;
  if(b.op==="show" || g.done.length===q.fields.length)c.exposures[questionKey(q)]=2;
}
