// Classic deferred script, like lab.js. All selections live in this view only.
const Sprint = (() => {
  const presets = [[10080, '7 天'], [4320, '3 天'], [1440, '1 天'], [720, '12 小时'],
    [360, '6 小时'], [180, '3 小时'], [90, '90 分钟'], [60, '1 小时'], [30, '30 分钟']];
  const minute = 60000;
  const integer = n => Number.isSafeInteger(n) && n > 0 ? n : 0;

  function availability(limits, horizon, now) {
    if (!limits) return horizon;
    const { exam, budget, start = 0, end = 1440, daily = 1440, spent = [] } = limits;
    const stop = Math.min(now + horizon * minute, exam ?? Infinity);
    const day = new Date(now);
    day.setHours(0, 0, 0, 0);
    let possible = 0;
    while (day.getTime() < stop) {
      const at = m => new Date(day).setMinutes(m);
      const used = spent.reduce((n, x) => n + (x.at >= +day && x.at < at(1440) ? x.minutes : 0), 0);
      const window = Math.floor((Math.min(stop, at(end)) - Math.max(now, at(start))) / minute);
      possible += Math.max(0, Math.min(daily - used, window));
      day.setDate(day.getDate() + 1);
    }
    return Math.min(possible, budget ?? Infinity);
  }

  // Each band adds an action, not just a larger copy of the same reading list.
  // The first two columns are wall-clock and usable-minute thresholds respectively.
  const stages = [
    [10080, 960, '分章补基础，隔日换题复测', 180],
    [4320, 420, '梳理前置缺口，补基础再练变式', 90],
    [1440, 210, '计时练习并复盘失分；有合适试卷也可选模考', 90],
    [720, 150, '重点综合训练，回查基础缺口', 45],
    [360, 100, '按模板重算，比较易混条件', 35],
    [180, 75, '核对适用条件，换一道短题', 20],
    [60, 45, '默写定义、公式与题型第一步', 15],
  ];
  function plan(data, horizon, budget, busy = 0, now = Date.now()) {
    horizon = Math.min(integer(horizon), 366 * 1440);
    if (data.limits?.exam != null) horizon = Math.min(horizon,
      Math.max(0, Math.floor((data.limits.exam - now) / minute)));
    const minutes = Math.max(0, Math.min(integer(budget), availability(data.limits, horizon, now)) - integer(busy));
    const tasks = [], cards = [];
    const result = { minutes, horizon, cards, tasks, omitted: data.cards.length, compact: minutes <= 30 };
    if (!minutes || (!data.cards.length && !data.latest)) return result;
    let left = minutes;
    const add = (label, cost) => {
      if (cost > 0) tasks.push({ label, minutes: cost });
      left -= cost;
    };
    if (!data.cards.length) {
      add('回看模考报告，先核对评分依据和待复核项', Math.min(15, left));
      result.free = left;
      return result;
    }
    // A short session is one practice loop, even if the exam is days away.
    if (minutes <= 90) {
      cards.push(...data.cards.slice(0, Math.max(1, Math.floor(minutes / 30))));
      result.omitted -= cards.length;
      const main = cards[0];
      const start = !main.template ? '合上资料，用自己的话复述含义' :
        main.retry && !main.focus ? '说出选用方法的理由，再写第一步' : '圈出已知条件，闭卷写出第一步';
      const check = main.focus ? `回查上次错步「${main.focus}」，只重写这一步，再核对依据` :
        main.template ? '对照例题，核对适用条件和第一步' : '对照原文，补上漏掉的关键词';
      add(`${main.title}：${start}`, Math.min(10, Math.ceil(minutes / 3)));
      if (left >= 3) add(check, Math.min(20, Math.floor(left / 2)));
      if (minutes > 30) {
        const pause = minutes >= 60 ? 5 : 0;
        const reserve = pause + 10 * (cards.length - 1) + 5;
        add(main.template ? '遮住解析做一道同类短题；没有新题就重做例题，只作纠错' :
          '不看原文举一个例子，回看定义逐条核对', Math.min(25, left - reserve));
        if (pause) add('休息与机动', pause);
        for (const card of cards.slice(1)) {
          add(`${card.title}：${card.template ? '默写第一步并验算' : '复述后核对原文'}`, 10);
        }
      }
      if (left) add('闭卷自检，标出仍不确定的地方', Math.min(10, left));
      result.free = left;
      return result;
    }
    const focus = data.cards.some(c => c.wrong) ? '回查个人错步与易忘项' : '回忆课程重点';
    for (const [wall, min, label, cost] of stages) {
      if (horizon < wall || minutes < min || left < cost + 30) continue;
      add(label, cost);
      if (cost >= 35) add('休息与机动', 5);
    }
    if (left > 30) add(`${focus}，遮住解析重做`, Math.min(45, left - 30));
    if (left > 1) add(`${focus}，只看条件和第一步`, Math.min(20, Math.ceil(left * 0.65)));
    add('闭卷自检，标出仍不确定的地方', Math.min(10, left));
    const count = Math.max(1, Math.min(minutes <= 30 ? 3 : 40, Math.floor((minutes - left) / 6)));
    cards.push(...data.cards.slice(0, count));
    result.omitted -= cards.length;
    result.free = left;
    return result;
  }
  const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  const date = at => new Date(at).toLocaleString('zh-CN', { hour12: false });
  const title = p => p.compact ? '最后 30 分钟 · 冲刺卡' : '个人冲刺手册';
  const basis = data => data.personal ? '依据当前课程的有效记录。未复测不等于掌握。' :
    '暂无可核验的个人记录，按课程重点整理：原文强调优先，其次是可识别题型和资料顺序。';
  const warning = p => [p.omitted ? `本轮暂缓 ${p.omitted} 个考点，仍有遗漏风险。` : '',
    p.free ? `${p.free} 分钟留作休息或机动，不计为已学。` : '',
    p.compact ? '不学新章，只核对熟悉的内容。' : '安排是建议，不代表已经练习或通过。'].filter(Boolean).join(' ');
  function report(latest) {
    if (!latest) return '暂无当前版本可核验的模考记录。';
    const { at, mode, review, points, losses } = latest;
    const type = { mock: '规则卷', weak: '漏洞卷', paper: '预留卷', simulation: '仿真卷' }[mode];
    return `${date(at)} · ${type || '模考'}${review ? '（复习用）' : ''}。` +
      (points ? `确认得分 ${points.earned}/${points.max}，确认失分 ${points.lost}，待复核 ${points.pending} 分。` :
        '分值未核定，不按题数推算。') + (losses?.length ? `回查：${losses.join('、')}。` : '');
  }
  function notes(card, p) {
    const rows = [];
    const add = (key, value) => { if (value && !rows.some(r => r[1] === value)) rows.push([key, value]); };
    add('第一步', card.first);
    if (card.focus) add('上次先错在', `${card.focus}。${card.check}`);
    add('公式与条件', card.formula);
    if (card.wrong) add(card.wrong > 1 ? '反复答错' : '错步',
      `${card.wrong} 次答错，其中高自信 ${card.high} 次。${card.mistakes.join('、')}。最近一次：${date(card.lastError)}`);
    if (!p.compact || !card.first) add('必背定义与术语', card.definition);
    if (!p.compact && !card.focus) add('易混对比与验算', card.contrast);
    if (!p.compact || card.formula) add('识别与适用条件', card.use);
    if (p.minutes > 90) card.steps.filter(s => s !== card.first).forEach((s, i) => add('解题模板 ' + (i + 1), s));
    if (!rows.length) add('原文定位', '只确认到标题，请按来源回看原段；未提取可靠定义或解法。');
    return rows;
  }
  const cite = card => `${card.source}${card.template ? ' · 配本地方法模板' : ' · 课程原文'} · ${card.state}` +
    (card.attempts ? ` · ${card.attempts} 次有效记录` : '');
  const quiz = card => `${card.title}：` + (card.focus ? `上次错在「${card.focus}」，这次先写什么，怎样检查？` :
    card.formula ? '默写公式，说明适用条件或单位。' :
    card.first ? '看到什么条件才用这一方法？第一步写什么？' : '合上资料，用一句话复述核心含义。');
  const answer = card => card.focus ? `${card.first} ${card.check}` :
    card.formula || card.first || card.definition || cite(card);
  const tips = '先读总分和时限，建议预留约一成时间检查，其余按题目分值分配。卡住时先写依据、已知条件和中间式，再跳题。步骤分以正式评分标准为准。';
  const notice = '编号对应生成时的课程段落；调整范围或改判后请重新生成。自测不计作独立验证。';

  function html(data, p) {
    if (!p.minutes) return '<p>没有可用时间。请检查考试日期、剩余预算、每日时段和临时占用。</p>';
    if (!p.tasks.length) return '<p>暂无可安全整理的资料。请先在资料与范围确认课程段落、校对识别结果，再回来生成。</p>';
    return `<section class="sp-book"><h2>${title(p)}</h2><p>${basis(data)}</p>
      <h3>可用 ${p.minutes} 分钟</h3><table><thead><tr><th>复习顺序</th><th>分钟</th></tr></thead><tbody>${p.tasks.map(t =>
        `<tr><td>${escape(t.label)}</td><td>${t.minutes}</td></tr>`).join('')}</tbody></table>
      <p>${warning(p)}</p>
      ${p.cards.map(card => `<article><h3>${escape(card.title)}</h3><small>${escape(cite(card))}</small>
        ${notes(card, p).map(([k, v]) => `<p><strong>${k}</strong>　${escape(v)}</p>`).join('')}</article>`).join('')}
      ${data.latest ? `<h3>最近模考失分</h3><p>${escape(report(data.latest))}</p>` : ''}
      <h3>答题时间与步骤分</h3><p>${tips}</p>
      <h3>闭卷自测</h3>${p.cards.map(card => `<details><summary>${escape(quiz(card))}</summary><p>${escape(answer(card))}</p></details>`).join('')}
      <small>${notice}</small></section>`;
  }
  function markdown(data, p) {
    // Escape Markdown syntax as well as inline HTML and remote image syntax.
    const text = s => escape(s).replace(/([\\`*_{}\[\]~|!$()])/g, '\\$1').replace(/:\/\//g, ':&#47;&#47;');
    const lines = [`# ${title(p)}`, basis(data), `## 可用 ${p.minutes} 分钟`,
      ['| 复习顺序 | 分钟 |', '| --- | ---: |', ...p.tasks.map(t => `| ${text(t.label)} | ${t.minutes} |`)].join('\n'), warning(p)];
    for (const card of p.cards) {
      lines.push('## ' + text(card.title), text(cite(card)));
      for (const [k, v] of notes(card, p)) lines.push(`**${k}**　${text(v)}`);
    }
    if (data.latest) lines.push('## 最近模考失分', text(report(data.latest)));
    lines.push('## 答题时间与步骤分', tips,
      '## 闭卷自测', ...p.cards.map(card => '- ' + text(quiz(card))), notice);
    return lines.join('\n\n') + '\n';
  }
  function phone(data, p) {
    return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline'"><title>${title(p)}</title>
      <style>body{font:17px/1.7 system-ui;color:#193832;margin:auto;padding:16px;max-width:38em;overflow-wrap:anywhere}table{width:100%;border-collapse:collapse}td,th{text-align:left;padding:6px;border-bottom:1px solid #c2d6d1}article{border-top:2px solid #277b6b;break-inside:avoid}small{color:#516867}summary{padding:10px 0}h2,h3{line-height:1.4}</style>
      <body>${html(data, p)}</body></html>`;
  }
  function output(data, p) {
    return (p.tasks.length ? `<div class="sp-tools">
      <button type="button" data-sprint="markdown">下载 Markdown</button>
      <button type="button" data-sprint="print">打印 / 保存 PDF</button>
      <button type="button" data-sprint="phone">下载手机阅读版</button>
      </div>` : '') + html(data, p);
  }
  function home(data) {
    if (!data) return '<p>请先结束当前练习或模考，再打开考前冲刺。</p>';
    const budget = data.limits?.budget ?? 90;
    const horizon = data.limits?.exam == null ? 4320 :
      Math.max(1, Math.min(366 * 1440, Math.floor((data.limits.exam - Date.now()) / minute)));
    return `<div id="sprint"><section class="box sp-controls"><h2>考前冲刺</h2>
      <p>离考试还有多久？倒计时不是学习时长。按考试日期、每日时段和剩余预算取上限，不改动原计划。</p>
      <div class="sp-tools">${presets.map(([n, t]) => `<button type="button" data-sprint-minutes="${n}" aria-pressed="${n === horizon}">${t}</button>`).join('')}</div>
      <div class="sp-settings">
        <label>自定义倒计时（分钟）<input type="number" id="sprintCustom" required min="1" max="527040" value="${horizon}"></label>
        <label>可用分钟（占用前）<input type="number" id="sprintBudget" required min="0" max="527040" value="${integer(budget)}"></label>
        <label>再扣除占用（分钟）<input type="number" id="sprintBusy" required min="0" max="527040" value="0"></label>
        <button type="button" data-sprint="apply">按可用时间重排</button>
      </div><small>请扣除其他课程、通勤等占用。${data.limits ? '' : '尚未设置考试时间，可用时间暂按 90 分钟试排，请按实际修改。'}</small></section>
      <div id="sprintResult" aria-live="polite">${output(data, plan(data, horizon, budget))}</div></div>`;
  }
  function download(content, name, mime) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([content], { type: mime + ';charset=utf-8' }));
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('input', e => {
      if (e.target.matches('#sprint input')) document.querySelector('#sprintResult').textContent = '时间已修改，请重新排程。';
    });
    document.addEventListener('click', e => {
      const button = e.target.closest('#sprint [data-sprint], #sprint [data-sprint-minutes]');
      if (!button || !c?.sprint) return;
      const root = button.closest('#sprint');
      const [custom, budget, busy] = root.querySelectorAll('input');
      if (button.dataset.sprintMinutes) custom.value = button.dataset.sprintMinutes;
      if (![custom, budget, busy].every(x => x.reportValidity())) return;
      for (const b of root.querySelectorAll('[data-sprint-minutes]'))
        b.setAttribute('aria-pressed', String(b.dataset.sprintMinutes === custom.value));
      const p = plan(c.sprint, +custom.value, +budget.value, +busy.value);
      const action = button.dataset.sprint;
      const result = root.querySelector('#sprintResult');
      if (!p.tasks.length || !action || action === 'apply') result.innerHTML = output(c.sprint, p);
      else if (action === 'print') window.print();
      else if (action === 'phone') download(phone(c.sprint, p), '冲刺手册-手机.html', 'text/html');
      else if (action === 'markdown') download(markdown(c.sprint, p), '冲刺手册.md', 'text/markdown');
    });
  }
  return { plan, html, markdown, phone, home };
})();

function sprintHome() {
  return Sprint.home(c?.sprint);
}
