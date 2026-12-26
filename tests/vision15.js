import { diagram } from "../src/diagram.js";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import fs from "node:fs";
const dir = "work/intake/proof";
const file = fs
  .readdirSync(dir)
  .find((x) => x.includes("引论") && x.endsWith("png"));
const img = await loadImage(dir + "/" + file);
let scale = Math.min(1, 1100 / Math.max(img.width, img.height));
const cv = createCanvas(
  Math.ceil(img.width * scale),
  Math.ceil(img.height * scale),
);
cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
const result = await diagram(cv.toDataURL(), "tree");
fs.writeFileSync("work/vision-result.json", JSON.stringify(result, null, 2));
console.log(result.model, result.text.slice(0, 360));
