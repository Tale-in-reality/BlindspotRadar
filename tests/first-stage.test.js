import test from "node:test";
import assert from "node:assert/strict";
import CFB from "cfb";
import { parse } from "../src/parse.js";
import { local } from "../src/learn.js";
import {
  startQuestion,
  practiceView,
  current,
  recordExposure,
  unseenKeys,
  submit,
} from "../src/training.js";

function ppt(broken = false) {
  function record(type, body, flags = 0) {
    const h = Buffer.alloc(8);
    h.writeUInt16LE(flags);
    h.writeUInt16LE(type, 2);
    h.writeUInt32LE(body.length, 4);
    return Buffer.concat([h, body]);
  }
  const words = (...ns) => {
    const b = Buffer.alloc(ns.length * 4);
    ns.forEach((n, i) => b.writeUInt32LE(n, i * 4));
    return b;
  };
  const ref = (id) => record(1011, words(id, 0, 0, id + 255));
  const slide = (s) =>
    record(1006, record(4000, Buffer.from(s, "utf16le")), 15);
  let buf = Buffer.alloc(0);
  function add(b) {
    const offset = buf.length;
    buf = Buffer.concat([buf, b]);
    return offset;
  }
  const a = add(slide("末页")),
    blank = add(slide("")),
    intro = add(slide("首页"));
  add(slide("不应出现的旧版本"));
  const root = add(
    record(1000, record(4080, Buffer.concat([ref(4), ref(3), ref(2)]), 15), 15),
  );
  const directory = add(
    record(6002, words((4 << 20) + 1, root, a, blank, intro)),
  );
  const edit = add(record(4085, words(0, 0, 0, directory, 1)));
  const f = CFB.utils.cfb_new();
  CFB.utils.cfb_add(f, "PowerPoint Document", buf);
  CFB.utils.cfb_add(
    f,
    "Current User",
    words(0, 0, 0, 0, broken ? buf.length : edit),
  );
  return CFB.write(f, { type: "buffer" });
}
test("旧 PPT 使用活动索引而非物理顺序，保留空页且排除历史页", async () => {
  const r = await parse("课件.ppt", ppt());
  assert.deepEqual(
    r.results.map((x) => [x.page, x.text]),
    [
      [1, "首页"],
      [2, ""],
      [3, "末页"],
    ],
  );
  assert.match(r.warnings[0], /无可读/);
});
test("旧 PPT 索引失效不能伪造页码", async () => {
  const r = await parse("课件.ppt", ppt(true));
  assert(r.results.every((x) => !x.page && x.loc.startsWith("文本段")));
  assert.match(r.warnings.join(), /未核准/);
});
test("换题跳过已接触题；草稿禁止换题；耗尽后不能将旧题记作独立", () => {
  const p = { text: "NFA 转 DFA", id: 0, file: "1", loc: "幻灯片 1", on: true };
  const c = { history: [], pages: [p], active: 0 };
  const l = { ...local(p), index: 0 };
  l.questions.length = 3;
  recordExposure(c, l.questions[0].prompt);
  recordExposure(c, l.questions[1].prompt);
  startQuestion(c, l);
  assert(practiceView(c, l).lesson.canSwap);
  l.session.draft = ["3"];
  assert(!practiceView(c, l).lesson.canSwap);
  l.session.draft = [];
  startQuestion(c, l, true);
  assert.equal(current(l), l.questions[2]);
  assert.equal(unseenKeys(c, l).size, 0);
  startQuestion(c, l, true);
  submit(c, l, { answers: current(l).answers });
  assert(!c.history[0].independent);
});
