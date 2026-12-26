import test from "node:test";
import assert from "node:assert/strict";
import { homework, linkAnswer } from "../src/homework.js";
import { rebuild } from "../src/intake.js";

const file = (id, bundle, rows, name = "作业") => ({
  id,
  bundle,
  name,
  results: rows.map((text, i) => ({ text, loc: "页" + (i + 1) })),
});
function fixture() {
  const c = {
    files: [
      file("a", "甲", [
        "第3章\n1. 求电流\nA. 5 A\nB. 6 A\n我的作答：A",
        "教师批语：注意单位\n2、求总电阻",
        "接上页的串联电路\n正确答案：HIDE_20Ω",
      ]),
      file("b", "乙", ["1. 电压是多少？", "2. 缺答案"]),
      file("keys", "甲", ["2. 22Ω\n1. B"], "参考答案"),
      file("other", "乙", ["1. 3V"], "答案"),
      file("no", "", ["1. 不相关"], "答案"),
      { ...file("copy", "甲", ["1. 重复"]), duplicate: true },
    ],
    scope: "",
    lessons: {},
    groups: [{}],
    history: [],
  };
  rebuild(c);
  return c;
}
test("两份作业同号不串题，错序匹配、跨页、冲突并列，正文剔除批语和答案", () => {
  const c = fixture();
  const [one, two, b1, b2] = homework(c);
  assert.equal(homework(c).length, 4);
  assert.match(one.stem, /B. 6 A/);
  assert.equal(one.mine, "A");
  assert.equal(one.comment, "注意单位");
  assert.deepEqual(
    one.candidates.map((a) => a.answer),
    ["B"],
  );
  assert.equal(one.status, "待确认");
  assert.equal(two.status, "答案冲突");
  assert.deepEqual(
    two.refs.map((r) => r.loc),
    ["页2", "页3"],
  );
  assert.equal(b1.candidates[0].answer, "3V");
  assert.equal(b2.status, "暂无答案");
  assert.doesNotMatch(
    JSON.stringify([c.pages, c.groups]),
    /HIDE|22Ω|教师批语|注意单位|我的作答/,
  );
});
test("手动核对有版本，跨组和已隔离的选择拒绝，解绑重启保留", () => {
  let c = fixture();
  const [one, two, b1] = homework(c);
  assert.throws(() => linkAnswer(c, one.id, b1.candidates[0].id));
  linkAnswer(c, two.id, two.candidates[1].id);
  c = JSON.parse(JSON.stringify(c));
  assert.equal(homework(c)[1].status, "已确认");
  c.files[2].results[0].text = "2. 新值\n1. B";
  assert.equal(homework(c)[1].status, "来源已变化");
  linkAnswer(c, two.id, null);
  assert.equal(homework(c)[1].status, "已解绑");
  c.files[2].hold = true;
  assert.throws(() => linkAnswer(c, one.id, one.candidates[0].id));
});
test("没有组名不猜测绑定，题号重复保持待核对，未公布不计答案", () => {
  const c = fixture();
  c.files.push(
    file("r", "甲", ["1. 新题目"]),
    file("p", "", ["1. 未分组"]),
    file("un", "乙", ["2. 参考答案：未公布"], "答案"),
  );
  const rows = homework(c);
  assert.equal(rows[0].status, "题号重复");
  assert.equal(rows.at(-1).candidates.length, 0);
  assert.equal(rows[3].candidates.length, 0);
});
