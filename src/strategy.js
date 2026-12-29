const round = (n) => Math.round(n * 100) / 100;
const verified = (t) => t.passed > 0 && ["已复测", "待复测"].includes(t.state);

// Use the finest reconciled score unit, never the sum of parent and children.
// An unmatched method leaves that score unit unverified, even on a shared page.
export function historicalEvidence(topics, papers, {all=topics, excluded=new Set()}={}) {
  const eligible = papers.filter(p=>p.eligible);
  const details = new Map(), unresolved = new Set();
  const grouped = Map.groupBy(all.filter(t=>t.method), t=>t.method);
  const named = Map.groupBy(all, t=>t.name?.normalize('NFKC').trim());
  const manual = new Map(all.flatMap(t=>(t.refs||[]).filter(r=>r.manual).map(r=>[r.id,t])));
  function links(part) {
    const assigned = [...new Set(part.refs.map(r=>manual.get(r.page)).filter(Boolean))];
    // A page label can disambiguate a matching method, not override every
    // other question on the same page (including reconciled subquestions).
    if (assigned.length === 1 && !part.methods.length && !assigned[0].method) return assigned;
    if(!part.methods.length) {
      const key = part.stem.normalize('NFKC').replace(/^(?:请)?(?:简述|解释|什么是|说明)[:：]?/,'').replace(/[。?]$/,'').trim();
      const exact = named.get(key);
      return exact?.length===1 ? exact : [];
    }
    return part.methods.map(m=>{
      const explicit = assigned.filter(t=>t.method===m);
      if (explicit.length===1) return explicit[0];
      const matches=grouped.get(m)||[];
      if(matches.length===1) return matches[0];
      const cited=matches.filter(t=>t.refs?.some(r=>part.refs.some(ref=>ref.page===r.id)));
      return cited.length===1 ? cited[0] : undefined;
    });
  }

  const value = new Map();
  const records = papers.map((paper) => {
    const unique = new Map();
    for (const q of paper.questions) {
      const key = JSON.stringify([q.section, q.number, q.type, q.stem, ...q.children.map((s) => s.stem)]).normalize("NFKC").replace(/\s/g, "");
      const previous = unique.get(key);
      const scores = JSON.stringify([q.points, ...q.children.map((s) => s.points)]);
      if (!previous) unique.set(key, { q, scores });
      else if (previous.scores !== scores) previous.conflict = true;
    }
    const units = [];
    let unknown = 0;
    for (const { q, conflict } of unique.values()) {
      if (conflict) { unknown++; continue; }
      const split = q.children.length && (q.points == null ||
        (q.children.every((s) => s.points != null) && round(q.children.reduce((sum, s) => sum + s.points, 0)) === round(q.points)));
      for (const part of split ? q.children : [q]) {
        if (part.points == null) { unknown++; continue; }
        const linked = links(part);
        if (paper.eligible) {
          if (!linked.length || linked.some(t=>!t)) unresolved.add(paper.id);
          for (const t of linked) if (t) {
            const share=part.points / linked.length / paper.total * 100 / eligible.length;
            value.set(t.id,(value.get(t.id)||0)+share);
            if(!details.has(t.id)) details.set(t.id,[]);
            details.get(t.id).push({id:paper.id, section:q.section, number:q.number,
              points:part.points, shared:linked.length>1, page:part.refs[0]?.page});
          }
        }
        if(!linked.some(t=>excluded.has(t?.id))) units.push({ points:part.points, linked });
      }
    }
    return { name: paper.name, units, unknown };
  });
  return {
    value, details, unresolved, links,
    coverage(tasks) {
      const ids = new Set(tasks.filter((t) => !t.rest).map((t) => t.topic));
      const scheduled = (t) => ids.has(t.id);
      const practiced = (t) => t.attempts > 0;
      const covered = (t) => scheduled(t) || verified(t);
      const count = (test) => topics.filter(test).length;
      return {
        topics: { total: topics.length, scheduled: count(scheduled), practiced: count(practiced),
          independent: count(verified), unverified: topics.length - count(verified), omitted: topics.length - count(covered) },
        papers: records.map(({ name, units, unknown }) => {
          const sum = (test) => round(units.reduce((n, u) => n + (test(u.linked) ? u.points : 0), 0));
          const all = (test) => (links) => links.length > 0 && links.every((t) => t && test(t));
          const known = sum(() => true), independent = sum(all(verified));
          return { name, known, unknown, scheduled: sum(all(scheduled)), practiced: sum(all(practiced)),
            independent, unverified: round(known - independent), omitted: round(known - sum(all(covered))) };
        }),
      };
    },
  };
}

