import { questionRecord, studyText } from "./assignment.js";
import { pendingReview } from "./scope.js";
import { hash } from "./questions.js";
import { roleOf } from "./topics.js";
import { isolation } from "./papers.js";
import { discussionQuestions } from "./labs.js";

const questionStart =
  /^(?:第\s*(\d{1,3})\s*题\s*[:：]?|(\d{1,3})\s*(?:[.．](?!\d)|[、:：)）]))\s*/;
const labels =
  /^(?:我的答案|我的作答|学生答案|正确答案|参考答案|标准答案|答案|教师批语|教师批注|答案解析|解析|解答)\s*[:：]/;
const chapter = /^第\s*[\d一二三四五六七八九十]+\s*章\s*/;
const trimLabel = /(?:参考答案|标准答案|正确答案|答案|解答|解析)\s*[:：]/;
const normalize = (s) => s.normalize("NFKC").replace(/\s/g, "");
function lines(text) {
  return text
    .replace(
      /(正确答案|参考答案|标准答案|我的答案|我的作答|教师批语|教师批注|答案解析|解答)\s*[:：]/g,
      "\n$1：",
    )
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);
}

// Create an instructional copy; do not mutate the originals used by the reader.
export function studyCopy(f) {
  if (!["试卷", "作业"].includes(roleOf(f))) return f;
  let solution = false;
  return {
    ...f,
    structured: true,
    results: f.results.map((row) => {
      if (row.question) solution = false;
      const kept = [];
      for (const line of lines(studyText(row))) {
        if (
          questionStart.test(line) ||
          chapter.test(line) ||
          /^[一二三四五六七八九十]+[、.．]/.test(line)
        )
          solution = false;
        if (labels.test(line)) solution = true;
        if (solution) continue;
        const start = line.search(trimLabel);
        if (start > 0) solution = true;
        kept.push(start > 0 ? line.slice(0, start) : line);
      }
      return {
        ...row,
        question: row.question
          ? { ...row.question, stem: kept.join("\n"), options: [] }
          : undefined,
        text: kept.join("\n"),
      };
    }),
  };
}

function records(f, answerFile = false) {
  const parts = [];
  let active;
  for (const [index, row] of f.results.entries()) {
    const content = lines(row.text);
    if (row.question) active = null;
    for (const raw of content) {
      const line = raw.replace(chapter, "").trim();
      if (!line) continue;
      const n = line.match(questionStart);
      if (!active || n) {
        active = {
          number: n?.[1] || n?.[2] || null,
          body: [],
          refs: [],
          images: row.question?.images || [],
        };
        parts.push(active);
      }
      if (active.refs.at(-1)?.part !== index)
        active.refs.push({ file: f.id, part: index, loc: row.loc });
      active.body.push(n ? line.slice(n[0].length) : line);
    }
  }
  return parts.flatMap((part, i) => {
    const raw = part.body.join("\n").replace(/^解答\s*[:：]/gm, "参考答案：");
    const q = questionRecord(raw, i + 1);
    const text = studyText({ question: q }).trim();
    const answer =
      answerFile && !q.answer && !labels.test(raw) && !raw.includes("未公布")
        ? text
        : q.answer;
    if (answerFile ? !answer : !text) return [];
    return [
      {
        id: hash(f.id, f.bundle || "", i, raw, part.refs),
        name: f.name,
        bundle: f.bundle || "",
        number: part.number,
        stem: answerFile && !q.answer ? "" : text,
        answer,
        mine: q.mine,
        comment: q.comment,
        refs: part.refs,
        images: part.images,
      },
    ];
  });
}

