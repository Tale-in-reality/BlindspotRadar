import { pendingReview } from "./scope.js";
import { roleOf } from "./topics.js";
import { local } from "./learn.js";
import { invalidPool } from "./questions.js";
import { isolation } from "./papers.js";

// Resolve the queue from current evidence each time. No duplicate raw text,
// hidden files or editable answer keys are stored in the queue.
export function reviewQueue(c, items, clips = []) {
  const entries = [];
  const files = new Map(
    c.files
      .filter((f) => !f.failed && !f.hold && !f.overlap && !f.duplicate)
      .map((f) => [f.id, f]),
  );
  const blocked = isolation(c.files);
  const add = (kind, reason, ref, question) => {
    const file = files.get(ref?.file);
    const row = file?.results[ref.part];
    if (!row || blocked(row.text)) return;
    entries.push({
      kind,
      reason,
      question,
      name: file.name,
      file: file.id,
      part: ref.part,
      loc: row.loc,
    });
  };
  const accounted = new Set();
  for (const q of items) {
    if (q.confirmed) continue;
    const refs = [...q.refs, ...q.candidates.flatMap((a) => a.refs)];
    const bad = refs.filter((r) => {
      const row = files.get(r.file)?.results[r.part];
      return row && (pendingReview(row) || !row.text.trim());
    });
    if (bad.length) {
      for (const r of bad) {
        const key = r.file + ":" + r.part;
        if (accounted.has(key)) continue;
        accounted.add(key);
        add("原文校对", "题干或候选答案待校对", r, q.id);
      }
    } else {
      add(
        q.status === "答案冲突" || q.status === "题号重复"
          ? "答案冲突"
          : "题目核对",
        q.status,
        q.refs[0],
        q.id,
      );
    }
  }
  for (const f of files.values()) {
    for (const [part, row] of f.results.entries()) {
      if (accounted.has(f.id + ":" + part)) continue;
      const ref = { file: f.id, part };
      if (pendingReview(row))
        add(
          "原文校对",
          row.question?.missing?.length
            ? "原题缺图"
            : row.question?.partial
              ? "仅采集选区"
              : row.ocr
                ? "OCR 待核对"
                : "文字提取待核对",
          ref,
        );
      else if (row.question && !row.question.stem?.trim())
        add("题目核对", "题干为空", ref);
      else if (!row.text.trim() && ["作业", "试卷", "答案"].includes(roleOf(f)))
        add("原文校对", "未提取到文字", ref);
      else if (!part && f.packet?.missing && !f.packet.layout && !row.checked)
        add("原文校对", "采集包缺图，题图归属不明", ref);
    }
  }
  for (const clip of clips) {
    if (clip.stale && clip.type === "题目")
      add("题目核对", "原文已变化，请重新摘录", {
        file: clip.file,
        part: clip.index,
      });
  }
  for (const p of c.pages || []) {
    if (!p.on || p.unverified || !files.has(p.file)) continue;
    const l = c.lessons?.[p.id];
    const candidate = l?.questions?.length ? l : local(p);
    const issue = candidate && invalidPool(candidate);
    if (issue) add("练习校验", issue, { file: p.file, part: p.partIndex });
  }
  return entries;
}
