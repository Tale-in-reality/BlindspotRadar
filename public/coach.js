// Dialogue belongs to this rendered classroom only; switching courses or
// questions discards it. Only the last visible exchange can be sent again.
const coachModes = {
  plain: '读不懂题意', terms: '解释符号', first: '从哪一步开始',
  why: '为什么这样做', simple: '再简单一点', diagram: '画出步骤',
  example: '看同类示范', basics: '补一下基础', quick: '时间不够', error: '先看首错',
};

function coachOffer() {
  const l = c.lesson, r = l.result;
  if (l.stage !== 'result' || !r?.verified || !r.attemptId) return '';
  const field = r.errors[0]?.name;
  if (!field && ![1,2].includes(r.confidence)) return '';
  const a = c.history.find(x => x.valid && x.attemptId === r.attemptId);
  if (!a) return '';
  const times = field && c.history.filter(x => x.valid && x.verified && x.method === a.method &&
    x.topic === a.topic && x.source?.revision === a.source.revision && x.simulated === a.simulated &&
    x.errors.some(e => e.name === field)).length;
  const cue = times > 1 ? `「${field}」已错 ${times} 次，换个反例看区别。`
    : field ? `${r.confidence >= 3 ? '有把握却出错' : '先看首错'}：只拆解「${field}」。`
    : '答对了但把握不高，换一个条件看看理由是否还成立。';
  const teacher = list.provider?.provider === 'deepseek' ? 'DeepSeek' : 'AI 老师';
  return `<aside class="tip" id="coachOffer"><strong>${h(cue)}</strong>
    <div class="row">${list.ai ? btn(`请 ${teacher} ${field ? '讲这一步' : '帮我验证思路'}`,'coach:teach') : btn('配置教学模型','settings','','ghost')}
    ${btn('本地讲解与自检','coach:offline','','ghost')}</div>
    <small>无需写问题。模型讲解先预览，确认后才发送。自检不计成绩。</small></aside>`;
}

function coachPanel() {
  const modes = Object.entries(coachModes).filter(([key]) => key !== 'error' || c.lesson.result?.errors.length || c.lesson.remedy);
  return `${coachOffer()}<details id="coach"><summary>课堂问答 · 卡住了？从这里求助</summary>
    <p id="coachStatus">${c.practicing ? c.lesson.coached ? '本题已记为受助，请独立换题验证。' : '收到讲解后，本题记为受助。仅展开或取消发送不会影响记录。' : '先看一个小步骤，再试着自己解释。'}</p>
    <div class="coach-modes">${modes.map(([key,label]) => btn(label,'coach:'+key,'','ghost')).join('')}</div>
    <small>以上为本地救援，不调用模型。</small>
    <div id="coachReplies" aria-live="polite"></div>
    <label>问老师<textarea rows="2" id="coachQuery" maxlength="500" placeholder="例如：为什么要先算这一栏？可以举个更简单的例子吗？"></textarea></label>
    <div class="row">${list.ai ? btn('预览并提问','coach:ask') : btn('配置 DeepSeek 或本机模型','settings','','ghost')}
    ${btn(c.practicing ? '返回原题' : '继续学习','coach:back','','link')}</div>
    <small>问答只保留在本页。追问可附上一轮，发送前可检查内容。AI 讲解不参与判分。</small>
    <p role="status" id="coachFeedback"></p>
  </details>`;
}

function coachConfirm(content) {
  const provider = list.provider;
  const service = provider.provider === 'deepseek' ? 'DeepSeek 云端（可能产生费用）'
    : provider.native ? '本机模型' : '已配置的模型服务（可能外发并产生费用）';
  const d = document.createElement('dialog');
  d.id = 'coachPreview';
  d.innerHTML = `<h3>确认发送至${service}？</h3><p>请检查下方内容，不要发送个人信息或无权分享的材料。不会自动附上答题草稿。</p>
    <pre>${h(JSON.stringify(JSON.parse(content),null,2))}</pre>
    <form method="dialog" class="row"><button value="cancel" class="ghost" autofocus>取消</button><button value="send">确认发送</button></form>`;
  document.body.append(d);
  return new Promise(resolve => {
    d.onclose = () => { d.remove(); resolve(d.returnValue === 'send'); };
    d.showModal();
  });
}

