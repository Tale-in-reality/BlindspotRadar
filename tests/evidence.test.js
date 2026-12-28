import test from "node:test";
import assert from "node:assert/strict";
import { compound, extractTask, gradeParts } from "../src/compound.js";
import { guardRelations, traceMethod } from "../src/induction.js";
import { recommend, teach, tutorView } from "../src/tutor-session.js";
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
      ch: id + 1,
      on: true,
    })),
  };
}
test("左右子式任意先后，依赖未完成不能靠终值过关", () => {
  const q = compound("计算 (1+2)*(9-5)=12");
  assert.ok(gradeParts(q, ["2:4", "1:8/2", "3:16"]).match);
  assert.ok(gradeParts(q, ["1:4", "2:4", "3:16"]).match);
  assert.equal(gradeParts(q, ["3:16", "1:4", "2:4"]).match, false);
  assert.equal(gradeParts(q, ["1:0", "2:4", "3:16"]).parts[2].match, false);
  assert.throws(() => gradeParts(q, ["1:4", "1:4", "3:16"]));
});
const text =
  "蒸发过程会吸收周围环境中的热量。凝结过程释放热量使周围温度升高。物质状态的变化会影响能源消耗。";
test("多解摘录只接受连续原文且拒绝重复，无答案外传", async () => {
  const q = extractTask(text);
  const alt = q.answers.slice();
  alt[0] = text.split("。").find((x) => x.includes(alt[0]));
  assert.notDeepEqual(alt, q.answers);
  assert.ok(gradeParts(q, alt).match);
  assert.ok(gradeParts(q, q.answers).match);
  assert.equal(
    gradeParts(
      q,
      alt.map((x) => x + "伪"),
    ).match,
    false,
  );
  assert.equal(
    gradeParts(
      q,
      alt.map(() => alt[0]),
    ).match,
    false,
  );
  const c = course(text);
  await teach(c, { action: "extractTask", id: 0 });
  const view = tutorView(c, () => false)[0].exercises[0];
  assert.equal(view.answers, undefined);
  assert.equal(view.evidence, undefined);
  await teach(c, {
    action: "checkVariation",
    id: 0,
    key: view.key,
    answers: alt,
  });
  assert.equal(tutorView(c, () => false)[0].guide.mode, "contrast");
});
test("步骤逐项定位，不把相似、否定、伪造编号当作直接原句", () => {
  const card = {
    given: "蒸发过程会吸收周围环境中的热量",
    first: "凝结过程释放热量使周围温度升高",
    next: "凝结过程不释放热量",
    principle: "不相关数据",
    verify: "原文中没有的步骤",
  };
  const { trace } = traceMethod(card, text, { firstRef: "99", verifyRef: "0" });
  assert.equal(trace.given.status, "原句摘录");
  assert.equal(trace.first.offset, text.indexOf(card.first));
  assert.notEqual(trace.next.status, "原句摘录");
  assert.equal(trace.verify.quote, undefined);
  const guarded = guardRelations(
    {
      ...card,
      cue: card.given,
      principle: "温度导致能量损失",
      family: "物态变化",
      exception: "未知",
    },
    text,
  );
  assert.equal(guarded.family, "物态变化");
  assert.match(guarded.principle, /待核对/);
});
test("依赖只从前文指向后文，同名异义不强连，隔离后重建", () => {
  const c = course(
    "介质：传播波动所需的物质。",
    "介质：存储数据的实体材料。",
    "讨论介质在不同场景的应用。",
  );
  const sy = () => syllabus(c, () => false);
  assert.ok(sy().chapters.at(-1).sections[0].ambiguous.includes("介质"));
  c.pages[1].on = false;
  assert.equal(sy().dependencies[0].id, 0);
  c.pages[0].on = false;
  assert.deepEqual(sy().dependencies, []);
});
test("自适应讲解区分后续错步、连续错误与迁移", () => {
  const wrong = {
    submission: {
      match: false,
      parts: [{ match: true }, { label: "中间值", match: false }],
    },
  };
  assert.equal(recommend([]).mode, "simple");
  assert.equal(recommend([wrong]).mode, "deep");
  assert.equal(recommend([wrong, wrong]).mode, "prerequisite");
  assert.equal(
    recommend([wrong, { submission: { match: true } }]).mode,
    "contrast",
  );
});
