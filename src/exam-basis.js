import { historyBasis } from './history-basis.js';
import { paperEvidence } from './papers.js';
import { historicalEvidence, scoreTarget } from './strategy.js';
import { teacherState, examTopics, saveTeacher } from './teacher.js';

// Reconcile whole papers before linking any score units. Fragments remain
// searchable and have per-paper coverage, but never vote in the average.
export function examBasis(c, topics, simulations = []) {
  const { marks, pending } = teacherState(c, topics);
  const active = examTopics(topics, marks);
  const excluded = new Set(topics.filter(t => marks.get(t.id)?.status === '明确不考').map(t => t.id));
  const omitted = new Set(topics.filter(t => excluded.has(t.id)).flatMap(t => t.refs.map(r => r.id)));
  const course = { ...c, files: c.files || [], pages: c.pages || [] };
  const history = historyBasis(course, simulations);
  const sources = new Map(history.papers.map(p => [p.id, p]));
  const papers = paperEvidence(course).filter(p => sources.has(p.id)).map(p => {
    const source = sources.get(p.id);
    if (!source.eligible) return p;
    return { ...p, eligible: true, total: source.total, year: source.year,
      knownPoints: source.total, unknownPoints: 0, questions: source.questions };
  });
  for (const p of sources.values()) if (p.eligible && !papers.some(x => x.id === p.id)) {
    papers.push({ id:p.id, name:p.name, year:p.year, eligible:true, total:p.total,
      knownPoints:p.total, unknownPoints:0, questions:p.questions });
  }
  const evidence = historicalEvidence(active, papers, { all: topics, excluded });
  return { active, omitted, evidence, history, papers, marks, pending };
}

export function examView(c, topics, simulations) {
  const { history, papers, marks, pending, evidence } = examBasis(c, topics, simulations);
  const scale = c.exam?.paperMax ?? history.scale;
  const target = c.exam && scoreTarget(c.exam);
  const rows = {};
  for (const t of topics) {
    const refs = evidence.details.get(t.id) || [];
    const hits = new Set(refs.map(r => r.id));
    const percent = evidence.value.get(t.id);
    const teacher = marks.get(t.id);
    const scheduled = c.plan?.tasks.some(x => x.topic === t.id && !x.rest);
    const status = teacher?.status === '明确不考' ? '不纳入应考' : !c.plan ? '尚未排程'
      : scheduled ? '已安排' : c.plan.strategy?.skipped?.some(x => x.topic === t.id) ? '跳过重学'
      : '未排入：' + (c.plan.deferred?.find(x => x.topic === t.id)?.why || '请核对已完成任务和可用时间');
    rows[t.id] = { teacher, status, refs, hits:hits.size,
      points:percent == null ? null : Number((percent * scale / 100).toFixed(2)),
      uncertain:[...evidence.unresolved].some(id => !hits.has(id)) };
  }
  for (const paper of papers) for (const q of paper.questions)
    q.targets = evidence.links(q).filter(Boolean).map(t => t.id);
  return { papers, basis: { ...history, papers:history.papers.map(({ questions, stamp, ...meta }) => meta),
    rows, pending, unresolved:evidence.unresolved.size, canUndo:Array.isArray(c.teacherPrevious), scale,
    target:scale && target?.reachable ? Math.ceil(Math.round(scale * 100) * target.required / 10000) : null } };
}

export function changeBasis(c, topics, b) {
  if (b.action === 'teacher') return saveTeacher(c, topics, b.entries);
  if (b.action === 'undoTeacher') {
    if (!Array.isArray(c.teacherPrevious)) throw Error('没有可撤销的教师清单');
    c.teacherMarks = c.teacherPrevious;
    delete c.teacherPrevious;
    return;
  }
  const p = historyBasis(c).papers.find(x => x.id === b.paper);
  if (!p || (!p.confirmed && !p.canConfirm))
    throw Error('请先核对整卷来源、范围和分值');
  const entries = new Map(Object.entries(c.paperConfirmations || {}));
  if (p.confirmed) entries.delete(p.id);
  else entries.set(p.id, p.stamp);
  c.paperConfirmations = Object.fromEntries(entries);
}
