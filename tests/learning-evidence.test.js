import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { learningOutcomes } from '../src/outcomes.js';
import { sprint } from '../src/sprint.js';
import { analyze, questionKey } from '../src/topics.js';
import { saveTeacher } from '../src/teacher.js';
import { current, materialFor, requestHelp, startQuestion, submit } from '../src/training.js';

const script = name => readFileSync(new URL(`../public/${name}.js`, import.meta.url), 'utf8');
const guide = runInNewContext(script('outcomes') + '\nlearningEvidence', {
  document: { addEventListener() {} }, h: s => String(s).replaceAll('<', '&lt;'),
});
const ui = runInNewContext(script('sprint') + '\nSprint');
const recall = '甲术语是甲类事物的统称。乙术语是乙类事物的统称。丙术语是丙类事物的统称。';
function course(...texts) {
  const pages = texts.map((text, id) => ({ id, file: 'f', on: true, loc: id, partIndex: id, text }));
  return { files: [{ id: 'f', role: '课件', results: texts.map(text => ({ text })) }],
    pages, groups: [{ ids: pages.map(p => p.id) }], history: [], lessons: {} };
}
function answer(c, id, { confidence = 4, help = false, wrong } = {}) {
  c.active = id;
  const l = c.lessons[id] ??= { ...materialFor(c.pages[id], c), index: 0, stage: 'lesson' };
  startQuestion(c, l, !!l.result);
  if (help) requestHelp(l, { action: 'hint' });
  const answers = [...current(l).answers];
  if (wrong != null) answers[wrong] = '合成错误';
  submit(c, l, { answers, confidence });
  return c.history.at(-1);
}
const render = c => guide({ outcomes: learningOutcomes(c) });

test('同一考点多次练习仍分别说明受助、猜对、低把握；原文回忆不算独立做题', () => {
  const c = course('欧姆定律', recall);
  answer(c, 1);
  answer(c, 0, { confidence: 1 });
  answer(c, 0, { confidence: 2 });
  answer(c, 0, { help: true });
  const html = render(c);
  for (const label of ['原文回忆', '受助答对', '猜对', '低把握答对']) assert.ok(html.includes(label + ' 1'));
  assert.match(html, /欧姆定律.*收起提示/);
  assert.match(html, /独立通过 0 \/ 3/);
  c.history[0].questionVersion = '旧版';
  assert.doesNotMatch(render(c), /原文回忆 1/);
});

test('复测时钟按开题计；一次新题可以兼有迁移与复测，两者都不重复累计', t => {
  t.mock.timers.enable({ apis: ['Date'], now: 123456789 });
  const c = course('求 FIRST 集和 FOLLOW 集');
  answer(c, 0);
  assert.match(render(c), /未满 24 小时/);
  t.mock.timers.tick(86400000);
  assert.match(render(c), /已到期.*换.*新题/);
  answer(c, 0);
  const html = render(c);
  assert.match(html, /复测.*独立通过 1 \/ 1/);
  assert.match(html, /迁移.*独立通过 1 \/ 1/);
  assert.match(html, /独立通过 2 \/ 2/);
});

test('导读和冲刺共同过滤老师明确不考、待核验和过期资料，老师标注过期后不继续排除', () => {
  const c = course('欧姆定律', '求 FIRST 集和 FOLLOW 集', '串联电阻');
  for (const p of c.pages) answer(c, p.id);
  saveTeacher(c, analyze(c), [{ topic: c.history[0].topic, note: '不考', status: '明确不考' }]);
  c.files[0].results[1].ocr = true;
  c.pages[2].stale = true;
  assert.equal(learningOutcomes(c).first.total, 0);
  assert.equal(sprint(c).cards.length, 0);
  assert.doesNotMatch(render(c), /欧姆定律|FIRST|串联电阻/);
  c.pages[0].text += ' 修订';
  assert.equal(sprint(c).cards.length, 1);
  assert.equal(learningOutcomes(c).first.total, 0);
});

