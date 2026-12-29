// Only a complete, unambiguous set of givens is eligible. No source text or
// learner expression is interpreted as code, or copied into the question.
export const structuredMethods = {
  mixedCircuit: ['三电阻混联电路', '综合', 25, '先认出最先组合的两个电阻，再把它们看成一个电阻，最后还原支路。'],
  stagedMotion: ['分段直线运动', '综合', 25, '先算加速段末速，它也是匀速段的速度。分段画速度与时间图，再把各段面积相加。'],
};

const units = {
  'm/s': { 'm/s': 1, '米/秒': 1, 'km/h': 1 / 3.6, '千米/小时': 1 / 3.6, '公里/小时': 1 / 3.6, 'cm/s': .01 },
  m: { m: 1, 米: 1, cm: 0.01, 厘米: 0.01, km: 1000, 千米: 1000, 公里: 1000, mm: 0.001 },
  s: { s: 1, 秒: 1, min: 60, 分钟: 60, ms: .001, 毫秒: .001, h: 3600, 小时: 3600 },
  'Ω': { 'Ω': 1, 欧姆: 1, 欧: 1, ohm: 1, 'kΩ': 1000, 千欧: 1000, 'MΩ': 1e6, 'mΩ': 0.001 },
  V: { V: 1, 伏: 1, 伏特: 1, mV: 0.001, 毫伏: 0.001, kV: 1000 },
  A: { A: 1, 安: 1, 安培: 1, mA: 0.001, 毫安: 0.001, μA: 1e-6 },
};
const fmt = n => String(Number(n.toPrecision(10)));
const close = (x, y) => Math.abs(x - y) <= 1e-9 * Math.max(Math.abs(x), Math.abs(y));
const positive = x => Number.isFinite(x) && x > 0;
const distinct = ids => new Set(ids).size === 3 && ids.every(id => /^R[1-9]$/.test(id));
const number = String.raw`(?:\d{1,7}(?:\.\d{1,5})?|\.\d{1,5})`;
const resistance = new RegExp(`(R[1-9])(?:=|为|:|的阻值为)(${number})(kΩ|Ω|欧姆|千欧|欧)`, 'g');
const voltage = new RegExp(`(?:电源电压|总电压|电源|电压U|U)(?:U)?(?:=|为|:)?(${number})(mV|kV|V|伏特|伏)`);
const topology = /(?:先将|将|先)?(R[1-9])[和与、跟](R[1-9])(?:先)?(串联|并联)(?:起来)?(?:后|之后)?[,]?(?:然后|再|并再|接着|随后)?[和与跟](R[1-9])(串联|并联)/;