function coachFollowup(quiz) {
  const check = quiz ? `<div class="part" data-quiz="${h(quiz.id)}"><b>理解检查 · 本机核对，不计分</b>
    <p>${h(quiz.question)}</p><div class="row">${quiz.choices.map((v,i) => btn(v,'coach:check-'+i,'','ghost')).join('')}</div></div>` : '';
  return `${check}${list.ai ? `<div class="row">${btn('没听懂，换个讲法','coach:simpler','','ghost')}${btn('懂了，换条件考我','coach:transfer','','ghost')}</div>` : ''}`;
}

async function coachAction(mode) {
  const panel = $('#coach'), feedback = $('#coachFeedback');
  if (mode === 'back') {
    panel.open = false;
    const input = [...document.querySelectorAll('#answer input[name=answers]')];
    (input.find(x => !x.value.trim()) || input[0] || panel.querySelector('summary')).focus();
    return;
  }
  panel.open = true;
  const checking = mode.startsWith('check-');
  const teaching = ['teach','simpler','transfer','follow','offline'].includes(mode);
  const ai = mode === 'ask' || (teaching && mode !== 'offline');
  const input = $('#coachQuery'), replies = $('#coachReplies');
  const localMode = mode === 'offline' ? c.lesson.result.errors.length ? 'error' : 'why' : mode;
  let query = mode === 'ask' ? input.value.trim() : coachModes[localMode];
  const request = {course:c.id, version:c.version, action:'coach', ...(c.practicing ? draft() : {})};
  try {
    if (teaching || checking) request.attempt = c.lesson.result.attemptId;
    if (checking) {
      const quiz = replies.querySelector('[data-quiz]');
      const response = {id:quiz.dataset.quiz, choice:Number(mode.slice(6))};
      const {assessment} = await api('action',{...request,op:'check',response});
      replies.dataset.response = JSON.stringify(response);
      quiz.innerHTML = `<strong>${assessment.pass ? '规则选对了' : '再看一下这条规则'}</strong><p>${h(assessment.why)}</p>
        ${list.ai ? btn(assessment.pass ? '换条件追问' : '请老师补这个概念','coach:follow') : ''}`;
      feedback.textContent = '仅在本机核对，未发送给模型。';
      quiz.scrollIntoView({block:'nearest'});
      return;
    }
    if (teaching) {
      request.intent = mode === 'offline' ? 'teach' : mode;
      if (request.intent !== 'teach' && replies.dataset.response) request.response = JSON.parse(replies.dataset.response);
    }
    if (ai) {
      if (!teaching && query.length < 2) throw Error('请先写下你的问题（至少两个字）。');
      Object.assign(request, {query, previous:mode === 'teach' ? undefined : replies.dataset.previous, epoch:list.provider.epoch});
      feedback.textContent = '正在本机准备预览…';
      const {preview} = await api('action',{...request,op:'preview'});
      if (teaching) query = JSON.parse(preview).问题;
      if (!await coachConfirm(preview)) {
        feedback.textContent = '已取消，未发送给模型。';
        return;
      }
      Object.assign(request,{op:'send',confirmed:preview});
      feedback.textContent = '正在等待模型答复…';
    } else Object.assign(request,{op:'local',mode:localMode});
    const {version,result} = await api('action',request);
    c.version = version;
    if (c.practicing) {
      c.lesson.coached = true;
      $('#coachStatus').textContent = '已保留草稿。本题记为受助，请独立换题验证。';
      $('#main article small').textContent = '已使用课堂求助 · 不计独立通过';
    }
    const page = c.pages?.[result.id];
    const quote = result.quote && page ? `<blockquote>${h(result.quote)}<br><small>摘录自 ${src(page)} · 请核对是否支持讲解</small></blockquote>` : '';
    replies.querySelector('.coach-followup')?.remove();
    delete replies.dataset.response;
    replies.insertAdjacentHTML('beforeend',`<section class="tip"><b>${h(query)}</b>
      <small>${ai ? quote ? 'AI 讲解' : 'AI 补充 · 无课内引文，请核对' : '本地救援'}</small>
      <p>${h(result.answer)}</p>${quote}<strong>试着回答：${h(result.check)}</strong>
      ${teaching ? `<div class="coach-followup">${coachFollowup(result.quiz)}</div>` : ''}</section>`);
    replies.dataset.previous = `${query}\n${result.answer}\n${result.check}`.slice(0,1400);
    if (mode === 'ask' && input.value.trim() === query) input.value = '';
    feedback.textContent = '';
    replies.lastElementChild.scrollIntoView({block:'nearest'});
  } catch (e) {
    feedback.textContent = `${e.message} 可保留问题重试，或改用本地救援。`;
  }
}
