import { exclusions } from './teacher.js';
import { paperStructure } from "./paper-structure.js";
import { hash, matches } from './questions.js';
import { roleOf, revision } from './topics.js';
import { detect } from './methods.js';
import { isolation } from './papers.js';
import { pendingReview } from './scope.js';
import { pool } from './lab-pool.js';

// A difficulty label on the source is necessary, not sufficient. Only map
// operations for which the local generator has a known task shape. The bands
// are structural estimates, not measured item difficulty or teacher approval.
const basic = '基础', medium = '中等';
// Bump on changes to the matching policy, templates or scoring rules.
export const simulationVersion = 3;
function shape(skill, stem) {
  // Match the entire request, not just a keyword within a multi-part task.
  const parts = stem.replace(/[,。]?只填数值[。.]?$/, '').replace(/[。.?]$/, '')
    .split(/(?:请)?(?:求出?|计算出?)/);
  if (parts.length !== 2) return;
  const [given, goal] = parts;
  if (/证明|画图|如图|推导|并联|交流|实验|选择|不计分|选做|选答|附加题|解释|说明|分析|[?]|\(\d+\)/.test(given)) return;
  switch (skill) {
    case 'ohm':
      if (/串联|功率/.test(given)) return;
      if (/^(?:通过(?:电阻)?的)?电流$/.test(goal)) return [basic, '电流 / A'];
      if (/^(?:端)?电压$/.test(goal)) return [basic, '电压 / V'];
      break;
    case 'series':
      if (/两只|两个|2只|2个|R1.*R2/i.test(given) && !/三只|三个|R3/i.test(given) &&
          /^总电阻[、,]总电流[、,和及](?:第二只电阻|第二个电阻|R2)的?分压$/i.test(goal))
        return [medium, '总电阻 / Ω', '总电流 / A', 'R₂ 分压 / V'];
      break;
    case 'cacheHit':
      if (goal==='命中率' && /未命中|缺失次数/.test(given)) return [basic, '命中率 / %'];
      break;
    case 'cacheTime':
      if (goal==='平均访问时间' && /单级/.test(given) && /未命中.*(?:额外|另需)/.test(given)) return [medium, '平均访问时间 / ns'];
      break;
    case 'cache':
      if (/按字节/.test(given) && /^标记位[、,]行索引位[、,和及]块内偏移位$/.test(goal)) return [medium, '标记位','行索引位','块内偏移位'];
      break;
    case 'elasticity':
      if (/按原值/.test(given) && /^需求价格弹性(?:系数)?的?绝对值$/.test(goal) && !/弧弹性/.test(given)) return [basic, '弹性绝对值'];
      break;
    case 'first':
      if (/^FIRST\(A\)[、,]FIRST\(S\)[、,和及]FOLLOW\(A\)$/.test(goal) && /ε|空串/.test(given)) return [medium, 'FIRST(A)','FIRST(S)','FOLLOW(A)'];
  }
}
const excluded = f => f.failed || f.duplicate || f.hold || f.overlap || f.holdoutSource;
const compact = s => s.normalize('NFKC').replace(/\s/g, '');
const bands = { 简单:basic, 容易:basic, 基础:basic, 中等:medium, 中档:medium };
export function difficultyLabel(stem) {
  if (stem.split('难度').length !== 2) return;
  const label = stem.match(/难度[:为]?(简单|基础|容易|中等|中档|困难|较难|难)(?=[。,;:】)]|$)(?![,;](?:简单|基础|容易|中等|中档|困难|较难|难)(?:[。,;:】)]|$))/)?.[1];
  if (label) return bands[label] || '困难';
}
function parseStructure(rows, gaps) {
  const parsed = paperStructure(rows, gaps);
  for (const slot of parsed.slots) {
    const label = `${slot.section}、第${slot.number}题`;
    const {stem} = slot;
    const level = difficultyLabel(stem);
    if (/如图|下图|上图|图示|画出|作图|如表|下表|上表|见图|见表/.test(stem)) gaps.add('图表或作图要求需核对原件，不能仅按文本组卷');
    const skill = detect(stem), profile = shape(skill,stem);
    if (!profile || slot.type !== '计算题') gaps.add(`${slot.section}、${slot.type}：题型或解题步骤暂无匹配验证器`);
    if (!level || level === '困难' || (profile && profile[0] !== level)) gaps.add(`${label}：难度依据缺失、冲突或与新题步骤不符`);
    Object.assign(slot,{level,skill,fields:profile?.slice(1)});
  }
  return parsed;
}

