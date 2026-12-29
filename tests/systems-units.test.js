import test from 'node:test';
import assert from 'node:assert/strict';
import {detect} from '../src/methods.js';
import {local, grade} from '../src/learn.js';
import {availableLesson, questionKey, reservedKeys, teachingLesson} from '../src/questions.js';
import {isolation} from '../src/papers.js';
import {pathway} from '../src/pathway.js';
import {current, revisitError, startQuestion, submit, unseenKeys} from '../src/training.js';

const cues = {
  quadruples: '中间代码生成：将算术表达式翻译为四元式。',
  blockLeaders: '代码优化：根据跳转指令划分基本块。',
  pageAddress: '分页存储管理：查页表把逻辑地址转换为物理地址。',
};

test('操作与对象同时出现才开课，排除否定、混合任务及其他变体', () => {
  for (const [key, text] of Object.entries(cues)) {
    assert.equal(detect(text), key);
    assert.equal(detect('本次不考' + text), null);
    assert.equal(detect(text + '除外'), null);
  }
  assert.equal(detect('写出表达式 a+b*c 的四元式'), 'quadruples');
  assert.equal(detect('基本块的划分：识别各入口语句'), 'blockLeaders');
  assert.equal(detect('已知页表和页面大小，由虚拟地址求物理地址'), 'pageAddress');
  assert.notEqual(detect('表达式生成四元式，计算 FIRST 集'), 'quadruples');
  for (const text of [
    '给出四元式，要求还原表达式', '根据页表由物理地址求逻辑地址',
    '页表中逻辑地址与物理地址的映射关系定义', '不需要写出表达式的四元式',
    '根据跳转指令划分基本块并画出流图', '写出四元式的定义。表达式的类型检查。',
    '已知页表和虚拟地址，求物理地址和有效访问时间',
    '中间代码生成：四元式', '布尔表达式的四元式回填', '表达式的三元式与四元式比较',
    '表达式生成四元式，要求消除公共子表达式', '正则表达式转换成四元式',
    '划分基本块', '基本块内优化与跳转指令', '基本块划分后构造控制流图',
    '磁盘基本块的划分与文件入口', '分页存储管理', '页表与物理地址的定义',
    '段页式管理：查页表把逻辑地址转换为物理地址', '多级页表由虚拟地址求物理地址',
    cues.pageAddress + '要求处理缺页', cues.quadruples + cues.blockLeaders,
    cues.blockLeaders + cues.pageAddress, cues.quadruples + '词法分析识别单词。',
  ]) assert.equal(detect(text), null, text);
});

function verifyPool(key, solve) {
  const lesson = local({text: cues[key]});
  assert.equal(lesson.method, key);
  const all = [lesson.example, ...lesson.questions];
  assert.equal(new Set(all.map(questionKey)).size, 12);
  const answers = new Set();
  for (const q of all) {
    const values = solve(q.prompt).map(String);
    assert.deepEqual(q.answers, values, q.prompt);
    assert.deepEqual(grade(q, values), []);
    answers.add(values.join(';'));
    for (const [i, name] of q.fields.entries()) {
      const [error, ...other] = grade(q, values.with(i, '错'));
      assert.equal(other.length, 0);
      assert.equal(error.name, name);
      assert(error.help && error.help === q.steps[i]);
    }
  }
  assert(answers.size >= 8);
}

// Reduce operators from the printed infix expression, without reading an answer or tree.
function quadruples(text) {
  const input = text.split('表达式：')[1];
  const values = [], operators = [], code = [];
  const priority = {'+':1, '-':1, '*':2};
  function reduce() {
    const right = values.pop(), left = values.pop(), op = operators.pop();
    assert(left && right && priority[op]);
    const out = `t${code.length + 1}`;
    code.push(`(${op},${left},${right},${out})`);
    values.push(out);
  }
  for (const token of input) {
    if (/[a-z]/.test(token)) values.push(token);
    else if (token === '(') operators.push(token);
    else if (token === ')') {
      while (operators.at(-1) !== '(') reduce();
      operators.pop();
    } else {
      while (priority[operators.at(-1)] >= priority[token]) reduce();
      operators.push(token);
    }
  }
  while (operators.length) reduce();
  assert.deepEqual(values, ['t3']);
  return code;
}

test('独立按优先级和结合方向生成全部四元式，逐栏注错', () => verifyPool('quadruples', quadruples));

function blockLeaders(text) {
  const selected = Number(text.match(/第 (\d+) 条所在块/)[1]);
  const lines = text.split('指令：')[1].split('；');
  const targets = [], blocks = [];
  for (const [i, line] of lines.entries()) {
    assert(line.startsWith(`${i + 1}:`));
    if (line.includes('goto')) targets.push(Number(line.split('goto ')[1]));
  }
  assert(targets.every(n => n >= 1 && n <= lines.length));
  // Join neighboring instructions only when the seam has no exit or entry.
  for (const [i] of lines.entries()) {
    if (!i || lines[i - 1].includes('goto') || targets.includes(i + 1)) blocks.push([]);
    blocks.at(-1).push(i + 1);
  }
  const block = blocks.find(b => b.includes(selected));
  return [[...new Set(targets)].sort((a,b) => a-b).join(','), blocks.map(b => b[0]).join(','), `${block[0]}-${block.at(-1)}`];
}

