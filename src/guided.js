import {grade} from "./learn.js";
import {questionKey} from "./questions.js";
import {revision} from "./topics.js";
import {questionVersion} from "./outcomes.js";
import {unseenKeys} from "./training.js";
import {coaching,foundation} from "./coaching.js";

function supported(q,blocked){
  return q && !q.unverified && q.fields.length > 1 && q.fields.length===q.answers.length &&
    q.fields.length===q.steps.length && !blocked(JSON.stringify(q));
}
function resolve(c,l,blocked){
  const p=c.pages[c.active];
  if (!p?.on || p.unverified || !c.groups.length || l?.stage!=="lesson" ||
      !coaching[l.method] || l.session || !supported(l.example,blocked)) return;
  const g=l.guided;
  if (!g || g.rev!==revision(p)) return;
  const q=[l.example,...l.questions].find(x=>questionVersion(x)===g.version);
  if(supported(q,blocked))return q;
}
export function guidedView(c,l,blocked){
  if (!l?.guided) return;
  const q=resolve(c,l,blocked);
  if(!q)return;
  const g=l.guided,i=g.done.length;
  const card=foundation(l.method,blocked);
  const feedback=g.misses===1 ? "这一步还不对。"+(card?.steps[i] || card?.check || "请检查这一步的条件。")
    : "先停一下，回到已知条件。"+(card?.check || "")+" 仍卡住可只看本步。";
  return {
    prompt:q.prompt,example:q===l.example,field:q.fields[i],total:q.fields.length,
    done:g.done.map((record,j)=>({...record,name:q.fields[j],why:q.steps[j],answer:q.answers[j]})),
    errors:g.errors,round:g.round,complete:i===q.fields.length,
    feedback:!g.misses ? "" : blocked(feedback) ? "请检查这一步的条件。" : feedback,
  };
}
export function guideStep(c,b,blocked){
  const l=c.lessons[c.active],p=c.pages[c.active];
  if (!p?.on || p.unverified || !c.groups.length || l?.stage!=="lesson" ||
      !coaching[l.method] || l.session || !supported(l.example,blocked)) throw Error("请从有分步示范的讲义开始");
  if(b.op==="start"){
    if(resolve(c,l,blocked))throw Error("请继续当前带做");
    // Keep the first independent item in reserve; never take the last one.
    const fresh=unseenKeys(c,l);
    const q=(fresh.size>1 && l.questions.findLast(x=>fresh.has(questionKey(x)) && supported(x,blocked))) || l.example;
    l.guided={rev:revision(p),version:questionVersion(q),done:[],errors:0,misses:0,round:1};
    const key=questionKey(q);
    c.seen=[...new Set([...(c.seen||[]),key])];
    c.exposures??={};
    c.exposures[key]=Math.max(1,c.exposures[key]||0);
    return;
  }
  const q=resolve(c,l,blocked);
  if(!q)throw Error("题目或资料已变化，请重新进入讲义");
  const g=l.guided,i=g.done.length;
  if(b.op==="retry"){
    g.done=[];g.misses=0;g.round++;return;
  }
  if(i>=q.fields.length||!["try","show"].includes(b.op))throw Error("请先刷新带做进度");
  if(b.op==="try"){
    const errors=grade(q,q.answers.with(i,b.value));
    if(errors.length){g.errors++;g.misses++;return;}
  }
  g.done.push({helped:b.op==="show",mistakes:g.misses});
  g.misses=0;
  if(b.op==="show" || g.done.length===q.fields.length)c.exposures[questionKey(q)]=2;
}
