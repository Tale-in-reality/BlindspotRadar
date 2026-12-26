import test from "node:test";
import assert from "node:assert/strict";
import { chapters } from "../src/scope.js";
import { ingest, rebuild, getMedia } from "../src/intake.js";
import {
  Document,
  Table,
  TableRow,
  TableCell,
  Paragraph,
  Packer,
  ImageRun,
} from "docx";
import { createCanvas } from "@napi-rs/canvas";
import fs from "node:fs";
import JSZip from "jszip";
fs.mkdirSync("work", { recursive: true });
const dir = fs.mkdtempSync("work/mixed-");
fs.mkdirSync(dir + "/files");
const course = () => ({ files: [], scope: "第1～6章", lessons: {} });
const upload = (name, b) => ({ name, arrayBuffer: () => b });
test("CHAPTER、Lecture、中文、文件编号、拆章", () => {
  const pages = chapters(
    [
      "CHAPTER10（Code Generation）.ppt",
      "Chapter 4-a.ppt",
      "Ch. 3.ppt",
      "03 词法分析.pdf",
      "教材.txt",
      "第十章.ppt",
    ].map((name, id) => ({
      name,
      id,
      results: [{ text: id === 4 ? "Lecture 05" : "标题内容", loc: "1" }],
    })),
    "",
  );
  assert.deepEqual(
    pages.map((p) => p.ch),
    [10, 4, 3, 3, 5, 10],
  );
});
test("Word retains native table and embedded PNG", async () => {
  const image = createCanvas(120, 60).toBuffer("image/png");
  const d = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            children: [
              new ImageRun({
                data: image,
                type: "png",
                transformation: { width: 120, height: 60 },
              }),
            ],
          }),
          new Table({
            rows: [
              new TableRow({
                children: ["文法", "自动机"].map(
                  (s) => new TableCell({ children: [new Paragraph(s)] }),
                ),
              }),
            ],
          }),
        ],
      },
    ],
  });
  const c = course();
  await ingest(dir, c, [upload("教材.docx", await Packer.toBuffer(d))]);
  const f = c.files[0],
    meta = await getMedia(dir, f, 1, "meta");
  assert.equal(meta.tables[0].grid[0][1], "自动机");
  assert.equal(meta.media, undefined);
  assert.ok((await getMedia(dir, f, 1, "embedded")).length);
});
test("ZIP never uses member path as destination; temp, dedup and holdout", async () => {
  const pack = new JSZip();
  pack
    .file("../test.txt", "第3章 词法分析\n重要内容")
    .file("~$tmp.ppt", "sample");
  const c = course();
  await ingest(dir, c, [
    upload("test.zip", await pack.generateAsync({ type: "nodebuffer" })),
    upload("test.txt", Buffer.from("第3章 词法分析\n重要内容")),
  ]);
  rebuild(c);
  assert.equal(c.skipped, 1);
  assert.equal(c.files[1].duplicate, true);
  assert.equal(c.pages.length, 1);
  c.files[0].hold = true;
  rebuild(c);
  assert.equal(c.pages.length, 0);
  assert.equal(fs.existsSync(dir + "/media/test.txt"), false);
});
test("near duplicate identified, unrelated text excluded", async () => {
  const c = course(),
    text = "计算机 编译原理 课件 推导 上下文 文法 递归 语法树 符号表 描述";
  await ingest(dir, c, [
    upload("Chapter2.txt", Buffer.from(text)),
    upload("第3章.txt", Buffer.from(text + " 重点")),
  ]);
  c.files[0].main = true;
  rebuild(c);
  assert.equal(c.files[1].match.name, "Chapter2.txt");
  assert.equal(c.files[1].similar, "Chapter2.txt");
});
test("long screenshot in WebP is read through last segment", async () => {
  const canvas = createCanvas(800, 3800),
    ctx = canvas.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, 800, 3800);
  ctx.fillStyle = "black";
  ctx.font = "60px Arial";
  ctx.fillText("Chapter 1 TEST", 20, 100);
  ctx.fillText("Chapter 8 END", 20, 3680);
  const c = course();
  await ingest(dir, c, [upload("长截图.webp", canvas.toBuffer("image/webp"))]);
  assert.match(c.files[0].results[0].text, /TEST/i);
  assert.match(c.files[0].results[0].text, /END/i);
});
