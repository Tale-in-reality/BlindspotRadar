import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse } from "../src/parse.js";
test("Office binary DOC and PPT conversions preserve Chinese text", async () => {
  for (const [file, re] of [
    ["旧版教材.doc", /浮点数运算/],
    ["旧版课件.ppt", /直接映射/],
  ]) {
    const { results } = await parse(file, readFileSync("examples/" + file));
    assert.match(results[0].text, re);
    assert.equal(results.length, 2);
  }
});
