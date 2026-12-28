// Offline regression only. No user answers, prompts or identifiers in output.
import { DatabaseSync } from 'node:sqlite';
import { resolve, relative, isAbsolute } from 'node:path';
import { realpathSync } from 'node:fs';
import assert from 'node:assert/strict';
import { rebuild } from '../../src/intake.js';
import { isolation } from '../../src/papers.js';
import { syllabus } from '../../src/reader.js';
import { detect } from '../../src/methods.js';
import { availableLesson, questionKey } from '../../src/questions.js';
import { upgrade, readerPracticeKind, startReaderPractice, current, saveDraft,
  submit, revisitError, startQuestion, practiceView, unseenKeys } from '../../src/training.js';

function exercise(course, id, blocked) {
  let c = structuredClone(course);
  startReaderPractice(c, c.pages[id], blocked);
  let l = c.lessons[id];
  const q = current(l), key = questionKey(q);
  assert(!blocked(JSON.stringify(q)) && l.session.unseenAtStart);
  const draft = q.answers.with(0, '模拟错步');
  saveDraft(l, {key,draft});
  c = JSON.parse(JSON.stringify(c));
  l = c.lessons[id];
  const state = practiceView(c,l).lesson;
  assert(state.key === key && state.draft[0] === draft[0] && !state.solution);
  submit(c,l,{key,answers:draft,confidence:4},Date.now());
  assert(l.result.errors.length === 1 && l.result.diagnosis?.field === q.fields[0]);
  revisitError(l,blocked);
  assert(l.remedy?.field === q.fields[0]);
  startQuestion(c,l);
  assert(l.session.draft[0] === draft[0]);
  // Replay the local key only to exercise state changes, never to validate grading.
  submit(c,l,{key,answers:q.answers,confidence:4},Date.now());
  assert(!l.result.errors.length && !l.result.independent && l.result.repeat);
  startQuestion(c,l,true);
  assert(l.session.unseenAtStart && l.session.key !== key && !blocked(JSON.stringify(current(l))));
}

// One shared in-memory ledger, in reading order. Never reset between sections.
function sequential(course, sections, blocked, initial) {
  const c = structuredClone(course), consumed = new Set();
  const result = {two:0, one:0, depleted:0};
  for (const section of initial) {
    let done = 0;
    for (; done < 2; done++) {
      const row = sections[section].rows.find(r => readerPracticeKind(c,c.pages[r.id],blocked) === 'fresh');
      if (!row) break;
      startReaderPractice(c,c.pages[row.id],blocked);
      const l = c.lessons[row.id], q = current(l), key = questionKey(q);
      assert(!consumed.has(key) && l.session.unseenAtStart && !blocked(JSON.stringify(q)));
      submit(c,l,{key,answers:q.answers,confidence:4},Date.now());
      assert(l.result.independent && !l.result.errors.length);
      consumed.add(key);
    }
    result[['depleted','one','two'][done]]++;
  }
  return {...result, consumed:consumed.size};
}

function audit(c) {
  assert(!c.lab);
  rebuild(c);
  const blocked = isolation(c.files);
  const sections = syllabus(c,blocked).chapters.flatMap(ch => ch.sections);
  assert(sections.length);
  const sample = new Set([0,Math.floor(sections.length/2),sections.length-1]);
  const keys = new Set(), checks = [], initial = [];
  const gaps = {unmatched:0, reservedPool:0, exhausted:0, other:0};
  let fresh = 0, recallOnly = 0, unavailable = 0;
  for (const [index,section] of sections.entries()) {
    let pick, recall = false;
    for (const row of section.rows) {
      const page = c.pages[row.id];
      const kind = readerPracticeKind(c,page,blocked);
      if (kind === 'recall') recall = true;
      if (kind !== 'fresh') continue;
      const l = availableLesson(c,page);
      const pool = unseenKeys(c,l);
      const safe = l.questions.filter(q => !q.unverified && pool.has(questionKey(q)) && !blocked(JSON.stringify(q)));
      assert(safe.length);
      for (const q of safe) keys.add(questionKey(q));
      if (!pick || safe.length > pick.count) pick = {id:page.id,count:safe.length};
    }
    if (pick) {
      fresh++;
      initial.push(index);
    } else {
      if (recall) recallOnly++;
      else unavailable++;
      const matched = section.rows.map(r => c.pages[r.id]).filter(p => detect(p.text));
      if (!matched.length) gaps.unmatched++;
      else if (matched.every(p => !availableLesson(c,p))) gaps.reservedPool++;
      else if (matched.some(p => readerPracticeKind(c,p,blocked) === 'review')) gaps.exhausted++;
      else gaps.other++;
    }
    if (!sample.has(index)) continue;
    let loop = '未开题';
    if (pick) {
      try { exercise(c,pick.id,blocked); loop = '流程通过'; }
      catch { loop = '流程失败'; }
    }
    checks.push({section:index+1,selectedPool:pick?.count || 0,loop});
  }
  console.log({sections:sections.length,fresh,recallWithoutFresh:recallOnly,other:unavailable,unique:keys.size,gaps, sequential:sequential(c,sections,blocked,initial),checks});
  if (checks.some(x=>x.loop !== '流程通过')) process.exitCode = 1;
}

try {
  const file = realpathSync(resolve(process.argv[2]));
  const local = relative(realpathSync('work'),file);
  assert(local && !isAbsolute(local) && !local.startsWith('..'));
  const db = new DatabaseSync(file,{readOnly:true});
  try {
    assert(db.prepare('select count(*) as n from courses').get().n > 0);
    for (const {content} of db.prepare('select content from courses').iterate()) audit(upgrade(JSON.parse(content)));
  } finally { db.close(); }
} catch {
  console.error('检查失败：请传入 work 内独立课程副本，先确认范围并结束模考。');
  process.exitCode = 1;
}
