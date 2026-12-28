import { isolation } from './papers.js';
import { analyze, revision, hash } from './topics.js';

// Teacher decisions apply to this grouping and edition, not to an identically
// named topic that may replace it later. Page numbers can move during rebuilds.
function signature(c,t) {
  return hash(t.id,t.refs.map(r=>[revision(c.pages[r.id]),r.role]).sort());
}
const statuses = ['讲过','明确重点','明确不考'];
export function teacherState(c,topics) {
  const byId=new Map(topics.map(t=>[t.id,t]));
  const marks=new Map(), pending=[];
  const blocked=isolation(c.files||[]);
  for (const entry of c.teacherMarks || []) {
    if (blocked(entry.note)) continue;
    const t=byId.get(entry.topic);
    const source=entry.source && t?.refs.find(r=>revision(c.pages[r.id])===entry.source && r.role==='课件');
    if (!t || signature(c,t)!==entry.signature || (entry.source && !source)) {
      pending.push({note:entry.note,stale:!!entry.topic});
      continue;
    }
    marks.set(t.id,{status:entry.status,note:entry.note,source:source?.id});
  }
  return {marks,pending};
}

export function saveTeacher(c,topics,entries) {
  if (!Array.isArray(entries)||entries.length>500) throw Error('请提供最多 500 条教师说明');
  const byId=new Map(topics.map(t=>[t.id,t])), used=new Set();
  const blocked=isolation(c.files||[]);
  const result=entries.map(({topic,status,source,note})=>{
    if (typeof note!=='string' || note.length>200 || blocked(note)) throw Error('说明须在 200 字以内，不能使用隔离材料');
    note=note.trim();
    if (!topic && note && !status) return {note};
    const t=byId.get(topic);
    if (!t || !statuses.includes(status) || used.has(topic)) throw Error('每项需确认一个有效考点和老师要求，重复或冲突项请先合并');
    used.add(topic);
    const p=Number.isInteger(source) && c.pages[source];
    if (source!=null && (!p || !t.refs.some(r=>r.id===source && r.role==='课件') || blocked(p.text))) throw Error('请重新选择本考点的课件出处');
    return {topic,status,note:note||t.name,signature:signature(c,t),source:p?revision(p):null};
  });
  c.teacherPrevious=c.teacherMarks||[];
  c.teacherMarks=result;
}

export function exclusions(c) {
  const skills=new Set(), pages=new Set();
  if (c.teacherMarks?.some(m=>m.status==='明确不考')) {
    const topics=analyze(c),{marks}=teacherState(c,topics);
    for (const t of topics) if(marks.get(t.id)?.status==='明确不考') {
      if(t.method) skills.add(t.method);
      for (const r of t.refs) pages.add(r.id);
    }
  }
  return {skills,pages};
}

// Preserve manual overrides on the map. The exam subset is derived; no source
// page or learning history is deleted by a teacher exclusion.
export function examTopics(topics,marks) {
  const excluded=new Map();
  for (const t of topics) if(marks.get(t.id)?.status==='明确不考') excluded.set(t.id,t);
  return topics.filter(t=>!excluded.has(t.id)).map(t=>{
    const status=marks.get(t.id)?.status;
    const next={...t,teacher:status};
    if(status==='明确重点') next.rank='S';
    for (const id of t.needed||[]) {
      const pre=excluded.get(id);
      if(!pre) continue;
      // Retain the existing short FIRST bridge only with a teaching source.
      const ref=pre.refs.find(r=>['课件','教材'].includes(r.role));
      if(!t.manual && t.method==='ll' && pre.method==='first' && ref) {
        next.needed=t.needed.filter(k=>k!==id);
        next.bridge={page:ref.id,minutes:5,text:'仅为理解，不计考点：先取候选串可能的首终结符。若整串可空，再将左部 FOLLOW 中的符号用于填表。'};
      } else {
        next.missing=true;
        next.blockReason='必要前置已标为不考，请核对依赖或补充基础说明';
      }
    }
    return next;
  });
}
