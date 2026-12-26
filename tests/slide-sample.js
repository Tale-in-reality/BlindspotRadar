import { PDFDocument, degrees } from "pdf-lib";
export async function numberedSlides(rotated = false) {
  const pdf = await PDFDocument.create();
  for (let i = 0; i < 2; i++) {
    const p = pdf.addPage([481, 359]);
    if (rotated) p.setRotation(degrees(90));
    for (let j = 0; j < 4; j++) {
      const n = i * 4 + j + 1;
      if (n < 8)
        p.drawText("Lesson " + n, {
          x: 30 + (j % 2) * 240,
          y: 290 - Math.floor(j / 2) * 180,
          size: 20,
        });
    }
  }
  return Buffer.from(await pdf.save());
}
