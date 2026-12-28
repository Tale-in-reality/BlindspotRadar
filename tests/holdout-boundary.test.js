import test from "node:test";
import assert from "node:assert/strict";
import { rebuild } from "../src/intake.js";
import { isolation } from "../src/papers.js";
import { mockPapers } from "../src/lab.js";
import { setHold } from "../src/topics.js";

const stem = "白鹭观测站夜间记录潮汐变化，求振幅偏差。";
const file = (id, name, ...parts) => ({
  id,
  name,
  warnings: [],
  results: parts.map((text, i) => ({ text, loc: "第" + (i + 1) + "页" })),
});
const blind = () => ({
  ...file("p", "潮汐期末试卷A.txt", "1. " + stem),
  hold: true,
});
function course(...files) {
  const c = { files, groups: [], scope: "", history: [], lessons: {} };
  rebuild(c);
  return c;
}

test("跨页题干和同一行多题：保留原件隔离边界，不把一页命中缩成只隐藏对应段落", () => {
  const mixed = file("l", "课件.txt", "无关开头", stem, "无关结尾");
  const other = file("u", "教材.txt", "观测站的振幅偏差定义");
  for (const rows of [
    ["1. 白鹭观", "测站夜间记录潮", "汐变化，求振幅偏差。"],
    ["1. 请比较水位与气压的区别。 2. " + stem + " 3. 自行选择新的观测点。"],
  ]) {
    const paper = { ...file("p", "期末试卷.txt", ...rows), hold: true };
    const c = course(paper, structuredClone(mixed), structuredClone(other));
    assert(isolation(c.files)(stem));
    assert.deepEqual(
      c.pages.map((p) => p.file),
      ["u"],
    );
    assert.equal(mockPapers(c)[0].review, false);
    const restored = structuredClone(c);
    rebuild(restored);
    assert.deepEqual(
      restored.pages.map((p) => p.file),
      ["u"],
    );
    setHold(restored, restored.files[0], false);
    rebuild(restored);
    assert.equal(restored.pages.filter((p) => p.file === "l").length, 3);
  }
});

test("无分组近似卷另附同名解答时隔离解答、原图和转抄件；不同卷别不串联", () => {
  const key = file("k", "潮汐补考试卷C解答.txt", "1. 新潮计偏移参数为零");
  const photo = {
    ...file("photo", "原图.jpg", "不同的文字"),
    packetId: key.id,
  };
  const prior = course(key, photo);
  const paper = blind();
  const copy = file(
    "copy",
    "潮汐补考试卷C.txt",
    "2. " + stem + "\n3. 其他问题",
  );
  const leak = file("l", "摘录.txt", "结论：新潮计偏移参数为零");
  const safe = file("u", "潮汐补考试卷D解答.txt", "1. 另一试卷所用解答");
  prior.files.push(paper, copy, leak, safe);
  rebuild(prior);
  assert([key, photo, copy, leak].every((f) => f.overlap));
  assert(!safe.overlap);
  assert(isolation(prior.files)("新潮计偏移参数为零"));
  assert(paper.exposed && paper.blindUnsafe);
});

test("分块摘要、教材和历次模考已经展示过的题面不能再用于独立盲测", () => {
  for (const cache of [
    { reader: { old: { steps: stem } } },
    {
      readNotes: {
        old: [{ summary: stem }],
        unrelated: [{ summary: "其它摘要" }],
      },
    },
    { mockLog: [{ report: { items: [{ prompt: stem }] } }] },
  ]) {
    const c = course(file("l", "教材.txt", "没有题目的术语讲解"));
    Object.assign(c, cache);
    c.files.push(blind(), {
      ...file("s", "期末试卷B.txt", "1. 反射光谱与入射角有何关联？"),
      hold: true,
    });
    rebuild(c);
    assert.deepEqual(
      mockPapers(c).map((x) => x.review),
      [true, false],
    );
    if (c.readNotes) assert.deepEqual(Object.keys(c.readNotes), ["unrelated"]);
  }
});

test("旧版题图边、结构化答案和采集包保留正文也属于整文件隔离范围", () => {
  const paper = blind();
  paper.originalResults = [
    {
      text: "原始记录",
      question: { images: ["photo"], answer: "沉降量测量误差减半" },
    },
  ];
  const photo = file("photo", "截图.png", "测量图示");
  const packet = {
    ...file("link", "习题.bspot", "编辑后已无此题"),
    packet: { text: stem },
  };
  const key = file("k", "讲义.txt", "例题答案：沉降量测量误差减半");
  course(photo, paper, packet, key);
  assert(photo.overlap && packet.overlap && key.overlap && paper.blindUnsafe);
});
