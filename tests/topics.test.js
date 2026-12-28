import test from "node:test";
import assert from "node:assert/strict";
import { analyze, anchor, labelOf, labelIssue } from "../src/topics.js";
import {
  exportEvidence,
  previewEvidence,
  applyEvidence,
  undoEvidence,
  rename,
} from "../src/exchange.js";

function course() {
  const files = ["课件", "教材", "其他", "课件", "教材"].map((role, i) => ({
    id: String(i),
    name: "敏感文件" + i,
    role,
  }));
  const pages = ["DFA", "确定有限自动机", "状态转换", "NFA", "DFA"].map(
    (text, id) => ({
      text,
      id,
      file: String(id),
      ch: id === 4 ? 3 : 2,
      loc: "第1页",
      on: true,
    }),
  );
  return { id: "local", files, pages, groups: [{}], lessons: {}, history: [] };
}
function packet(c) {
  const data = exportEvidence(c, [0, 1, 2]);
  data.candidates[0].name = "确定自动机";
  return JSON.parse(JSON.stringify(data));
}

test("同章别名、跨章隔离、三类来源离线合并、手工拆分、重启后逐次撤销", () => {
  const c = course();
  const original = analyze(c);
  assert.equal(original.length, 4);
  assert.deepEqual(
    original.find((t) => t.refs.length === 2).refs.map((r) => r.id),
    [0, 1],
  );
  const data = packet(c);
  assert.doesNotMatch(JSON.stringify(data), /敏感文件|状态转换|local|第1页/);
  assert.equal(previewEvidence(c, data).length, 3);
  assert.equal(c.labels, undefined);
  applyEvidence(c, data);
  assert.equal(analyze(c).find((t) => t.name === "确定自动机").roles.length, 3);
  rename(c, 2, "单独考点");
  assert.equal(analyze(c).length, 4);
  const restored = JSON.parse(JSON.stringify(c));
  undoEvidence(restored);
  assert.equal(analyze(restored).length, 3);
  undoEvidence(restored);
  assert.deepEqual(analyze(restored), original);
});
test("拒绝跨课、伪造、重复、未导出、预留、未校对、出范围与修订后引用，整批原子校验", () => {
  for (const change of [
    (c, d) => d.schemaVersion++,
    (c, d) => d.fragments[0].role="实验",
    (c) => (c.files[2].overlap = true),
    (c, d) => (d.fragments[0].id = "fake"),
    (c, d) => (d.candidates[0].refs[2] = "fake"),
    (c, d) => d.candidates.push(d.candidates[0]),
    (c, d) => d.candidates[0].refs.push(exportEvidence(c, [3]).fragments[0].id),
    (c) => (c.files[2].hold = true),
    (c) => (c.pages[2].unverified = true),
    (c) => (c.pages[2].on = false),
    (c) => (c.pages[2].text += "修订"),
    (c) => (c.id = "other"),
  ]) {
    const c = course(),
      data = packet(c);
    change(c, data);
    assert.throws(() => applyEvidence(c, data));
    assert.equal(c.labels, undefined);
  }
  assert.throws(() => applyEvidence(course(), packet(course())));
});
test("无选择、重复选择与预留来源不可导出，来源变更不能撤销覆盖", () => {
  const c = course();
  c.files[3].hold = true;
  for (const ids of [[], [0, 0], [3], [999]])
    assert.throws(() => exportEvidence(c, ids));
  applyEvidence(c, packet(c));
  c.pages[2].text = "新版本";
  assert.equal(analyze(c).find((t) => t.name === "确定自动机").refs.length, 2);
  assert.throws(() => undoEvidence(c));
  assert.equal(c.labelUndo.length, 1);
});

test("同章有明确全称的双语标题才归并，多义和资料隔离使候选失效",()=>{
 const c=course();
 const texts=["模数转换器（ADC）","ADC","模数转换器","ADC（自动控制装置）","ADC"];
 for(const p of c.pages)p.text=texts[p.id];
 c.files[2].role="实验";
 c.pages[3].unverified=true;
 const related=()=>analyze(c).find(t=>t.refs.some(r=>r.id===1));
 assert.equal(related().name,"模数转换器");
 assert.deepEqual(related().refs.map(r=>r.id),[0,1,2]);
 assert.equal(related().refs[1].alias,"ADC");
 const data=exportEvidence(c,[1]);
 data.candidates[0].name="转换实验";
 c.pages[3].unverified=false;
 assert.equal(related().name,"ADC");
 assert.equal(related().refs.length,1);
 assert.throws(()=>previewEvidence(c,data),/归类/);
 c.files[3].hold=true;
 assert.equal(related().refs.length,3);
 c.files[0].role="试卷";
 assert.equal(related().refs.length,1);
 c.files[0].role="课件";
 c.pages[0].ch=null;
 assert.equal(related().refs.length,1);
});

test("失效标签不继续使用，清除、重命名、撤销不会恢复旧版依据",()=>{
 const c=course();
 rename(c,2,"用户自定义");
 c.pages[2].text="当前内容已改变";
 assert.equal(labelOf(c,c.pages[2]),undefined);
 assert.match(labelIssue(c,c.pages[2]),/未沿用/);
 rename(c,2,"");
 assert.equal(labelIssue(c,c.pages[2]),undefined);
 undoEvidence(c);
 assert.match(labelIssue(c,c.pages[2]),/未沿用/);
 rename(c,2,"重新确认");
 assert.equal(labelOf(c,c.pages[2]),"重新确认");
 undoEvidence(c);
 assert.equal(labelOf(c,c.pages[2]),undefined);
 c.pages[2].on=false;
 assert.equal(labelIssue(c,c.pages[2]),undefined);
 c.pages[2].on=true;
 delete c.labelVersions[anchor(c.pages[2])];
 assert.match(labelIssue(c,c.pages[2]),/缺少版本/);
 rename(c,2,"用户自定义");
 assert.equal(labelIssue(c,c.pages[2]),undefined);
});
