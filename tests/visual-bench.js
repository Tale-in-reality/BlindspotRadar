import fs from "node:fs";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { region } from "../src/region.js";
import { diagram } from "../src/diagram.js";
import { formats, sameVisual } from "../src/visual-check.js";

if (!process.argv[2]) throw Error("请指定本地样本 JSON 清单");
const samples = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
fs.mkdirSync("work", { recursive: true });
const summary = {};
const folder = fs.mkdtempSync("work/vision-");
console.log(folder);
for (const [i, s] of samples.entries()) {
  const { file, task, box, expected } = s;
  if (!Object.hasOwn(formats, task)) throw Error("类型错误");
  const im = await loadImage(fs.readFileSync(file));
  const [x, y, w, h] = box || [0, 0, im.width, im.height];
  if (x < 0 || y < 0 || w < 1 || h < 1 || x + w > im.width || y + h > im.height)
    throw Error("选区越界");
  const scale = Math.min(1, 1100 / Math.max(w, h), Math.sqrt(440000 / (w * h)));
  const cv = createCanvas(Math.ceil(w * scale), Math.ceil(h * scale));
  cv.getContext("2d").drawImage(im, x, y, w, h, 0, 0, cv.width, cv.height);
  const png = cv.toDataURL("image/png");
  const out = { ...s, width: cv.width, height: cv.height, review: true };
  for (const [name, fn] of [
    ["ocr", region],
    ["vision", diagram],
  ]) {
    const start = Date.now();
    try {
      out[name] = await fn(
        png,
        name === "vision" && task === "graph" && s.alphabet === "ab"
          ? "binaryGraph"
          : task,
      );
    } catch (e) {
      out[name] = { issues: [e.message] };
    }
    out[name].ms = Date.now() - start;
  }
  if (expected) {
    out.match =
      !out.vision.issues.length && sameVisual(task, out.vision.data, expected);
  }
  const stat = (summary[task] ??= {
    total: 0,
    marked: 0,
    correct: 0,
    errors: [],
    flagged: [],
    ocrMs: 0,
    visionMs: 0,
  });
  stat.total++;
  stat.ocrMs += out.ocr.ms;
  stat.visionMs += out.vision.ms;
  if (out.vision.issues.length) stat.flagged.push(i);
  if (expected) {
    stat.marked++;
    if (out.match) stat.correct++;
    else stat.errors.push(i);
  }
  fs.writeFileSync(folder + "/" + i + ".json", JSON.stringify(out, null, 2));
  console.log(
    i,
    task,
    out.ocr.text?.length,
    out.vision.model,
    out.vision.ms,
    out.vision.issues,
    out.match ?? "未标注",
  );
}
fs.writeFileSync(folder + "/summary.json", JSON.stringify(summary, null, 2));
console.log(summary);
