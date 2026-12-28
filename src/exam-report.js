import { simulationStamp, simulationVersion } from "./simulation.js";
import { pool, repairTargets } from "./lab-pool.js";
import { randomUUID } from 'node:crypto';
import { hash } from './questions.js';
import { revision, roleOf } from './topics.js';
import { isolation } from './papers.js';
import { scoreTarget } from './strategy.js';

export const causes = ['条件遗漏','方法选择','概念混淆','计算失误','表达不完整','时间不足','其他','无失分'];
const round = n => Math.round(n*100)/100;
const validMark = n => Number.isFinite(n) && n >= 0 && n <= 1000 && round(n) === n;
const sum = values => round(values.reduce((n,x)=>n+x,0));

// Only read explicit section totals from the heading. Per-item and contradictory marks need review.
export function paperMarks(text, sections) {
  const totals = [...text.matchAll(/(?:满分|总分)\s*:?\s*(\d+(?:\.\d+)?)\s*分/g)].map(x=>Number(x[1]));
  const marks = sections.map(section=>{
    const heading=section.split('\n')[0];
    const found=[...heading.matchAll(/(?:\(|本题|本大题|共)\s*(?:共)?\s*(\d+(?:\.\d+)?)\s*分(?:\)|\s|$)/g)];
    if(found.length!==1)return null;
    const n=Number(found[0][1]);return validMark(n)&&n>0?n:null;
  });
  if(marks.every(Boolean)&&totals.some(t=>t!==sum(marks)))return marks.map(()=>null);
  return marks;
}

function stamp(c,l){
  if(l.mode==='paper'){
    const f=c.files.find(f=>!f.duplicate&&f.hold&&!f.failed&&f.id===l.paper&&roleOf(f)==='试卷');
    return f && hash(f.id,JSON.stringify(f.results),f.bundle,!!f.exposed,!!f.blindUnsafe);
  }
  const refs=[];
  if (l.mode === 'simulation') {
    if (l.simulationVersion !== simulationVersion) return;
    const source = simulationStamp(c, l.simulation);
    if (!source) return;
    refs.push(source, simulationVersion, l.items);
  }
  for(const q of l.items){
    const p=c.pages[q.page];
    const f=p&&c.files.find(f=>f.id===p.file&&!f.duplicate);
    if(!p?.on||p.unverified||!f||f.hold||f.overlap||f.failed)return;
    if (l.mode === 'simulation' && (f.holdoutSource || ['试卷','答案'].includes(roleOf(f)) || c.reserved?.includes(q.key))) return;
    refs.push(revision(p));
  }
  return hash(...refs);
}
function valid(c,entry,blocked){
  const l=entry?.report;
  return !!l?.stamp && l.stamp===stamp(c,l) && (l.mode==='paper'||!blocked(JSON.stringify(l.items)));
}
export function mockHistory(c){
  const blocked=isolation(c.files||[]);
  return (c.mockLog||[]).flatMap((entry,index)=>{
    if(!valid(c,entry,blocked))return [];
    const {at,mode,review,losses,points,blank,auto,total,passed,expired,notes}=entry;
    return [{at,mode,review,losses,points,blank,auto,total,passed,expired,notes,index}];
  });
}
export function reopen(c,index){
  const entry=Number.isInteger(index)&&c.mockLog?.[index];
  if(!entry||!valid(c,entry,isolation(c.files)))throw Error('试卷来源已变化或缺少版本依据，不能重新复核');
  c.lab=structuredClone(entry.report);
}
function reconcile(c){
  const l=c.lab;
  const entry=c.mockLog.find(x=>x.id===l.id);
  const rows=l.results.map((r,i)=>{
    const q=l.items[i];
    if(l.mode==='simulation') {
      // Wrong final answers in a multi-step task are not a teacher rubric.
      const earned = r.ok ? q.max : r.blank || q.fields.length === 1 ? 0 : null;
      return {max:q.max, earned:r.grade?.value ?? earned};
    }
    if(q.manual)return {max:q.max,earned:r.grade?.value??null};
    // Local checks award one mark per verified field, never per guessed teacher rubric.
    return {max:q.fields.length,earned:q.fields.length-r.errors.length};
  });
  const losses=new Set();
  for(const [i,r] of l.results.entries()){
    r.points=rows[i];
    if(rows[i].earned===null||rows[i].earned===rows[i].max)continue;
    losses.add(r.grade?.cause||(r.blank?'未作答':'步骤未通过'));
  }
  l.points=null;l.gap=null;
  if(rows.every(x=>validMark(x.max)&&x.max>0)){
    const max=sum(rows.map(x=>x.max)),earned=sum(rows.map(x=>x.earned??0)),pending=sum(rows.filter(x=>x.earned===null).map(x=>x.max));
    l.points={earned,max,lost:round(max-earned-pending),pending};
    if(l.required!=null){
      const target=Math.ceil(max*l.required/100);
      l.gap={target,low:round(Math.max(0,target-earned-pending)),high:round(Math.max(0,target-earned))};
    }
  }
  Object.assign(entry,{notes:l.results.filter(r=>r.note).length,losses:[...losses],points:l.points,report:structuredClone(l)});
}
export function archiveExam(c){
  const l=c.lab;
  l.id=randomUUID();l.stamp=stamp(c,l);
  l.required=c.exam && l.mode!=='weak'?scoreTarget(c.exam).required:null;
  const minutes=Math.max(1,Math.ceil((l.ended-l.started)/60000));
  const auto=l.results.filter(r=>r.ok!==null);
  const entry={id:l.id,at:l.ended,mode:l.mode,review:l.review,expired:l.expired,total:l.items.length,auto:auto.length,passed:auto.filter(r=>r.ok).length,blank:l.results.filter(r=>r.blank).length};
  (c.mockLog ??= []).unshift(entry);
  (c.completed??=[]).push({mock:true,weak:l.mode==='weak',mode:l.mode,title:l.mode==='weak'?'漏洞卷':l.mode==='simulation'?'仿真卷':'限时模考',topic:'mock',source:l.id,at:l.ended,minutes});
  if(c.exam)c.exam.budget=Math.max(0,c.exam.budget-minutes);
  reconcile(c);
}
export function reviewItem(c,b){
  const l=c.lab,r=Number.isInteger(b.index)&&l.results[b.index];
  if(!r||!l.id||!c.mockLog?.some(x=>x.id===l.id)||!l.stamp||l.stamp!==stamp(c,l))throw Error('报告来源变化或缺少可复核记录');
  const max=l.items[b.index].max;
  if(b.op==='mark'){
    if(typeof b.value!=='string'||!b.value.trim()||b.value.length>300)throw Error('请注明要复核的条件、步骤或遗漏，最多300字');
    r.note=b.value.trim();
  }else if(b.op==='undoGrade'){
    if(!r.revisions?.length)throw Error('没有可以撤销的改判');
    const previous = r.revisions.pop();
    // Earlier records stored the previous grade directly, with repair nested in it.
    r.grade = previous && Object.hasOwn(previous, 'grade') ? previous.grade : previous;
    r.repair = previous?.repair;
    if (r.grade) delete r.grade.repair;
  }else{
    if(!max||!validMark(b.value)||b.value>max||!causes.includes(b.cause)||(b.value<max&&b.cause==='无失分')||typeof b.basis!=='string'||b.basis.trim().length<4||b.basis.length>500)throw Error('请核对分值、失分原因及评分依据（4–500 字）');
    if (l.mode === 'simulation' && b.target) throw Error('仿真卷按原题步骤补习');
    const target = b.value < max && b.target ? repairTargets(c).find(x => x.id === b.target) : undefined;
    if (b.value < max && b.target && !target) throw Error('补习步骤不可用，请刷新后重新选择');
    const simulation = l.mode === 'simulation';
    if (b.field != null && b.field !== '' && (!simulation || !l.items[b.index].fields.includes(b.field)))
      throw Error('请从本题的作答步骤中选择');
    const field = simulation && b.value < max ? b.field || r.errors[0]?.name : undefined;
    (r.revisions ??= []).push({ grade: r.grade ?? null, repair: r.repair });
    const sameStep = simulation ? field === (r.grade?.field || r.errors[0]?.name)
      : target && target.id === r.grade?.target?.id;
    if (b.value === max || !sameStep) delete r.repair;
    r.grade={target,field,value:b.value,basis:b.basis.trim(),cause:b.value===max?'无失分':b.cause};
  }
  reconcile(c);
}

