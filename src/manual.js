import { coaching } from "./coaching.js";
import { detect, methods } from "./methods.js";
import { availableLesson } from "./questions.js";
import { roleOf } from "./topics.js";
import { isolation, methodSources, paperEvidence } from "./papers.js";

// Generate only from the local method catalogue. Cite positions, not filenames,
// user-supplied titles, extracted text, answers from history or model output.
export function manual(c) {
  if (!c.groups.length) throw Error("请先确认复习范围");
  const files = new Map(
    c.files
      .filter(
        (f) =>
          !f.failed &&
          !f.duplicate &&
          !f.hold &&
          !f.overlap &&
          roleOf(f) !== "答案",
      )
      .map((f) => [f.id, f]),
  );
  const blocked = isolation(c.files);
  const groups = new Map();
  for (const p of c.pages) {
    const f = files.get(p.file);
    if (!p.on || p.unverified || !f || blocked(p.text)) continue;
    const key = detect(p.text);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }
  const sections = [];
  const sources = methodSources(paperEvidence(c));
  const included = new Set();
  for (const [key, pages] of groups) {
    const [name, ability, , first] = methods[key];
    const card = coaching[key];
    const lesson = availableLesson(c, pages[0]);
    if (!lesson) continue;
    const ex = lesson.example;
    const refs = pages.map((p) => {
      const position = Number.isInteger(p.page)
        ? " · 第 " + p.page + " 页"
        : "";
      return roleOf(files.get(p.file)) + " #" + (p.id + 1) + position;
    });
    const allowed = new Set(pages.map(p=>p.id));
    const originals = (sources.get(key)||[]).filter(x=>x.pages.some(id=>allowed.has(id)));
    const section = [
      "## " + (sections.length + 1) + ". " + name + " · " + ability,
      "**适用条件**　" + (card?.use || lesson.points.at(-1)),
      "**读题**　" + (card?.inputs || lesson.intro),
      "**第一步**　" + (card?.steps[0] || first),
      ...(card
        ? [
            card.steps.slice(1).map((s, i) => "**第 " + (i + 2) + " 步**　" + s).join("\n\n"),
            "**自检**　" + card.check,
          ]
        : []),
      "### 同类例题",
      ex.prompt,
      (key === "cache" ? [...ex.steps].reverse() : ex.steps)
        .map((s, i) => i + 1 + ". " + s)
        .join("\n"),
      ex.fields.map((field, i) => field + " = " + ex.answers[i]).join("　"),
      "**导读来源**　" + refs.join("、"),
      ...(originals.length ? ["**同类原题**　"+originals.map(x=>x.label).join("、")+"。在考点地图展开本方法的来源可查原题。"] : []),
    ].join("\n\n");
    if (blocked(section)) continue;
    sections.push(section);
    included.add(key);
  }
  if (!sections.length)
    throw Error("当前范围没有可安全导出的本地方法，请先核对考点来源。");
  return {
    included,
    markdown:
      [
        "# 考试常见题型与解题方法手册",
        "共 " +
          sections.length +
          " 类方法。例题来自本地教学模板。编号对应导出时课程导读中的原文段落，重新导入或调整范围后请重新生成。回到考点地图可查原文并练习变式。",
        ...sections,
      ].join("\n\n") + "\n",
  };
}
