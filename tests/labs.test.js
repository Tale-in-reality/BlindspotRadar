import test from "node:test";
import assert from "node:assert/strict";
import { labs } from "../src/labs.js";
import { homework } from "../src/homework.js";
import { analyze } from "../src/topics.js";
import { rebuild } from "../src/intake.js";

const file = (id, name, ...pages) => ({
  id,
  name,
  results: pages.map((text, i) => ({ loc: "页" + (i + 1), text })),
});
test("指导书和报告分开，重复标题、封面、个人结论不进题库，字段均可回查", () => {
  const c = {
    files: [
      file(
        "f",
        "实验指导书.txt",
        "实验一 串联电路\n姓名：合成样本\n一、实验目的\n理解串联电阻\n二、实验原理：欧姆定律",
        "实验一 串联电路\n实验步骤\n1. 测量两端电压\n2. 记录电流\n思考题：为何电流相同？\n为何电流相同？",
      ),
      file(
        "r",
        "实验报告.txt",
        "实验名称：逻辑实验\n学号：SAMPLE0123\n输入：A\n输出：PERSONAL_OUT\n实验结果：PERSONAL_RESULT",
      ),
      file("t", "实验报告模板.txt", "姓名：____\n原理：____\n步骤：\n结果："),
      file("m", "实验缺标题.txt", "原理：电阻两端电压与电流的关系"),
      file("p", "实验截图.png", ""),
    ],
    history: [],
    groups: [{}],
    scope: "",
    lessons: {},
  };
  rebuild(c);
  const [g, r, t, m, p] = labs(c);
  assert.equal(g.kind, "指导书");
  assert.equal(r.kind, "个人报告");
  assert.equal(g.fields["名称"].length, 1);
  assert.equal(g.fields["步骤"][1].loc, "页2");
  assert.equal(r.fields["结果"][0].text, "PERSONAL_RESULT");
  assert.equal(m.fields["名称"], undefined);
  assert.deepEqual(t.fields, {});
  assert.deepEqual(p.fields, {});
  for (const lab of labs(c))
    for (const row of Object.values(lab.fields).flat())
      assert(row.loc && row.file && Number.isInteger(row.part));
  assert.equal(homework(c).length, 1);
  assert.equal(homework(c)[0].candidates.length, 0);
  assert.doesNotMatch(
    JSON.stringify([c.pages, c.groups, analyze(c)]),
    /PERSONAL|SAMPLE0123|合成样本|实验报告模板/,
  );
  c.files[0].hold = true;
  rebuild(c);
  assert.equal(homework(c).length, 0);
});