test('根据相邻指令的边界重建基本块，核对跳转、入口和区间', () => verifyPool('blockLeaders', blockLeaders));

function pageAddress(text) {
  const [, size, address] = text.match(/每页 (\d+) B，逻辑地址 (\d+)/);
  const bits = Math.log2(Number(size));
  assert(Number.isInteger(bits));
  const page = address >> bits, offset = address & (size - 1);
  const table = new Map([...text.matchAll(/(\d+)→(\d+)/g)].map(m => [+m[1], +m[2]]));
  assert(table.has(page));
  return [page, offset, (table.get(page) << bits) | offset];
}

test('独立按位拆分和拼接地址，覆盖页首、页尾及第零帧', () => {
  const edges = new Set();
  verifyPool('pageAddress', text => {
    const values = pageAddress(text);
    const size = Number(text.match(/每页 (\d+) B/)[1]);
    if (values[1] === 0) edges.add('start');
    if (values[1] === size - 1) edges.add('end');
    if (values[2] < size) edges.add('frame0');
    return values;
  });
  assert.equal(edges.size, 3);
});

for (const [key, solve] of Object.entries({quadruples, blockLeaders, pageAddress})) {
  const page = {id: 0, on: true, text: cues[key], file: 'demo', loc: '页1'};
  test(`${key}：三步诊断、定向补习、原题订正和独立换题`, () => {
    for (let i = 0; i < 3; i++) {
      const l = {...local(page), index: 0};
      const c = {pages: [page], lessons: {0: l}, active: 0, history: []};
      startQuestion(c, l);
      const first = current(l), answers = solve(first.prompt).map(String);
      submit(c, l, {answers: answers.with(i, '错'), confidence: 4});
      assert.equal(l.result.diagnosis.focus, i);
      assert(l.result.diagnosis.probe);
      revisitError(l);
      const path = pathway(l, page);
      assert(path.boundary && path.need && path.deep && path.contrast);
      assert.equal(path.checks[0].index, i);
      assert(l.remedy.rule && l.remedy.check.includes(first.steps[i]));
      startQuestion(c, l);
      submit(c, l, {answers, confidence: 4});
      assert.equal(c.history.at(-1).independent, false);
      startQuestion(c, l, true);
      assert.notEqual(questionKey(current(l)), questionKey(first));
      submit(c, l, {answers: solve(current(l).prompt).map(String), confidence: 4});
      assert.equal(c.history.at(-1).independent, true);
    }
  });

  test(`${key}：预留示范替换、整池拦截、补习自检隔离`, () => {
    const l = local(page), all = [l.example, ...l.questions];
    const hold = text => [{name: '合成试卷.txt', hold: true, results: [{text, loc: '页1'}]}];
    const partial = hold(l.example.prompt);
    const c = {reserved: reservedKeys(partial)};
    assert.deepEqual(c.reserved, [questionKey(l.example)]);
    assert.equal(availableLesson(c, page).example.prompt, l.questions[0].prompt);
    const safe = teachingLesson(c, page, isolation(partial));
    if (safe) assert(!JSON.stringify(safe).includes(l.example.prompt));
    const full = hold(all.map(q => q.prompt).join('\n'));
    c.reserved = reservedKeys(full);
    assert.equal(c.reserved.length, all.length);
    assert.equal(availableLesson(c, page), null);
    const fallback = teachingLesson(c, page, isolation(full));
    assert(!fallback || fallback.method === 'recall');
    const check = pathway(l, page).checks[0];
    const filtered = pathway(l, page, isolation(hold(`1. ${check.question}`)));
    assert(!filtered?.checks.some(item => item.question === check.question));
  });
}

test('同课跨节共用曝光记录，三种题池各消耗 11 题后不再出现未见题', () => {
  const c = {history: [], lessons: {}, pages: []};
  const seen = new Set();
  for (let round = 0; round < 12; round++) {
    for (const text of Object.values(cues)) {
      const id = c.pages.length, p = {id, on: true, file: 'demo', text, loc: `页${id+1}`};
      c.pages.push(p);
      c.active = id;
      const l = c.lessons[id] = {...local(p), index: 0};
      assert.equal(unseenKeys(c, l).size, 11-round);
      if (round === 11) continue;
      startQuestion(c, l);
      seen.add(questionKey(current(l)));
      submit(c, l, {answers: current(l).answers, confidence: 4});
    }
  }
  assert.equal(seen.size, 33);
});