export function calibrate(done) {
  // Answer timers exclude reading. They can show overruns, not prove a shorter lesson is safe.
  const ratios = done.filter((d) => d.measured && !d.mock && d.minutes > 0 && d.estimated > 0)
    .slice(-8).map((d) => d.minutes / (d.baseline || d.estimated)).sort((a, b) => a - b);
  const mid = Math.floor(ratios.length / 2);
  const median = ratios.length % 2 ? ratios[mid] : (ratios[mid - 1] + ratios[mid]) / 2;
  return { samples: ratios.length, factor: ratios.length ? round(Math.max(1, Math.min(2, median))) : 1 };
}

export function trainingPlan(t, goal, capacity, points, required) {
  const complex = t.abilities.includes("综合");
  const short = capacity <= 90;
  const steps = complex && (short || goal < 75);
  const tier = required || t.state === "需补习" || t.rank === "S" ? "保底"
    : t.rank === "C" && !points ? "可延后"
    : complex && !steps ? "提分" : "核心";
  const canPractice = !!t.canPractice && t.method !== 'recall';
  // Synthetic/legacy topics have no inventory. Explicit zero is not unknown.
  const fresh = canPractice && (t.freshCount == null || t.freshCount > 0);
  const depth = !canPractice ? "精读与复述" : !fresh ? "未见题已用完，重练不计独立通过" : t.due != null ? "换题复测"
    : steps ? "先练关键步骤，再核对整题" : complex ? "独立完成综合整题"
    : goal >= 75 && !short ? "独立整题并验算条件" : "示范后独立整题";
  const extra = !fresh || short || tier === "可延后" ? 0
    : goal >= 90 && capacity >= 300 ? 2
    : goal >= 85 || (goal >= 75 && points >= 5 && capacity >= 300) ? 1 : 0;
  return { canPractice, fresh, tier, depth, extra, factor: !fresh || !complex ? 1 : steps ? 0.6 : goal >= 85 ? 1.6 : 1 };
}

// Scores and weights are percentages, not fractions. Unknown is different from 0.
export function goalSettings(data) {
  const goalType = data.goalType ?? "paper";
  if (!["overall", "paper"].includes(goalType)) throw Error("请选择卷面或总评目标");
  const settings = { goalType };
  for (const key of ["coursework", "examWeight", "paperMinimum"]) {
    const n = data[key];
    if (n == null || n === "") continue;
    if (!Number.isFinite(n) || n < 0 || n > 100 || Number(n.toFixed(2)) !== n)
      throw Error("平时分、卷面权重、卷面最低线须为 0–100，最多两位小数");
    settings[key] = n;
  }
  return settings;
}

export function scoreTarget({ goal, goalType = "paper", coursework, examWeight, paperMinimum = 0 }) {
  const floor = Math.ceil(paperMinimum);
  const minimum = paperMinimum ? `；卷面最低线 ${paperMinimum} 分` : "";
  if (goalType === "paper") return {
    required: Math.max(goal, floor), reachable: true, basis: `卷面目标 ${goal} 分${minimum}`,
  };
  const missing = [];
  if (coursework == null && examWeight !== 100) missing.push("平时分");
  if (examWeight == null) missing.push("卷面权重");
  if (missing.length) return {
    required: null, reachable: null,
    basis: `总评目标 ${goal} 分，缺少${missing.join("、")}，暂不能折算${minimum}`,
  };
  const basis = `总评 ${goal} = 平时 ${coursework ?? 0} × ${Number((100 - examWeight).toFixed(2))}% + 卷面 × ${examWeight}%${minimum}`;
  if (!examWeight) return {
    required: coursework >= goal ? floor : null, reachable: coursework >= goal,
    basis: basis + "；卷面不影响总评",
  };
  // Work in hundredths so e.g. an exact 60 is never rounded up to 61.
  const weight = Math.round(examWeight * 100);
  const gap = goal * 1000000 - Math.round((coursework ?? 0) * 100) * (10000 - weight);
  const required = Math.max(floor, Math.ceil(gap / (100 * weight)));
  return { required, reachable: required <= 100, basis: basis + "；按整数向上取整" };
}
