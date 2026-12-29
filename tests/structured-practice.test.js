import test from 'node:test';
import assert from 'node:assert/strict';
import { structuredLesson, structuredMethod, structuredMethods, gradeStructured } from '../src/structured-practice.js';

const circuit = 'R1=6Ω，R2=3Ω，R3=4Ω，R1与R2并联后再与R3串联，电源电压为12V。';
const motion = '小车从静止开始，以2 m/s²的加速度匀加速运动4 s，随后匀速行驶6 s。';

const seriesFirst = '电源电压 U=12000 mV，R₁=4Ω，R₂=2Ω，R₃=0.006kΩ。R₂与R₁串联后，再与R₃并联。求总电流。';
const threeStages = '汽车初速度为36 km/h，先以加速度2 m/s^2匀加速直线运动5秒，然后匀速运动10秒，最后以4m/s²的加速度匀减速至停止。求总路程。';

test('按实际拓扑而非赋值次序推导；题面可有行内标值', () => {
  const q = structuredLesson(seriesFirst).example;
  assert.match(q.fields[0], /R2.*R1/);
  assert.deepEqual(q.answers, ['6', '3', '4', '2']);
  const inline = structuredLesson('已知R1(6Ω)和R2(3Ω)先并联，再与R3(4Ω)串联，电源电压12伏。求总电阻、总电流及通过R1的电流。');
  assert.deepEqual(inline.example.answers, structuredLesson(circuit).example.answers);
  const revised = structuredLesson(circuit.replace('4Ω', '10Ω'));
  assert.deepEqual(revised.example.answers, ['2','12','1','0.3333333333']);
});

test('运动正文支持先描述阶段再给量值，不能把匀速段重置为静止', () => {
  const lesson = structuredLesson('小车从静止开始做匀加速直线运动，加速度为2m/s²，持续4s，然后匀速运动6s。');
  assert.deepEqual(lesson.example.answers, ['8','16','48','64']);
  const next = structuredLesson('物体从静止开始，以2 m/s²的加速度加速5 s，然后以该速度匀速运动10 s，求总位移。');
  assert.deepEqual(next.example.answers, ['10','25','100','125']);
});

test('两阶段衔接末速，第三阶段由减速度推回刹停时长和路程', () => {
  const lesson = structuredLesson(motion);
  assert.equal(lesson.method, 'stagedMotion');
  assert.deepEqual(lesson.example.answers, ['8', '16', '48', '64']);
  assert.deepEqual(gradeStructured(lesson.example, ['28.8 km/h', '1600 cm', '48米', '.064km']), []);
  const three = structuredLesson(threeStages);
  assert.deepEqual(three.example.answers, ['20', '75', '200', '5', '50', '325']);
  assert.deepEqual(gradeStructured(three.example, ['72千米/小时', '75', '200', '1/12 min', '50 m', '0.325 km']), []);
});

test('混联示范按正文绑定电阻和电源，按栏接受等值输入', () => {
  const lesson = structuredLesson(circuit);
  assert.equal(lesson.method, 'mixedCircuit');
  const q = lesson.example;
  assert.equal(q.structured, true);
  assert.deepEqual(q.answers, ['2', '6', '2', '0.6666666667']);
  assert.deepEqual(gradeStructured(q, ['0.002 kΩ', '６ 欧姆', '2000mA', '2/3 A']), []);
  assert.deepEqual(gradeStructured(q, ['2', '6', '2V', '2/3']), [
    { name: q.fields[2], answer: '2', given: '2V', help: q.steps[2] },
  ]);
});

// Reconstruct the givens from the rendered question, not the internal model.
function recompute(q) {
  if (q.prompt.includes('直流电路')) {
    const [[, x, a], [, y, b], [, z, c]] = [...q.prompt.matchAll(/(R\d)=([.\d]+) Ω/g)];
    const voltage = Number(q.prompt.match(/电源电压 ([.\d]+) V/)[1]);
    const par = q.prompt.includes(`${x} 与 ${y}并联后再与 ${z}串联`);
    if (!par) assert.ok(q.prompt.includes(`${x} 与 ${y}串联后再与 ${z}并联`));
    const group = par ? 1 / (1/a + 1/b) : Number(a) + Number(b);
    const v = par ? voltage / (1 + c/a + c/b) : voltage;
    const current = par ? v/a + v/b : v/group + v/c;
    const targetR = q.fields[3].includes(x) ? Number(a) : Number(b);
    const branch = par ? v/targetR : v/group;
    return [group, voltage/current, current, q.fields[3].includes('电压') ? branch * targetR : branch];
  }
  const [v0, a, t1, t2, b] = [...q.prompt.matchAll(/ ([.\d]+) (?:m|s)/g)].map(m => Number(m[1]));
  const speed = v0 + a*t1;
  const distances = [(speed + v0)*t1/2, speed*t2];
  const result = [speed, ...distances];
  if (b) {
    const stop = speed/b;
    result.push(stop, speed*stop/2);
    distances.push(speed*stop/2);
  }
  return [...result, distances.reduce((x, y) => x + y)];
}