test('90 分钟集中处理实际错步，短档和导出都能看到可执行首步，不复制答案或长模板', () => {
  const c = course('欧姆定律', '求 FIRST 集和 FOLLOW 集', '串联电阻', '重点：栈操作', 'NFA 转 DFA');
  const a = answer(c, 1, { wrong: 2 });
  a.errors[0].help = '不能导出的旧解析';
  const data = sprint(c);
  assert.match(ui.home(data), /data-sprint-minutes="90"/);
  for (const p of [ui.plan(data, 90, 150), ui.plan(data, 4320, 110, 20)]) {
    assert.equal(p.minutes, 90);
    assert.ok(p.cards.length <= 3);
    assert.equal(p.tasks.reduce((n, t) => n + t.minutes, p.free), 90);
    assert.match(p.tasks[0].label, /FIRST.*第一步/);
    assert.match(p.tasks.map(t => t.label).join(''), /FOLLOW\(A\)/);
    for (const output of [ui.html, ui.phone, ui.markdown]) {
      const text = output(data, p);
      assert.match(text, /第一步.*标出能推出 ε 的符号/);
      assert.match(text, /FOLLOW.*不能有 ε/);
      assert.doesNotMatch(text, /合成错误|旧解析|解题模板|模考/);
    }
  }
});

test('短档只做可执行动作，回忆材料不安排解题，猜对后先说选法理由', () => {
  const c = course('欧姆定律', '重点：串联电阻');
  answer(c, 0, { confidence: 1 });
  const guess = ui.plan(sprint(c), 60, 60);
  assert.match(guess.tasks[0].label, /欧姆定律.*理由/);
  const data = sprint(course(recall));
  for (const n of [1, 5, 15, 30, 31, 45, 60, 75, 90]) {
    const p = ui.plan(data, n, n);
    assert.equal(p.tasks.reduce((sum, t) => sum + t.minutes, p.free), n);
    assert.ok(p.tasks.every(t => t.minutes >= 1));
    assert.doesNotMatch(JSON.stringify(p.tasks), /模考|换题|重算|解题/);
    assert.match(p.tasks[0].label, /复述|回忆/);
  }
});

test('题库已用尽时提示补题，不用重做原题冒充复测；过期错步与模拟时钟不进导读', () => {
  const c = course('欧姆定律');
  const a = answer(c, 0, { wrong: 0 });
  c.seen = c.lessons[0].questions.map(questionKey);
  const html = render(c);
  assert.match(html, /电流.*暂无未见题/);
  assert.doesNotMatch(html, /合成错误/);
  a.stale = true;
  assert.doesNotMatch(render(c), /电流|新题答错/);
  a.stale = false;
  a.simulated = true;
  assert.doesNotMatch(render(c), /电流|新题答错/);
});

test('不同目标用不同验算提示，重复流水不能充当下一次复测的基线', t => {
  t.mock.timers.enable({ apis: ['Date'], now: 123456789 });
  const c = course('欧姆定律');
  const a = answer(c, 0, { wrong: 0 });
  assert.match(sprint(c).cards[0].check, /电压除以电阻/);
  answer(c, 0).attemptId = a.attemptId;
  t.mock.timers.tick(86400000);
  answer(c, 0);
  assert.equal(learningOutcomes(c).delayed.total, 0);
  assert.notEqual(sprint(c).cards[0].state, '已复测');
});

test('导读不从原始历史或自报分数推断能力；无样本给出起步动作', () => {
  assert.equal(guide({ history: [{ independent: true }] }), '');
  const c = course('欧姆定律');
  c.examResults = [{ score: 99, total: 100 }];
  const html = render(c);
  assert.match(html, /第一步/);
  assert.match(html, /迁移.*暂无证据/);
  assert.doesNotMatch(html, /99|0%|模考|<form/);
});