function readCircuit(t) {
  const r = new Map();
  let repeated = false;
  t = t.replace(/电阻(?=R)/g, '').replace(/(R[1-9])\(([^()]+)\)/g, '$1=$2')
    .replace(resistance, (_, id, n, u) => {
      if (r.has(id)) repeated = true;
      r.set(id, Number(n) * units['Ω'][u]);
      return '@' + id;
    });
  if (repeated || r.size !== 3) return null;
  const supply = t.match(voltage);
  if (!supply) return null;
  // Keep inline definitions in the connection clause; remove standalone ones.
  t = t.replace(voltage, '#').replace(/@(?=R\d(?:[和与跟]|(?:先)?[并串]联))/g, '');
  const link = t.match(topology);
  if (!link || link[3] === link[5]) return null;
  const ids = [link[1], link[2], link[4]];
  if (!distinct(ids) || !ids.every(id => r.has(id))) return null;
  const rest = t.replace(topology, '#').replace(/@R[1-9]/g, '')
    .replace(/^(?:例题|已知|设|在|直流|理想|串并联|混联|电路中|电路|其中|三个电阻|[:;,。])*/, '')
    .replace(/(?:试求|求出|求|计算)(?:该电路的|电路的)?(?:等效电阻|总电阻|总电流|干路电流|电源电流|各支路电流|各电阻两端的电压|(?:通过|流过)?R[1-9](?:两端)?的?(?:电流|电压)|[和与及、,。?])+$/, s =>
      [...s.matchAll(/R[1-9]/g)].every(([id]) => r.has(id)) ? '' : s);
  if (!/^[#;,。:、]*$/.test(rest)) return null;
  return { method: 'mixedCircuit', ids, resistors: ids.map(id => r.get(id)),
    parallel: link[3] === '并联', volts: Number(supply[1]) * units.V[supply[2]], target: 0, drop: false };
}

function solveCircuit(m) {
  const { ids, resistors, volts, parallel, target, drop } = m;
  if (!Array.isArray(ids) || ids.length !== 3 || !distinct(ids) ||
      !Array.isArray(resistors) || resistors.length !== 3 || ![...resistors, volts].every(positive) ||
      typeof parallel !== 'boolean' || ![0, 1].includes(target) || typeof drop !== 'boolean') return null;
  const [a, b, c] = resistors, [x, y, z] = ids;
  const group = parallel ? a * b / (a + b) : a + b;
  const total = parallel ? group + c : group * c / (group + c);
  const current = volts / total;
  const branch = parallel ? current * group / resistors[target] : volts / group;
  const result = drop ? branch * resistors[target] : branch;

  // Independently solve the node currents by KCL/KVL, without reducing R.
  const node = parallel ? volts / (1 + c / a + c / b) : volts;
  const i1 = parallel ? node / a : volts / (a + b);
  const i2 = parallel ? node / b : i1;
  const source = parallel ? i1 + i2 : i1 + volts / c;
  if (!close(group * (parallel ? i1 + i2 : i1), node) || !close(total * source, volts) ||
      !close(current, source) || !close(result, [i1, i2][target] * (drop ? resistors[target] : 1))) return null;

  const pair = `${x} 与 ${y}`, obj = ids[target], unit = drop ? 'V' : 'A';
  const given = ids.map((id, i) => `${id}=${fmt(resistors[i])} Ω`).join('，');
  const goal = drop ? `${obj} 两端电压` : `通过 ${obj} 的电流`;
  return question(m, `理想直流电路，${given}。${pair}${parallel ? '并' : '串'}联后再与 ${z}${parallel ? '串' : '并'}联，电源电压 ${fmt(volts)} V。求组合电阻、总电阻、总电流和${goal}。`, [
    [`${pair}的等效电阻`, 'Ω', group, parallel ? `并联取积除以和：${fmt(a)} × ${fmt(b)} ÷ (${fmt(a)} + ${fmt(b)})` : `串联相加：${fmt(a)} + ${fmt(b)}`],
    ['总电阻', 'Ω', total, parallel ? `组合与 ${z} 串联，${fmt(group)} + ${fmt(c)}` : `组合与 ${z} 并联，1 ÷ (1/${fmt(group)} + 1/${fmt(c)})`],
    ['总电流', 'A', current, `用电源电压除以总电阻：${fmt(volts)} ÷ ${fmt(total)}`],
    [goal, unit, result, (parallel ? `并联部分电压为总电流乘组合电阻，再除以 ${obj}：${fmt(current)} × ${fmt(group)} ÷ ${fmt(resistors[target])}` : `串联支路两端就是电源电压，支路电流为 ${fmt(volts)} ÷ ${fmt(group)}`) + (drop ? `，再乘 ${obj} 的阻值 ${fmt(resistors[target])}` : '')],
  ]);
}

const initial = new RegExp(`^(?:从静止(?:状态)?(?:开始|出发|起步)|由静止(?:状态)?(?:开始|出发|起步)|初速(?:度)?(?:v0)?(?:为|=|:)?(${number})(m/s|km/h|米/秒|千米/小时))`);
const accel = `(${number})(?:m/s\\^?2|米/秒\\^?2|米每二次方秒)`;
const duration = `(${number})(s|秒|min|分钟)`;
const action = '(?:做|作)?匀加速(?:直线)?(?:运动|行驶|前进)?(?:了|持续)?';
const speeding = new RegExp(`^(?:先)?(?:以)?(?:加速度(?:为|a=|=)?)?${accel}(?:的加速度)?[,]?${action}${duration}`);
const timed = new RegExp(`^(?:先)?${action}${duration}[,;]?加速度(?:为|a=|=)?${accel}`);
const described = new RegExp(`^(?:先)?${action}[,;]?加速度(?:为|a=|=)?${accel}[,;]?(?:持续|时间为|历时)${duration}`);
const accelerating = new RegExp(`^(?:先)?以${accel}的加速度加速(?:运动|行驶)?${duration}`);
const cruising = new RegExp(`^(?:随后|然后|接着|再|后|之后|继而)(?:以此速度|以该速度|保持该速度|保持此速度)?(?:做|作)?匀速(?:直线)?(?:运动|行驶|前进)?(?:了|持续)?${duration}`);
const braking = new RegExp(`^(?:最后|再|然后|随后|接着)(?:以)?(?:减速度(?:大小)?(?:为|=)?)?${accel}(?:的(?:加速度|减速度))?匀减速(?:直线运动|运动|行驶)?(?:直至|直到|至|到)(?:停止|静止|停车|停下)$`);

function readMotion(t) {
  let rest = t.replace(/^(?:分段直线运动[:。]?)?(?:已知)?(?:一辆|一|某|一个)?(?:汽车|小车|列车|物体|质点|火车|滑块)?(?:沿直线运动[,。])?/, '')
    .replace(/[。?]$/, '').replace(/[,。;]?(?:试求|求|计算|求出)(?:全程的?|运动的?)?(?:总路程|总位移|总距离|位移|路程|末速度|各段路程|各段位移|[、和与及,])+$/, '');
  function take(pattern) {
    const match = rest.match(pattern);
    if (match) rest = rest.slice(match[0].length).replace(/^[,;。]/, '');
    return match;
  }
  const start = take(initial);
  if (!start) return null;
  const first = take(speeding) || take(described) || take(accelerating);
  const ordered = first || take(timed);
  if (!ordered) return null;
  const [a, t1, u1] = first ? first.slice(1) : [ordered[3], ordered[1], ordered[2]];
  const second = take(cruising);
  if (!second) return null;
  const stop = take(braking);
  if (rest) return null;
  return { method: 'stagedMotion', start: start[1] ? Number(start[1]) * units['m/s'][start[2]] : 0,
    accel: Number(a), t1: Number(t1) * units.s[u1], t2: Number(second[1]) * units.s[second[2]],
    brake: stop ? Number(stop[1]) : null };
}

function solveMotion(m) {
  const { start, accel, t1, t2, brake } = m;
  if (!(start === 0 || positive(start)) || ![accel, t1, t2].every(positive) ||
      !(brake === null || positive(brake))) return null;
  const v = start + accel * t1;
  const d1 = start * t1 + accel * t1 ** 2 / 2, d2 = v * t2;
  const t3 = brake ? v / brake : 0, d3 = brake ? v ** 2 / (2 * brake) : 0;
  const total = d1 + d2 + d3;
  // Cross-check with areas under the velocity graph and final velocity.
  const area = (start + v) * t1 / 2 + v * (t2 + t3 / 2);
  if (!close(total, area) || !close(2 * d1, (start + v) * t1) || !close(d2 / t2, v) ||
      (brake && (!close(brake * t3, v) || !close(2 * d3, v * t3)))) return null;
  const rows = [
    ['加速段末速度', 'm/s', v, `初速加上速度增量：${fmt(start)} + ${fmt(accel)} × ${fmt(t1)}`],
    ['加速段路程', 'm', d1, `用首末速度的平均值乘时间：(${fmt(start)} + ${fmt(v)}) ÷ 2 × ${fmt(t1)}`],
    ['匀速段路程', 'm', d2, `沿用上一段末速：${fmt(v)} × ${fmt(t2)}`],
  ];
  if (brake) rows.push(
    ['刹车时间', 's', t3, `速度减到零所需时间：${fmt(v)} ÷ ${fmt(brake)}`],
    ['刹车段路程', 'm', d3, `速度图末段为三角形：${fmt(v)} × ${fmt(t3)} ÷ 2`],
  );
  rows.push(['总路程', 'm', total, `各段同向，路程相加：${(brake ? [d1, d2, d3] : [d1, d2]).map(fmt).join(' + ')}`]);
  const stop = brake ? `，最后以 ${fmt(brake)} m/s² 的减速度匀减速至停止` : '';
  return question(m, `物体沿直线同向运动，初速度 ${fmt(start)} m/s，以 ${fmt(accel)} m/s² 的加速度匀加速 ${fmt(t1)} s，随后以阶段末速匀速运动 ${fmt(t2)} s${stop}。分段计算并求总路程。`, rows);
}

function question(model, prompt, rows) {
  if (!rows.every(([, , value]) => positive(value))) return null;
  return {
    structured: true, model,
    prompt: prompt + '按栏中单位填数，也可带等值单位或填分数；中间不舍入，非整除保留至少四位有效数字。',
    fields: rows.map(([name, unit]) => `${name}（${unit}）`),
    answers: rows.map(([, , value]) => fmt(value)),
    steps: rows.map(([, unit, value, why]) => `${why}，得 ${fmt(value)} ${unit}。`),
    units: rows.map(([, unit]) => unit),
  };
}

function variations(m) {
  if (m.method === 'stagedMotion') {
    const keys = m.brake ? ['t1', 'accel', 't2', 'brake'] : ['t1', 'accel', 't2'];
    return [2, 1.5, 3, 2.5].flatMap(factor => keys.map(key => ({ ...m, [key]: m[key] * factor })));
  }
  const items = [];
  for (const factor of [2, 1.5, 3]) {
    for (const key of [0, 1, 2, 3]) {
      const resistors = m.resistors.map((r, i) => i === key ? r * factor : r);
      items.push({ ...m, resistors, volts: key === 3 ? m.volts * factor : m.volts,
        target: key % 2, drop: key >= 2 });
    }
  }
  return items;
}

function solve(m) {
  if (m?.method === 'stagedMotion') return solveMotion(m);
  return m?.method === 'mixedCircuit' ? solveCircuit(m) : null;
}

// Bound givens before generating any variants. This also keeps the largest
// threefold change and the smallest voltage divider result representable.
function parseModel(text) {
  if (typeof text !== 'string' || text.length > 3000) return null;
  // Discard one leading chapter label only. Keep all prose and any later
  // labels so exclusions and pages containing multiple tasks still fail.
  const raw = text.normalize('NFKC').replace(
    /^\s*第[ \t]*(?:[0-9]{1,4}|[零〇一二三四五六七八九十百千两]{1,8})[ \t]*[章节]\s*:?/u, '');
  if (/\d\s+\d|[@#]/.test(raw)) return null;
  const t = raw.replace(/\s+/g, '');
  if (t.includes('匀速')) {
    const m = readMotion(t);
    if (!m || (m.start !== 0 && !positive(m.start)) || m.start > 1e4 ||
        !(m.accel >= .001 && m.accel <= 1000) || !(m.t1 >= .001 && m.t1 <= 1000) ||
        !(m.t2 >= .001 && m.t2 <= 1e5) || (m.brake !== null && !(m.brake >= .001 && m.brake <= 1000))) return null;
    return m;
  }
  if (!t.includes('串联') || !t.includes('并联')) return null;
  const m = readCircuit(t);
  return m && [...m.resistors, m.volts].every(value => value >= .001 && value <= 1e6) ? m : null;
}

export function structuredMethod(text) {
  return parseModel(text)?.method ?? null;
}

export function structuredLesson(text) {
  const model = parseModel(text);
  const example = solve(model);
  if (!example) return null;
  const questions = variations(model).map(solve).filter(Boolean).slice(0, 11);
  if (questions.length < 2) return null;
  const method = model.method;
  return { method, concept: structuredMethods[method][0], intro: structuredMethods[method][3],
    points: method === 'stagedMotion'
      ? ['先统一为米和秒，用初速加上加速度乘时间求末速。', '匀变速段用首末速度的平均值乘时间，匀速段沿用前一段末速。', '同向运动的各段路程相加，用速度图下的面积复核。']
      : ['串联电阻相加，电流相同。', '并联电阻的倒数相加，电压相同。', '算出总电流后回到原支路，用节点电流守恒复核。'],
    example, questions };
}

// Accept one literal or a single numeric fraction, then an optional unit of
// the specified dimension. Never strip unknown suffixes or evaluate arithmetic.
const part = String.raw`(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d{1,2})?`;
const answerLiteral = new RegExp(`^\\+?(${part})(?:\\s*/\\s*(${part}))?\\s*([^\\s]*)$`);
function equivalent(input, expected, unit) {
  if (/[⁰¹²³⁴⁵⁶⁷⁸⁹₀-₉]/.test(input)) return false;
  const match = input.normalize('NFKC').trim().match(answerLiteral);
  if (!match) return false;
  const [, numerator, denominator = '1', suffix] = match;
  if (suffix && !Object.hasOwn(units[unit], suffix)) return false;
  const scale = suffix ? units[unit][suffix] : 1;
  const value = Number(numerator) / Number(denominator);
  if (!Number.isFinite(value) || value <= 0) return false;
  // Accept a correctly rounded decimal in the submitted unit, not an entire
  // tolerance band around exact answers. Fractions must be equivalent.
  const wanted = expected / scale;
  if (close(value, wanted)) return true;
  if (match[2]) return false;
  for (let digits = 4; digits <= 9; digits++) {
    if (close(value, Number(wanted.toPrecision(digits)))) return true;
  }
  return false;
}

export function gradeStructured(q, answers) {
  const checked = q?.structured === true && !q.unverified && solve(q.model);
  if (!checked || ['prompt', 'fields', 'answers', 'steps', 'units'].some(k =>
    JSON.stringify(q[k]) !== JSON.stringify(checked[k]))) throw Error('这道题未经核验，请切换到本地练习');
  if (!Array.isArray(answers) || answers.length !== checked.answers.length ||
      [...answers].some(a => typeof a !== 'string' || !a.trim() || a.length > 300)) throw Error('请填写所有答案');
  return checked.answers.flatMap((answer, i) => equivalent(answers[i], Number(answer), checked.units[i]) ? [] :
    [{ name: checked.fields[i], answer, given: answers[i], help: checked.steps[i] }]);
}
