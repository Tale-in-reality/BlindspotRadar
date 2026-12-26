import { PDFDocument } from "pdf-lib";
import { Document, Packer, Paragraph } from "docx";
import pptxgen from "pptxgenjs";
import { writeFileSync } from "node:fs";
export async function fixtures() {
  const pdf = await PDFDocument.create();
  pdf
    .addPage()
    .drawText(
      "Chapter 2 - Memory and storage capacity. One byte is eight bits.",
    );
  pdf.addPage();
  const word = new Document({
    sections: [
      {
        children: ["第4章 浮点数运算", "浮点数由符号位、阶码、尾数组成。"].map(
          (text) => new Paragraph(text),
        ),
      },
    ],
  });
  let ppt = new pptxgen();
  for (let [title, body] of [
    [
      "第3章 Cache 直接映射",
      "重点：Cache 是位于主存和处理器之间的高速缓冲存储器。直接映射时主存地址由标记、行索引、块内偏移组成。",
    ],
    ["第5章 其他内容", "本章介绍处理器的执行过程。"],
  ]) {
    let slide = ppt.addSlide();
    slide.addText(title, {
      x: 0.65,
      y: 0.75,
      w: 9,
      h: 0.8,
      fontSize: 30,
      color: "155342",
    });
    slide.addText(body, { x: 0.65, y: 2, w: 8, h: 2, fontSize: 20 });
  }
  return {
    "课程课件.pptx": Buffer.from(await ppt.write({ outputType: "nodebuffer" })),
    "复习资料.docx": await Packer.toBuffer(word),
    "教材.pdf": Buffer.from(await pdf.save()),
  };
}
if (process.argv[1]?.endsWith("samples.js"))
  for (let [name, buf] of Object.entries(await fixtures()))
    writeFileSync("examples/" + name, buf);
