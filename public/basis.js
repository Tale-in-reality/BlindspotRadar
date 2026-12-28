// The server owns all score calculations. This form only proposes matches;
// nothing changes the route until the student explicitly confirms a status.
function basisSummary(plan = false) {
  const b = c.basis;
  if (!b) return '';
  const d = b.difficulty;
  const mixed = new Set(b.papers.filter(p=>p.eligible).map(p=>p.total)).size > 1;
  const alerts = plan ? c.topics.filter(t=>{
    const r=b.rows[t.id];
    return r.teacher?.status==='明确重点' && r.status.startsWith('未排入');
  }).map(t=>`<p class="warn">老师重点 · ${h(t.name)} · ${h(b.rows[t.id].status)}</p>`).join('') : '';
  return `<div class="part exam-basis"><h3>考试参考 · ${b.count ? `${b.count} 套往年整卷` : '暂无可核对的往年整卷'}</h3>
    <p>${c.exam?.paperMax ? '今年指定满分' : mixed ? '不同分制，统一折合' : b.scale ? '往年卷面满分' : '满分待确认'}${b.scale ? ` ${b.scale} 分` : ''}${b.target!=null ? ` · 目标折合 ${b.target} / ${b.scale} 分（向上取整）` : ''}</p>
    ${d.count ? `<p>平均难度 ${d.index} / 3 · ${d.count} 套有标注 · 已标注分值占 ${d.knownPercent}%</p>
      <details><summary>核对难度分布</summary><p>${Object.entries(d.distribution).map(([k,v])=>`${h(k)} ${v}%`).join(' · ')} · 未知 ${Number((100-d.knownPercent).toFixed(2))}%</p>
      <p>基础 1、中等 2、困难 3。每套只用标注清楚的分值加权，再按套平均。分布按整卷分值计算，不代表实际答对率。</p></details>` : '<p>往年难度依据不足，练习建议从中等开始，不补填原卷难度。</p>'}
    ${b.unresolved ? `<p class="warn">${b.unresolved} 套整卷有题目未能完全关联考点，分值仅含已匹配部分。</p>` : ''}
    ${alerts}${plan && b.pending.length ? `<p class="warn">老师清单仍有 ${b.pending.length} 条待核对，尚未影响计划。</p>` : ''}
    ${plan ? btn('对照老师考点与往年卷','map','','ghost') : ''}</div>`;
}
function topicComparison(t) {
  const b=c.basis, r=b?.rows[t.id];
  if(!r) return '';
  const m=r.teacher, excluded=m?.status==='明确不考';
  const label=m?.status || (t.roles.includes('课件') ? '课件提及，老师要求未确认' : '老师要求未确认');
  const comparison = !b.count ? '暂无往年整卷依据' : r.hits ? `往年 ${r.hits} 套 / 共 ${b.count} 套 · 折合平均 ${r.points} / ${b.scale} 分${r.uncertain?'（仅已匹配）':''}` : r.uncertain ? '往年关联待核对' : '往年整卷未见';
  return `<div class="topic-comparison"><p><b>${h(label)}</b> · ${h(comparison)} · ${h(r.status)} · ${h(t.state)}</p>
    ${m ? `<p>老师说明：${h(m.note)}${excluded && r.hits?' · 往年考过，今年不计遗漏':''}</p>${m.source!=null?ref(c.pages[m.source]):''}` : ''}
    ${r.refs.length ? `<details><summary>查看往年题号与原分值</summary>${r.refs.map(x=>{
      const p=b.papers.find(p=>p.id===x.id);
      return `<p>${h(p.name)} · ${h(x.section)}、第 ${h(x.number)} 题 · ${x.points} 分${x.shared?'（共享题，按考点均摊作排序参考）':''}</p>${x.page!=null?ref(c.pages[x.page]):''}`;
    }).join('')}</details>`:''}
    ${btn(m?'修改老师说明':'标记老师要求','basis:edit',c.topics.indexOf(t),'link')}</div>`;
}
function basisPanel() {
  const b=c.basis;
  if(!b) return '';
  const marked=c.topics.filter(t=>b.rows[t.id].teacher);
  return `${basisSummary()}
    ${b.papers.length ? `<details id="pastSources"><summary>核对整卷来源与未纳入原因</summary><p>仅用往年整卷计算均值，同卷只算一次。样卷、残卷等可在试卷分析查阅，不参与均值。</p>${b.papers.map((p,i)=>`<div class="part">${h(p.name)} · ${p.year||'年份未知'}${p.subtotal!=null?` · 小计 ${p.subtotal} 分`:''} · ${p.eligible ? '已纳入' : h(p.reason)}
      ${p.confirmed || p.canConfirm ? btn(p.confirmed?'撤销往年卷确认':'确认为往年卷','basis:past',i,'ghost') : ''}</div>`).join('')}</details>` : ''}
    <details id="teacherPanel"><summary>老师考点清单 · 已确认 ${marked.length} 项 · 待核对 ${b.pending.length} 项</summary>
    <form id="teacherList"><p>每行一条，可粘贴课堂记录，也可在下方考点中标记。只有选定考点和老师要求并保存后才生效。“不是重点”不等于“不考”。</p>
    <label>老师讲的考点<textarea id="teacherNotes" rows="3" placeholder="例：欧姆定律是重点"></textarea></label>
    ${btn('逐条对照','basis:split','','ghost')}
    <div id="teacherRows">${marked.map(t=>teacherRow(b.rows[t.id].teacher,t.id)).join('')}${b.pending.map(x=>teacherRow(x)).join('')}</div>
    <div class="row"><button>保存清单并更新计划</button>${b.canUndo?btn('撤销上次清单','basis:undo','','ghost'):''}</div></form></details>`;
}
function teacherOptions(t,source) {
  return `<option value="">课堂口述或个人记录</option>`+(t?.refs||[]).filter(r=>r.role==='课件').map(r=>`<option value="${r.id}" ${r.id===source?'selected':''}>${src(c.pages[r.id])} · #${r.id+1}</option>`).join('');
}
function teacherRow(entry,topic='') {
  const t=c.topics.find(x=>x.id===topic);
  return `<fieldset class="teacher-row"><legend>${entry.stale?'资料或归类已变，请重新确认':'老师说明'}</legend>
    <input aria-label="说明" maxlength="200" value="${h(entry.note)}">
    <label>对应考点<select class="teacher-topic"><option value="">暂不匹配</option>${c.topics.map((x,i)=>`<option value="${h(x.id)}" ${x===t?'selected':''}>#${i+1} ${h(x.name)}</option>`).join('')}</select></label>
    <label>老师要求<select class="teacher-status"><option value="">待确认</option>${['讲过','明确重点','明确不考'].map(s=>`<option ${s===entry.status?'selected':''}>${s}</option>`).join('')}</select></label>
    <label>出处<select class="teacher-source">${teacherOptions(t,entry.source)}</select></label>
    ${btn('移除本条','basis:remove','','link')}</fieldset>`;
}
function teacherSources(select) {
  select.closest('fieldset').querySelector('.teacher-source').innerHTML=teacherOptions(c.topics.find(t=>t.id===select.value));
}
function basisAction(op,id,button) {
  const panel=$('#teacherPanel'), rows=$('#teacherRows');
  if(op==='past') return action('confirmPast',{paper:c.basis.papers[id].id},'map');
  if(op==='undo') return action('undoTeacher',{},'map');
  if(op==='remove') return button.closest('fieldset').remove();
  if(op==='edit') {
    panel.open=true;
    const t=c.topics[id];
    let select=[...rows.querySelectorAll('.teacher-topic')].find(x=>x.value===t.id);
    if(!select) {
      rows.insertAdjacentHTML('beforeend',teacherRow({note:t.name},t.id));
      select=rows.lastElementChild.querySelector('.teacher-topic');
    }
    select.closest('fieldset').querySelector('.teacher-status').focus();
    return;
  }
  const notes=$('#teacherNotes').value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  if(notes.length+rows.children.length>500 || notes.some(x=>x.length>200)) throw Error('最多 500 条，每条不超过 200 字');
  const key=s=>s.normalize('NFKC').toUpperCase().replace(/\s/g,'');
  const entries=notes.map(note=>{
    const matches=c.topics.filter(t=>key(note).includes(key(t.name)));
    return teacherRow({note},matches.length===1?matches[0].id:'');
  });
  rows.insertAdjacentHTML('beforeend',entries.join(''));
  $('#teacherNotes').value='';
}
function submitTeacher() {
  if($('#teacherNotes').value.trim()) throw Error('请先点「逐条对照」，核对后保存');
  const entries=[...document.querySelectorAll('.teacher-row')].map(row=>{
    const status=row.querySelector('.teacher-status').value, source=row.querySelector('.teacher-source').value;
    return {note:row.querySelector('input').value,topic:status?row.querySelector('.teacher-topic').value:'',status,source:source===''?null:Number(source)};
  });
  return action('teacher',{entries},'map');
}
