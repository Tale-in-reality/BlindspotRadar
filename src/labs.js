import { roleOf } from "./topics.js";
import { hash } from "./questions.js";
import { pendingReview } from "./scope.js";

const headings = {
  名称: "名称",
  题目: "名称",
  目的: "目的",
  目标: "目的",
  原理: "原理",
  理论基础: "原理",
  步骤: "步骤",
  过程: "步骤",
  方法: "步骤",
  操作: "步骤",
  内容: "步骤",
  输入: "输入",
  输出: "输出",
  输入输出: "输入输出",
  结果: "结果",
  结果分析: "结果",
  结论: "结果",
  思考题: "思考题",
  思考与讨论: "思考题",
  问题与讨论: "思考题",
  课后思考: "思考题",
};
const header = new RegExp(
  "^(?:[一二三四五六七八九十0-9]+[、.．)]\\s*)?(?:实验)?(" +
    Object.keys(headings)
      .sort((a, b) => b.length - a.length)
      .join("|") +
    ")(?:\\s*[:：]\\s*(.*)|\\s+(.+)|$)",
);
const personal =
  /^(?:学校|姓名|班级|学号|专业|院系|学院|指导教师|实验日期|日期|任课教师|组员|成绩|签名)\s*(?:[:：]|$)/;
const empty = /^(?:[_＿\s.。…—-]+|待填|略|请填写.*|此处填写.*|（?空白）?)$/;
const title = /^实验\s*[一二三四五六七八九十\d]+\s*(?:[、.．:：-]|\s)\s*(.+)$/;

export function extractLab(f) {
  const rows = f.results,
    fields = {},
    seen = new Set();
  let field = null;
  const copy = [];
  const kind = /实验报告|学生报告/.test(
    f.name + "\n" + (rows[0]?.text || "").slice(0, 70),
  )
    ? "个人报告"
    : /指导书|实验指导|实验讲义/.test(
          f.name + "\n" + (rows[0]?.text || "").slice(0, 70),
        )
      ? "指导书"
      : "待核对";
  for (const [index, row] of rows.entries()) {
    const teaching = [];
    for (const raw of row.text.split(/\r?\n/)) {
      let line = raw.trim();
      if (
        !line ||
        empty.test(line) ||
        personal.test(line) ||
        /^(?:.{0,20}实验(?:报告|指导书|讲义)|第\s*\d+\s*页)$/.test(line)
      )
        continue;
      const heading = line.match(header),
        name = line.match(title);
      if (name) {
        field = "名称";
        line = name[1];
      } else if (heading) {
        field = headings[heading[1]];
        line = heading[2] || heading[3] || "";
      } else if (/^第\s*[\d一二三四五六七八九十]+\s*章/.test(line)) {
        teaching.push(line);
        continue;
      }
      if (!field || !line || empty.test(line) || personal.test(line)) continue;
      const key = field + "\n" + line.replace(/\s/g, "");
      if (seen.has(key)) continue;
      seen.add(key);
      (fields[field] ??= []).push({
        text: line,
        file: f.id,
        part: index,
        loc: row.loc,
        unverified: pendingReview(row),
      });
      // Output and personal conclusions remain visible only in the lab notebook.
      if (!["结果", "输出", "输入输出"].includes(field)) teaching.push(line);
    }
    copy.push({ ...row, text: teaching.join("\n") });
  }
  return { name: f.name, id: f.id, kind, fields, copy };
}
export function labs(c) {
  return c.files
    .filter(
      (f) =>
        !f.hold &&
        !f.overlap &&
        !f.failed &&
        !f.duplicate &&
        roleOf(f) === "实验",
    )
    .map((f) => {
      const { copy, ...lab } = extractLab(f);
      return lab;
    });
}
export function discussionQuestions(c) {
  return labs(c).flatMap((lab) =>
    (lab.fields["思考题"] || []).map((row) => ({
      id: hash(lab.id, row.part, row.text),
      name: lab.name,
      bundle: "",
      number: null,
      stem: row.text,
      refs: [row],
      images: [],
      mine: "",
      comment: "实验思考题",
    })),
  );
}
