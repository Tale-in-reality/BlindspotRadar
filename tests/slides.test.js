import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { numberedSlides } from "./slide-sample.js";
import { ingest, splitPdf } from "../src/intake.js";
const conf = { rows: 2, cols: 2, first: 1, last: 2, order: "row" };
for (const [rotation, order, expected] of [
  [false, "row", "1234567"],
  [false, "column", "1324576"],
  [true, "row", "3142756"],
]) {
  test("双页七格 " + order + " 旋转 " + rotation, async () => {
    fs.mkdirSync("work", { recursive: true });
    const dir = fs.mkdtempSync("work/slides-");
    fs.mkdirSync(dir + "/files");
    const c = { files: [] },
      buffer = await numberedSlides(rotation);
    await ingest(dir, c, [{ name: "打印课件.pdf", arrayBuffer: () => buffer }]);
    const f = c.files[0],
      settings = { ...conf, order };
    const preview = await splitPdf(dir, f, settings, true);
    assert.equal(preview.length, 8);
    assert.equal(f.results.length, 2);
    const keep = preview
      .filter((r) => !r.blank)
      .map((r) => r.page + "-" + r.cell);
    assert.equal(keep.length, 7);
    await assert.rejects(
      splitPdf(dir, f, { ...settings, keep: ["1-1", "1-1"] }, false),
    );
    await assert.rejects(splitPdf(dir, { ...f, hold: true }, settings, true));
    await splitPdf(dir, f, { ...settings, keep }, false);
    assert.equal(f.results.map((x) => x.text.at(-1)).join(""), expected);
    assert.deepEqual(
      f.results.map((x) => x.page + "-" + x.cell),
      keep,
    );
    assert(f.results.every((x) => x.box.every((v) => v >= 0 && v <= 1)));
    assert.deepEqual(fs.readFileSync(dir + "/files/" + f.id), buffer);
    assert.equal(f.originalResults.length, 2);
    await assert.rejects(splitPdf(dir, f, { ...settings, keep }, false));
  });
}
