import test from "node:test";
import assert from "node:assert/strict";
import { compound, gradeParts } from "../src/compound.js";
import { teach, tutorView } from "../src/tutor-session.js";
import { guardRelations, passages } from "../src/induction.js";
import { syllabus } from "../src/reader.js";
function course(...texts) {
  return {
    groups: [{}],
    files: [{ id: "f", name: "教材.txt" }],
    lessons: {},
    pages: texts.map((text, id) => ({
      id,
      file: "f",
      loc: id + 1,
      text,
      ch: 1,
      on: true,
    })),
  };
}
test("多步题精确验算，错过程对结果不能通过", () => {
  const q = compound("计算 (2+1)×3÷8=9/8");
  assert.deepEqual(q.answers, ["4", "12", "3/2"]);
  assert.ok(gradeParts(q, ["8/2", "12", "1.50"]).match);
  assert.equal(gradeParts(q, ["3", "12", "1.5"]).match, false);
  assert.throws(() => gradeParts(q, ["4", "12"]));
  assert.deepEqual(compound("求值：1+3*4").answers, ["12", "14"]);
  assert.deepEqual(compound("计算 1/(2-4)").answers, ["-2", "-1"]);
  for (const x of [
    "1/0+1",
    "1+2+3=7",
    "2*(3+1",
    "1++2+3",
    "1+2+3+4+5+6+7+8",
    "2 1+2+3",
    "1+2+x",
  ])
    assert.equal(compound("计算 " + x), undefined);
});
test("密钥及中间答案不随练习发送，题号过期不能提交", async () => {
  const c = course("计算 (2+1)×3÷8=9/8");
  await teach(c, { id: 0, action: "compound" });
  const q = tutorView(c, () => false)[0].exercises[0];
  assert.equal(q.answers, undefined);
  assert.equal(q.fields.length, 3);
  await assert.rejects(teach(c, { id: 0, action: "compound" }));
  const submit = {
    id: 0,
    action: "checkVariation",
    answers: ["4", "12", "1.5"],
  };
  await assert.rejects(teach(c, submit));
  await teach(c, { ...submit, key: q.key });
  assert.ok(tutorView(c, () => false)[0].exercises[0].submission.match);
  await assert.rejects(teach(c, { ...submit, key: q.key }));
});
test("原句多空同时遮蔽并逐项核对", () => {
  const q = compound("花粉通过昆虫传播，雌蕊接受花粉后发生受精形成种子。");
  assert.ok(q.answers.length >= 2);
  for (const a of q.answers) assert.ok(!q.question.includes(a));
  assert.ok(gradeParts(q, q.answers).match);
  assert.equal(gradeParts(q, ["错", ...q.answers.slice(1)]).match, false);
});
test("跨节术语引用随前文版本失效，地址不拆节", () => {
  const c = course(
    "1.2.3 热传递\n热量是指温差导致传递的能量。",
    "192.168.0.1 示例说明",
    "1.2.4 传热\n热量传递的一般规律。",
  );
  const sections = () => syllabus(c, () => false).chapters[0].sections;
  const s = sections();
  assert.equal(s.length, 2);
  assert.equal(s[1].background[0].term, "热量");
  assert.equal(s[1].recap[0].id, 0);
  c.pages[0].text += "修订";
  assert.notEqual(s[1].key, sections()[1].key);
});
test("目录和页眉不能作依据；关系方向与无解析题干降级", () => {
  const cue = "上游服务调用下游服务";
  assert.deepEqual(
    passages("1.  实验原理\n计 算 机 系 统 原 理\n2.3 教学内容\n" + cue),
    [cue],
  );
  const card = {
    cue,
    next: "下游服务调用上游服务",
    first: "找出主体",
    principle: "过程",
    exception: "无",
    given: cue,
    verify: "复核",
    goal: "标记先后",
  };
  assert.match(guardRelations(card, cue).next, /待核对/);
  assert.match(guardRelations(card, cue).verify, /主客体/);
  assert.match(guardRelations(card, "简答题").principle, /只有题干/);
});