export function historical(c, blocked) {
  const groups = new Map();
  for (const f of c.files) {
    if (roleOf(f) !== '试卷' || f.duplicate) continue;
    const id = f.paperId || f.bundle || f.id;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(f);
  }
  const out = [];
  for (const [id, files] of groups) {
    if (files.some(f => excluded(f) || blocked(f.name))) continue;
    const gaps = new Set(), rows = [];
    for (const f of files) {
      const pages = c.pages.filter(p => p.file === f.id);
      if (!c.groups?.length || !pages.length || pages.some(p=>!p.on)) gaps.add('历史卷未全部纳入确认范围');
      if (pages.some(p=>p.unverified) || !f.results?.length || f.results.some(r=>!r.text?.trim() || pendingReview(r))) gaps.add('原卷有空白或待校对页');
      if (compact(pages.map(p=>p.text).join('')) !== compact((f.results||[]).map(r=>r.text||'').join(''))) gaps.add('卷面与原文不完整对应，请核对分段与答案分离');
      rows.push(...pages);
    }
    if (rows.some(p=>blocked(p.text))) continue;
    const stamp = hash(files.map(f=>[f.id,f.bundle,f.results]), rows.map(revision));
    out.push({id,name:files[0].name,stamp,rows,gaps,files});
  }
  return out;
}

// Stamp validation does not depend on how many fresh tasks are left after submission.
export function simulationStamp(c,id) {
  const source = historical(c,isolation(c.files)).find(x=>x.id===id);
  if (source && !source.gaps.size) return source.stamp;
}

function bank(c, blocked) {
  const files = new Map(c.files.filter(f=>!excluded(f)).map(f=>[f.id,f]));
  const existing = new Set(c.reserved || []), items = new Map();
  for (const f of files.values()) {
    for (const {key} of matches((f.results||[]).map(r=>r.text||'').join('\n'))) existing.add(key);
  }
  for (const p of c.pages) {
    const f = files.get(p.file);
    if (!f || ['试卷','答案'].includes(roleOf(f)) || !p.on || p.unverified || !detect(p.text)) continue;
    for (const item of pool(c,p,blocked)) {
      if (!item.rule && !existing.has(item.key) && !items.has(item.key)) items.set(item.key,item);
    }
  }
  return [...items.values()];
}
function build(c, only) {
  const blocked = isolation(c.files), drafts = [];
  const omitted = exclusions(c);
  let candidates;
  for (const src of historical(c,blocked)) {
    const {id,name,gaps,rows} = src;
    if (only !== undefined && only !== id) continue;
    const {slots,total,subtotal,sections} = gaps.size ? {slots:[]} : parseStructure(rows,gaps);
    if (slots.some(s=>omitted.skills.has(s.skill) || s.lines.some(l=>omitted.pages.has(l.row.id))))
      gaps.add('涉及老师明确不考的考点，不按此卷组卷');
    const items = [], used = new Set();
    if (!gaps.size) {
      candidates ??= bank(c,blocked);
      for (const slot of slots) {
        const {number,section,type,level,max,skill,fields} = slot;
        const item = candidates.find(q=>!used.has(q.key) && q.skill===skill && q.fields.length===fields.length && fields.every((f,i)=>q.fields[i]===f));
        if (!item) gaps.add(`${section}、第${number}题：范围内缺少同难度可验算的未见题，请补充相应讲义或题源`);
        else {
          used.add(item.key);
          items.push({...item,max,number,section,type,level});
        }
      }
    }
    const structure = slots.map(({number,section,type,level,max})=>({number,section,type,level,max}));
    drafts.push({option:{id,name,total,subtotal,sections,structure,gaps:[...gaps]},items});
  }
  return drafts;
}
export function simulationOptions(c) {
  return build(c).map(d=>d.option);
}
export function assembleSimulation(c,id) {
  const draft = typeof id === 'string' && id && build(c,id)[0];
  if (!draft || draft.option.gaps.length) throw Error(draft?.option?.gaps.join('；') || '仿真卷来源不可用，请检查历史卷及范围');
  return draft.items;
}
