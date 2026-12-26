import { region } from "../src/region.js";
import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";
const dir = "work/intake/proof/";
for (let n of readdirSync(dir).filter(
  (n) => n.endsWith(".png") && /样卷二|习题2027/.test(n),
)) {
  let result = await region(
    "data:image/png;base64," + readFileSync(dir + n).toString("base64"),
  );
  if (n.includes("样卷二")) {
    let baseline = readFileSync(dir + n.replace(".png", ".txt"), "utf8");
    for (let [k, s] of [
      ["Windows", baseline],
      ["PP-OCRv4", result.text],
    ]) {
      console.log(k, s.slice(0, 100));
    }
    assert.match(result.text, /多个正规文法/);
  } else
    console.log(
      "page OCR",
      result.text.length,
      "grid rows",
      result.grid.length,
    );
}
