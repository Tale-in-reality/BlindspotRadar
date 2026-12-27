import test from "node:test";
import assert from "node:assert/strict";
import { teach, tutorView } from "../src/tutor-session.js";
import { syllabus } from "../src/reader.js";
import { compound, gradeParts } from "../src/compound.js";
function course(...texts) {
  return {
    groups: [{}],
    lessons: {},
    files: texts.map((_, id) => ({
      id: String(id),
      name: id + ".txt",
      role: "教材",
      results: [],
    })),
    pages: texts.map((text, id) => ({
      id,
      file: String(id),
      loc: 1,
      ch: id + 1,
      on: true,
      text,
    })),
  };
}
const view = (c) => tutorView(c, () => false)[0];
test("跨文件检索排除隔离、未确认与答案，来源变化立即失效", async () => {
  const c = course(
    "解释热量传递的三种方式。",
    "热量传递包括热传导等方式。",
    "热量传递有三种方式，需先观察。",
    "热量传递测试的答案如下。",
    "热量传递实验特殊说明。",
  );
  c.pages[2].unverified = true;
  c.files[3].role = "答案";
  c.files[4].hold = true;
  await teach(c, { id: 0, action: "retrieve" });
  assert.deepEqual(
    view(c).refs.map((r) => r.id),
    [1],
  );
  c.pages[1].on = false;
  assert.deepEqual(view(c).refs, []);
  c.pages[1].on = true;
  c.pages[1].text += "更新";
  assert.deepEqual(view(c).refs, []);
});
test("不同计算树按各自步骤评分，不接受碰巧相等或减法换序", () => {
  const q = compound("计算 (1+3)+4");
  assert.equal(gradeParts(q, ["7", "9"], "2+(4+3)").earned, 2);
  assert.equal(gradeParts(q, ["7", "10"], "2+(4+3)").earned, 1);
  assert.equal(gradeParts(q, ["5", "9"], "2+(4+3)").earned, 0);
  assert.throws(() => gradeParts(q, ["8", "9"], "4+4+1"));
  assert.throws(() =>
    gradeParts(compound("计算 8-3-2"), ["1", "8"], "9-(3-2)"),
  );
});
test("原文先修和条件分别展示，普通共现不升级", () => {
  const c = course(
    "电阻是指阻碍电流通过的物理量。",
    "需先掌握电阻的定义。适用条件：温度保持不变。",
    "电阻出现在实验中，无需先掌握电阻。",
  );
  const s = syllabus(c, () => false);
  assert.ok(s.dependencies[0].prerequisite);
  assert.equal(s.chapters[1].sections[0].requirements.length, 2);
  assert.equal(s.dependencies[1].prerequisite, undefined);
});
test("课堂续练必须已交卷，未交不覆盖，新题不重复", async () => {
  const c = course(
    "物质状态的变化会影响能源消耗。蒸发过程会吸收周围环境中的热量。凝结过程释放热量使周围温度升高。",
  );
  const run = (action, x = {}) => teach(c, { id: 0, action, ...x });
  await run("compound");
  const q = view(c).exercises[0];
  await assert.rejects(run("followTask"));
  await run("checkVariation", {
    key: q.key,
    answers: q.fields.map(() => "错"),
  });
  await run("followTask");
  const [a, b] = view(c).exercises;
  assert.equal(a.submission.earned, 0);
  assert.notEqual(a.key, b.key);
  assert.equal(b.answers, undefined);
});
