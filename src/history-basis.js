import { historical, difficultyLabel } from './simulation.js';
import { isolation, parseItems } from './papers.js';
import { paperStructure } from './paper-structure.js';
import { hash } from './questions.js';

const compact = rows => rows.map(p=>p.text).join('').normalize('NFKC').replace(/\s/g,'');

// indexPapers joins both split papers and identical files under the same id.
// Only collapse entire file copies, never repeated pages within one file.
function uniqueRows(rows) {
  const seen = new Set(), result = [];
  for (const part of Map.groupBy(rows, p=>p.file).values()) {
    const key = compact(part);
    if (!seen.has(key)) result.push(...part);
    seen.add(key);
  }
  return result;
}

// Do not mistake a date or an example mentioned inside a question for the exam date.
function provenance(files, rows) {
  const titles = files.flatMap(f=>[f.name,f.bundle]);
  for (const row of rows) {
    for (const line of row.text.normalize('NFKC').split(/\r?\n/)) {
      if (/^\s*(?:[一二三四五六七八九十]+[、.]|第?\d{1,3}(?:题|[、.:]))/.test(line)) break;
      if (/卷|考试|真题|学年/.test(line)) titles.push(line);
    }
  }
  const header = titles.join('\n').normalize('NFKC').replace(/[^\S\n]/g,'');
  const years = header.match(/(?<!\d)(?:19|20)\d{2}(?!\d)/g);
  return {year:years ? Math.max(...years.map(Number)) : null,
    sample:/样卷|样题卷|样例卷|模拟(?:考试|测试|试题|试)?卷|模拟题|模拟考试/.test(header)};
}

const weights = {基础:1,中等:2,困难:3};
const round = value => Math.round(value * 100) / 100;
function profile(slots, total) {
  const levels = {基础:0,中等:0,困难:0}, types = {};
  let known = 0, weighted = 0;
  for (const slot of slots) {
    const share = slot.max / total;
    types[slot.type] = (types[slot.type] || 0) + share;
    const level = difficultyLabel(slot.stem);
    if (!level) continue;
    levels[level] += share;
    known += share;
    weighted += weights[level] * share;
  }
  return {levels,types,known,index:known ? weighted / known : null};
}

// A paper contributes one vote, not one vote per point or per question.
function summarize(profiles) {
  const levels = {基础:0,中等:0,困难:0}, types = {};
  let known = 0, sum = 0, count = 0;
  for (const p of profiles.values()) {
    for (const [key,value] of Object.entries(p.types)) types[key] = (types[key] || 0) + value / profiles.size;
    for (const key of Object.keys(weights)) levels[key] += p.levels[key] / profiles.size;
    known += p.known / profiles.size;
    if (p.known) { sum += p.index; count++; }
  }
  const distribution = Object.fromEntries(Object.entries(levels).map(([k,v])=>[k,round(v*100)]));
  const difficulty = {index:count ? round(sum/count) : null,knownPercent:round(known*100),count,distribution};
  const target = {基础:0,中等:0,困难:0};
  for (const p of profiles.values()) {
    if (!p.known) continue;
    for (const key of Object.keys(weights)) target[key] += p.levels[key] / p.known / count;
  }
  return {difficulty,levels:target,types};
}

function distance(actual, target) {
  return Object.entries(target).reduce((sum,[key,v])=>sum + Math.abs((actual[key] || 0) - v), 0);
}

// simulationOptions already checks verifier support and the remaining bank. Never
// promote an incomplete option, or use a nonhistorical fallback when none qualify.
function recommend(simulations, profiles, target) {
  let recommended = null, best = Infinity;
  for (const {id,gaps} of simulations) {
    const p = profiles.get(id);
    if (!p || !Array.isArray(gaps) || gaps.length || Math.abs(p.known - 1) > 1e-9) continue;
    const score = distance(p.types,target.types) + distance(p.levels,target.levels);
    if (score < best - 1e-9) {
      best = score;
      recommended = id;
    }
  }
  return recommended;
}

// Internal evidence only: remove questions (including stems and refs) before publishing.
export function historyBasis(c, simulations = []) {
  const papers = [], seen = new Set(), scales = new Set();
  const examYear = new Date(c.exam?.exam || Date.now()).getFullYear() || new Date().getFullYear();
  const profiles = new Map();
  for (const src of historical(c, isolation(c.files))) {
    const {id,name,stamp,gaps} = src;
    const rows = uniqueRows(src.rows);
    const key = hash(compact(rows));
    if (rows.length && seen.has(key)) continue;
    seen.add(key);
    const {year,sample} = provenance(src.files,rows);
    const confirmed = c.paperConfirmations?.[id] === stamp;
    const {total = null, subtotal = null, slots} = gaps.size ? {} : paperStructure(rows,gaps);
    const canConfirm = !sample && year === null && !gaps.size && !confirmed;
    if (sample) gaps.add('样卷或模拟卷不计入往年卷');
    else if (year === null && !confirmed) gaps.add('年份不明，请确认是否为往年卷');
    else if (year >= examYear) gaps.add('年份须早于本次考试年份');
    const eligible = !gaps.size;
    const paper = {id,name,year,stamp,eligible,reason:[...gaps].join('；'),total,subtotal,confirmed,canConfirm};
    papers.push(paper);
    if (!eligible) continue;
    paper.questions = JSON.parse(JSON.stringify(parseItems(rows)));
    profiles.set(id,profile(slots,total));
    scales.add(total);
  }
  const scale = scales.size > 1 ? 100 : [...scales][0] ?? null;
  const target = summarize(profiles);
  return {papers,count:profiles.size,scale,difficulty:target.difficulty,recommended:recommend(simulations,profiles,target)};
}