test('两种拓扑与两种阶段数：独立读题复算全部 48 题，逐栏注错', () => {
  for (const source of [circuit, seriesFirst, motion, threeStages]) {
    const lesson = structuredLesson(source);
    assert.deepEqual(lesson, structuredLesson(source));
    assert.equal(structuredMethod(source), lesson.method);
    const [title, type, minutes, tip] = structuredMethods[lesson.method];
    assert.equal(title, lesson.concept);
    assert.ok(type && minutes > 0 && tip && lesson.intro && lesson.points.length >= 3);
    if (lesson.method === 'stagedMotion') assert.doesNotMatch(lesson.points.join(''), /电流|电阻|电压/);
    const all = [lesson.example, ...lesson.questions];
    assert.equal(new Set(all.map(q => q.prompt)).size, 12);
    for (const q of JSON.parse(JSON.stringify(all))) {
      assert.equal(q.structured, true);
      const expected = recompute(q);
      assert.equal(expected.length, q.fields.length);
      assert.deepEqual(gradeStructured(q, expected.map(String)), []);
      assert.deepEqual(gradeStructured(q, q.answers), []);
      for (const [i, value] of expected.entries()) {
        assert.ok(Math.abs(Number(q.answers[i]) / value - 1) < 1e-9);
        const given = String(value * 1.01);
        assert.deepEqual(gradeStructured(q, q.answers.with(i, given)), [
          { name: q.fields[i], answer: q.answers[i], given, help: q.steps[i] },
        ]);
      }
    }
  }
});

test('开头章节编号不改变题意，不跳过限制条件或拼接多题', () => {
  for (const source of [circuit, motion, threeStages, seriesFirst]) {
    for (const heading of ['第 1 章 ', '第二十节：', '第３章\n']) {
      assert.deepEqual(structuredLesson(heading + source), structuredLesson(source));
      assert.equal(structuredMethod(heading + '不考' + source), null);
      assert.equal(structuredMethod(heading + source + '第二节 ' + source), null);
    }
    for (const prefix of ['不考第1章 ', '第1 2章 ', '第3章 忽略电阻 ', '第1节除外'])
      assert.equal(structuredMethod(prefix + source), null);
  }
});

test('简单题、否定、混页、歧义、缺量、单位错误和非线性条件一律不接管', () => {
  for (const source of [null, '', 42, '已知电压12V，电阻2Ω，求电流。', '两电阻串联，R1=1Ω，R2=2Ω，电源电压为6V。',
    '匀加速运动的位移公式是什么？', '欧姆定律：U=IR。', '不考' + circuit, '不讨论' + motion,
    circuit + '本题除外', motion + '无需计算。', circuit + motion, circuit + circuit,
    circuit.replace('R3=4Ω，', ''), circuit.replace('R1与R2', 'R1与R1'), circuit.replace('R3串联', 'R4串联'),
    circuit.replace('R3串联', 'R3并联'), circuit.replace('电源电压', 'R1两端电压'), circuit.replace('6Ω', '0Ω'),
    circuit.replace('3Ω', '3A'), circuit.replace('6Ω', '2*3Ω'), circuit.replace('12V', '12'),
    circuit.replace('电源', '交流电源'), circuit + '另有内阻1Ω', 'R2=6Ω，' + circuit, 'U=24V，' + circuit,
    motion.replace('静止', '某速度'), motion.replace('匀速', '反向匀速'), motion.replace('4 s', '-4s'),
    motion.replace('2 m/s²', '2 m/s'), motion.replace('6 s', '6m'), motion.replace('6 s', '0 s'),
    motion.replace('随后匀速行驶6 s。', ''), threeStages.replace('至停止', '4秒'), motion + '之后再加速。',
    '从静止开始，以2m/s²的加速度匀加速4s。另一物体随后匀速运动6s。',
  ]) {
    assert.equal(structuredMethod(source), null, String(source));
    assert.equal(structuredLesson(source), null, String(source));
  }
});

test('不执行表达式，不接受拼接数字、错误量纲、无穷值或缺栏', () => {
  const q = structuredLesson(circuit).example;
  for (const wrong of ['1+1', '4/2/1', '2*1', '(2)', '0x2', '2;throw Error()', '2 A²', '2mA', '2V', '2e309', '1/0', 'NaN', 'Infinity', '0 2', '2或3', '2.0001']) {
    assert.equal(gradeStructured(q, q.answers.with(2, wrong)).length, 1, wrong);
  }
  assert.deepEqual(gradeStructured(q, ['2', '6', '2e3 mA', '0.6667 A']), []);
  assert.equal(gradeStructured(q, q.answers.with(3, '0.667')).length, 1);
  for (const answers of [null, [], Array(4), q.answers.with(1, '   '), q.answers.with(2, 2), q.answers.with(3, '2'.repeat(301))]) {
    assert.throws(() => gradeStructured(q, answers), /填写所有答案/);
  }
});

test('量纲边界：极小的支路电流和刹车路程仍与轻量检测一致', () => {
  for (const text of [
    'R1=1000000Ω，R2=0.001Ω，R3=1000000Ω，R1与R2并联后再与R3串联，电源电压为1mV。',
    '小车从静止开始，以0.001m/s²的加速度匀加速运动0.001s，随后匀速行驶2s，最后以1000m/s²的减速度匀减速至停止。',
  ]) {
    const lesson = structuredLesson(text);
    assert.equal(lesson?.method, structuredMethod(text));
    assert.equal(lesson.questions.length, 11);
    assert.deepEqual(gradeStructured(lesson.example, lesson.example.answers), []);
  }
});

test('持久化后仍重算，题面、单位、答案或推导被改动时拒绝判分', () => {
  const q = structuredLesson(motion).example;
  for (const changed of [{ unverified: true }, { structured: false }, { model: null }, { prompt: '新题' },
    { model: { ...q.model, t2: 1 } }, { steps: [] }, { units: q.units.with(0, 'm') }, { answers: q.answers.with(1, '99') }]) {
    assert.throws(() => gradeStructured({ ...q, ...changed }, q.answers), /未经核验/);
  }
});
