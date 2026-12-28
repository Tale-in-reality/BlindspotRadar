// Shared accounting only. Raw lines and page references never enter the simulation preview.
const compact = s => s.replace(/\s/g, '');
const amount = '(\\d+(?:\\.\\d{1,2})?)';
const totalLine = new RegExp(`^(?:满分|总分):?${amount}分$`);
const sectionLine = new RegExp(String.raw`^([一二三四五六七八九十]+)[、.]([\u4e00-\u9fff]+)(?:\((?:每(?:小题|题|条)${amount}分,共${amount}分|(?:共)?${amount}分)\))?$`);
const questionLine = /^(?:第(\d{1,3})题[、.:]?|(\d{1,3})(?:[、:]|\.(?!\d)))(.*)$/;
const itemMark = new RegExp(String.raw`(?:\(${amount}分\)|【${amount}分】)`, 'g');
const cents = n => Math.round(n * 100);
const sum = list => list.reduce((n,s)=>n+cents(s.max),0);

// Only return canonical labels. A free-form heading may contain part of a prompt.
function sectionType(title) {
  if (/^(?:名词解释题?|(?:翻译并)?解释[\u4e00-\u9fff]*(?:名词|术语))$/.test(title)) return '名词解释';
  return /^(?:单项选择|多项选择|选择|填空|判断|计算|证明|解答|简答|分析|综合|论述|设计|应用)题$/.test(title) ? title : '其他题型';
}

export function paperStructure(rows, gaps = new Set()) {
  const lines = rows.flatMap(row => row.text.normalize('NFKC').split(/\r?\n/).map(raw => ({row,raw})));
  if (lines.some(({raw:l})=>/https?:\/\//i.test(l))) {
    gaps.add('包含外部链接，请直接导入无链接的原卷正文');
    return {slots:[]};
  }
  const sections = [], slots = [], accounting = new Set();
  let expected, group, item;
  for (const {row,raw} of lines) {
    const line = compact(raw);
    if (!line) continue;
    const total = line.match(totalLine), section = line.match(sectionLine);
    if (total) {
      if (expected !== undefined) accounting.add('总分标注重复');
      expected = Number(total[1]);
      continue;
    }
    if (section) {
      const [,no,title,each,combined,mark] = section;
      if (no !== '一二三四五六七八九十'[sections.length]) accounting.add('大题号不连续或重复');
      group = {no,type:sectionType(title),each:each && Number(each),
        mark:combined || mark ? Number(combined ?? mark) : undefined,items:[]};
      sections.push(group);
      item = null;
      continue;
    }
    // Only split dense numbered lists in glossary sections, never decimals or
    // enumerations embedded in a calculation. Keep whitespace until this split.
    const parts = group?.type === '名词解释' && questionLine.test(line)
      ? raw.trim().split(/\s+(?=\d{1,3}\s*、)/) : [raw.trim()];
    for (const text of parts) {
      const part = compact(text);
      const q = part.match(questionLine);
      if (q && group) {
        const number = Number(q[1] || q[2]);
        const last = group.items.at(-1);
        if (last ? number !== last.number+1 : number !== 1 && number !== slots.length+1) accounting.add('题号不连续或重复');
        item = {section:group.no,type:group.type,number,body:q[3],lines:[{row,text}]};
        group.items.push(item);
        slots.push(item);
      } else if (item && !/^[一二三四五六七八九十]+[、.]/.test(part)) {
        if (/^\(\d+\)/.test(part)) gaps.add('含分问，需核对完整解题步骤与分问计分');
        item.body += part;
        item.lines.push({row,text});
      } else if (sections.length || /^[一二三四五六七八九十]+[、.]|\d分/.test(part)) {
        accounting.add('卷面结构或分值无法完整核对，请提供分行的大题与题号');
      } else if (!/^(?:19|20)\d{2}[^分]*卷$/.test(part)) gaps.add('卷首有未识别内容，请核对原卷说明与范围');
    }
  }
  if (!slots.length || slots.length > 100) {
    gaps.add('需提供 1–100 道有明确题号的题目');
    return {slots:[]};
  }
  for (const s of sections) {
    for (const slot of s.items) {
      const label = `${slot.section}、第${slot.number}题`;
      const marks = [...slot.body.matchAll(itemMark)];
      const max = marks.length ? Number(marks[0][1] ?? marks[0][2]) : s.each;
      const stem = slot.body.replace(itemMark,'');
      if (marks.length > 1 || !(max > 0 && max <= 1000) || /\d分/.test(stem) ||
          (s.each !== undefined && max !== s.each)) accounting.add(`${label}：分值缺失或冲突`);
      const content = stem.replace(/难度[:为]?(简单|基础|容易|中等|中档|困难|较难|难)/g,'');
      if (!/[\p{L}\p{N}]/u.test(content)) accounting.add(`${label}：空题`);
      Object.assign(slot,{max,stem});
    }
    if (!s.items.length || (s.mark !== undefined && cents(s.mark) !== sum(s.items))) accounting.add(`${s.no}、大题分值与题目不符`);
  }
  const subtotal = sum(slots)/100;
  if (expected === undefined) gaps.add('缺少明确总分，请核对原卷满分');
  else if (!(expected > 0) || expected !== subtotal) accounting.add('总分与逐题分值之和不符');
  for (const issue of accounting) gaps.add(issue);
  if (accounting.size) return {slots:[],total:expected,unreconciled:slots,uniform:sections.some(s=>s.each!==undefined)};
  return {slots,total:expected,subtotal,sections:sections.map(({no,type,each,items})=>
    ({no,type,each,count:items.length,mark:sum(items)/100}))};
}