export function matchesRepair(item, target) {
  return item.skill === target.skill && (target.whole || item.fields.includes(target.field));
}

// Never put prompts, answers, or free-form grading notes into the plan.
export function pendingRepairs(c, blocked) {
  if (!c.mockLog?.length) return [];
  blocked ??= isolation(c.files || []);
  const rows = [], inventory = new Map();
  for (const entry of c.mockLog || []) {
    if (!valid(c, entry, blocked)) continue;
    const l = entry.report;
    for (const [index, r] of l.results.entries()) {
      const q = l.items[index];
      const link = q.manual ? r.grade?.target : q;
      if (!link || r.repair?.complete || r.points?.earned == null || !(r.points.earned < r.points.max)) continue;
      const { page, skill } = link, p = c.pages[page];
      if (q.manual && (!p?.on || p.unverified || revision(p) !== link.rev)) continue;
      const field = r.repair?.field || (q.manual ? link.field : r.grade?.field || r.errors?.[0]?.name);
      const whole = !field && l.mode === 'simulation';
      if (!field && !whole) continue;
      if (!inventory.has(page)) inventory.set(page, pool(c, p, blocked));
      const available = inventory.get(page).some(item => matchesRepair(item, {skill, field, whole}));
      rows.push({ id: entry.id, index, page, skill, field, whole, available,
        full: !!r.repair?.full, lost: round(r.points.max - r.points.earned) });
    }
  }
  return rows;
}

export function recordRepair(c) {
  const l = c.lab, q = l.items[0], result = l.results[0];
  const entry = c.mockLog.find(x => x.id === l.origin.id);
  if (!entry || !valid(c, entry, isolation(c.files))) throw Error('原报告已失效，请重新核对题源');
  const r = entry.report.results[l.origin.index];
  const minutes = Math.max(1, Math.ceil((l.ended - l.started) / 60000));
  const complete = result.ok && !q.partial;
  r.repair = { field: result.errors[0]?.name || l.origin.field, full: result.ok, complete,
    key: q.key, at: l.ended, attempts: (r.repair?.attempts || 0) + 1 };
  result.repair = r.repair;
  (c.completed ??= []).push({ topic: 'repair', source: entry.id, at: l.ended, minutes,
    title: q.partial ? '模考错步专项' : '模考完整新题', attemptOnly: !complete });
  if (c.exam) c.exam.budget = Math.max(0, c.exam.budget - minutes);
}