export function homework(c) {
  const files = c.files.filter(
    (f) => !f.failed && !f.duplicate && !f.hold && !f.overlap,
  );
  const byId = new Map(files.map((f) => [f.id, f]));
  const answers = files
    .filter((f) => roleOf(f) === "答案")
    .flatMap((f) => records(f, true));
  const items = files
    .filter((f) => roleOf(f) === "作业")
    .flatMap((f) => records(f));
  items.push(...discussionQuestions(c));
  const blocked = isolation(c.files);
  for (const clip of c.clips || []) {
    if (
      clip.type !== "题目" ||
      !byId.has(clip.file) ||
      blocked(JSON.stringify(clip))
    )
      continue;
    const f = byId.get(clip.file),
      row = f.results[clip.index];
    if (
      !row ||
      row.loc !== clip.loc ||
      (row.revisions?.length || 0) !== (clip.revision || 0)
    )
      continue;
    const number = clip.text.trim().match(questionStart);
    items.push({
      id: hash(clip.id, clip.text, f.bundle),
      name: f.name,
      bundle: f.bundle || "",
      number: number?.[1] || number?.[2] || null,
      stem: clip.text,
      answer: clip.answer,
      mine: clip.mine,
      comment: clip.comment,
      refs: [{ file: f.id, part: clip.index, loc: clip.loc }],
      images: [],
    });
  }
  const groupKey = (q) =>
    q.bundle && q.number ? JSON.stringify([q.bundle, q.number]) : null;
  const qs = Map.groupBy(items, groupKey),
    keys = Map.groupBy(answers, groupKey);
  return items.map((q) => {
    const group = groupKey(q);
    const direct = q.answer
      ? [
          {
            id: hash(q.id, q.answer),
            name: "题内参考答案",
            answer: q.answer,
            refs: q.refs,
          },
        ]
      : [];
    const candidates = [...direct, ...(group ? keys.get(group) || [] : [])];
    const sources = [...q.refs, ...candidates.flatMap((a) => a.refs)];
    const sourceRows = sources.map((r) => byId.get(r.file)?.results[r.part]);
    const unsafe = sourceRows.some(
      (row) => !row || pendingReview(row) || !row.text?.trim(),
    );
    const fingerprint = hash(
      q.id,
      candidates.map((a) => a.id).sort(),
      (group ? qs.get(group) : []).map((x) => x.id).sort(),
      sourceRows.map((row) => [
        row?.loc,
        row?.revisions?.length || 0,
        row?.checked || false,
      ]),
    );
    const possible = new Set(candidates.map((x) => normalize(x.answer)));
    const decision = c.answerReviews?.[q.id];
    const selected = c.answerLinks?.[q.id];
    const stale =
      selected != null &&
      ((decision?.fingerprint ?? c.answerChecks?.[q.id]) !== fingerprint);
    const chosen = !unsafe && !stale && candidates.find((x) => x.id === selected);
    const ambiguous =
      group && qs.get(group).length > 1 && candidates.length > direct.length;
    const status = unsafe
      ? "原文待校对"
      : selected === null
        ? "已解绑"
        : chosen
          ? "已确认"
          : selected
            ? "来源已变化"
            : possible.size > 1
              ? "答案冲突"
              : ambiguous
                ? "题号重复"
                : candidates.length
                  ? "待确认"
                  : "暂无答案";
    const { answer, ...rest } = q;
    return {
      ...rest,
      status,
      confirmed: chosen?.id,
      candidates,
      unsafe,
      fingerprint,
      conflict: possible.size > 1 || Boolean(ambiguous) || stale,
      review:
        !stale && decision?.fingerprint === fingerprint ? decision : undefined,
    };
  });
}
export function linkAnswer(c, id, choice, note = "", fingerprint) {
  const q = homework(c).find((x) => x.id === id);
  if (q?.unsafe && choice !== null)
    throw Error("题干或参考答案待校对，请先核对原文");
  if (!q || (choice !== null && !q.candidates.some((x) => x.id === choice)))
    throw Error("答案或题目来源已变化，请重新核对");
  if (
    typeof note !== "string" ||
    note.length > 240 ||
    (fingerprint !== undefined && q.fingerprint !== fingerprint)
  )
    throw Error("复核依据过长或候选已变化，请刷新");
  c.answerReviews ??= {};
  if (choice === null) delete c.answerReviews[id];
  else
    c.answerReviews[id] = {
      fingerprint: q.fingerprint,
      note: note.trim(),
      at: Date.now(),
    };
  c.answerLinks ??= {};
  c.answerChecks ??= {};
  if (choice === null) delete c.answerChecks[id];
  else c.answerChecks[id] = q.fingerprint;
  c.answerLinks[id] = choice;
}
