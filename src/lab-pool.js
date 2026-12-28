import { source } from "./reader.js";
import { isolation } from "./papers.js";
import { revision, topicInfo } from "./topics.js";
import { availableLesson, hash, matches, questionKey } from "./questions.js";
import { unseenKeys } from "./training.js";
import { verifiedTask } from "./verify-task.js";

export function pool(c, p, blocked) {
  if (!c.groups?.length) return [];
  const text = source(c, p, blocked);
  if (!text || matches(p.text).length) return [];
  const lesson = availableLesson(c, p),
    out = [];
  if (lesson?.method && lesson.method !== "recall") {
    const fresh = unseenKeys(c, lesson);
    for (const q of lesson.questions) {
      const key = questionKey(q);
      if (fresh.has(key) && !q.unverified && !blocked(JSON.stringify(q)))
        out.push({ ...q, key, page: p.id, skill: lesson.method });
    }
  }
  const old = [...(c.tutorials?.[revision(p)]?.exercises || [])];
  const direct = verifiedTask(text)?.kind === "production";
  for (let n = 0; n < 10; n++) {
    const rule =
      verifiedTask(text, old) ||
      (direct &&
        verifiedTask(
          "消除直接左递归\nA→A" + String.fromCharCode(97 + n) + "|Abc|d",
          old,
        ));
    if (!rule) break;
    old.push(rule);
    if (
      !(c.seen || []).includes(rule.key) &&
      !matches(rule.question).length &&
      !blocked(JSON.stringify(rule))
    )
      out.push({
        key: rule.key,
        page: p.id,
        skill: rule.kind,
        rule,
        prompt: rule.question,
        fields: [
          rule.kind === "production"
            ? "辅助符号的全部右部"
            : "整数、分数或有限小数",
        ],
        answers: [rule.answer],
        steps: [rule.explanation],
      });
  }
  return out;
}

// The reviewer links a lost step, never a question or a suggested answer.
export function repairTargets(c) {
  const blocked = isolation(c.files), choices = new Map();
  for (const p of c.pages || []) {
    const items = pool(c, p, blocked);
    if (!items.length) continue;
    const rev = revision(p), title = topicInfo(c, p).name;
    if (blocked(title)) continue;
    for (const { skill, fields } of items) for (const field of fields) {
      const id = hash(p.id, rev, skill, field);
      if (!choices.has(id)) choices.set(id, { id, page: p.id, rev, skill, field, title });
    }
  }
  return [...choices.values()];
}
