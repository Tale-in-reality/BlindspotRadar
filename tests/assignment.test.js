import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { checkLayout, questionRecord } from "../src/assignment.js";
import { ingest, rebuild, parseBspot } from "../src/intake.js";
const schema = {
  schema: 1,
  partial: false,
  groups: [
    { pictures: [], missing: [0] },
    { pictures: [], missing: [] },
  ],
};
const packet = {
  format: "blindspotradar.bspot",
  version: 2,
  platform: "学习通",
  title: "课堂练习",
  seq: 1,
  collectedAt: "2026-04-01T00:00:00Z",
  url: "",
  questions: 2,
  text: "1. 单选题\nA. 甲\nB. 乙\n我的答案：A\n正确答案：B\n教师批语：注意条件\n\n1. 简答题\n我的作答：尝试\n参考答案：未公布",
  images: [],
  missing: 1,
  missingItems: ["图片未加载"],
  layout: schema,
};
const bytes = (p = packet) => Buffer.from(JSON.stringify(p));
test("普通 v2 与旧采集包同样隔离答案和解析，保留资料中心核对字段", async () => {
  fs.mkdirSync("work", { recursive: true });
  const dir = fs.mkdtempSync("work/assignment-");
  fs.mkdirSync(dir + "/files");
  for (const input of [
    { ...packet, layout: undefined },
    { platform: packet.platform, title: "旧作业", text: packet.text },
  ]) {
    const c = { files: [], scope: "", lessons: {}, groups: [{}] };
    await ingest(dir, c, [
      { name: "作业.bspot", arrayBuffer: () => bytes(input) },
    ]);
    rebuild(c);
    assert.equal(c.pages.length, 2);
    const q = c.files[0].results[0].question;
    assert.deepEqual([q.mine, q.answer, q.comment], ["A", "B", "注意条件"]);
    assert.doesNotMatch(
      JSON.stringify([c.pages, c.groups]),
      /正确答案|我的作答|注意条件|未公布/,
    );
    assert.match(c.pages[0].text, /B. 乙/);
  }
});
test("仅使用可见、明确的参考答案，只有学生作答或教师批注时保持空值", () => {
  for (const line of [
    "我的答案：B",
    "教师批语：B",
    "（A）",
    "正确答案：未公布",
    "参考答案：无",
  ]) {
    assert.equal(questionRecord("1. 选择题\n" + line, 1).answer, null);
  }
  const q = questionRecord(packet.text.split("\n\n")[0], 1);
  assert.deepEqual(q.options, ["A. 甲", "B. 乙"]);
  assert.deepEqual([q.mine, q.answer, q.comment], ["A", "B", "注意条件"]);
});
test("索引重复、越界、错位或题数不符时拒绝整包", () => {
  const group = (pictures) => ({ pictures, missing: [] });
  for (const groups of [
    [group([0]), group([0])],
    [group([-1]), group([])],
    [group([3]), group([])],
    [group([]), group([])],
    [group([0])],
  ]) {
    assert.throws(() => checkLayout({ ...schema, groups }, 2, 1, 0));
  }
  assert.throws(() =>
    parseBspot(bytes({ ...packet, layout: { ...schema, groups: [] } })),
  );
  assert.notEqual(
    parseBspot(bytes()).contentKey,
    parseBspot(
      bytes({
        ...packet,
        layout: { ...schema, groups: [...schema.groups].reverse() },
      }),
    ).contentKey,
  );
});
test("相同题号按位置分开，重导去重，答案不进入讲义", async () => {
  fs.mkdirSync("work", { recursive: true });
  const dir = fs.mkdtempSync("work/assignment-");
  fs.mkdirSync(dir + "/files");
  const c = { files: [], scope: "", lessons: {} };
  await ingest(
    dir,
    c,
    [1, 2].map((seq) => ({
      name: "练习.bspot",
      arrayBuffer: () => bytes({ ...packet, seq }),
    })),
  );
  const [a, b] = c.files[0].results.map((r) => r.question);
  assert.equal(a.number, b.number);
  assert.notEqual(a.id, b.id);
  assert.deepEqual(a.missing, ["图片未加载"]);
  assert.equal(b.answer, null);
  assert.equal(c.files[1].duplicate, true);
  rebuild(c);
  assert.equal(c.pages.length, 2);
  assert.doesNotMatch(
    JSON.stringify(c.pages),
    /参考答案|教师批语|正确答案|我的作答|注意条件/,
  );
});
