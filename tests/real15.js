import { ingest, rebuild, getMedia } from "../src/intake.js";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
const base = process.argv[2],
  dir = "work/real15";
fs.mkdirSync(dir + "/files", { recursive: true });
const paths = fs
  .readdirSync(base, { recursive: true })
  .filter((f) => fs.statSync(path.join(base, f)).isFile())
  .sort((a, b) => Number(a.endsWith(".zip")) - Number(b.endsWith(".zip")));
const c = { files: [], scope: "第1～4章" };
for (let i = 0; i < paths.length; i += 20)
  await ingest(
    dir,
    c,
    paths
      .slice(i, i + 20)
      .map((name) => ({
        name,
        arrayBuffer: () => fs.readFileSync(path.join(base, name)),
      })),
  );
rebuild(c);
let data = c.files.filter((f) => !f.duplicate);
const report = data.map(({ results, ...rest }) => ({
  ...rest,
  n: results.length,
  chars: results.reduce((n, x) => n + x.text.length, 0),
}));
fs.writeFileSync(dir + "/report.json", JSON.stringify(report, null, 2));
console.log(
  "inputs",
  paths.length,
  "archives",
  c.archives,
  "skips",
  c.skipped,
  "dupes",
  c.files.length - data.length,
  "unique",
  data.length,
  "failed",
  data.filter((x) => x.failed).map((x) => [x.name, x.warnings]),
);
for (let [k, group] of Map.groupBy(data, (r) => r.kind))
  console.log(
    k,
    group.length,
    ...["ocr", "tables", "images"].map((key) =>
      group.reduce((sum, x) => sum + (x[key] || 0), 0),
    ),
  );
let ppt = data.filter((f) => f.kind === "ppt"),
  pages = c.pages.filter((p) => ppt.some((f) => p.file === f.id));
console.log(
  "ppt",
  pages.length,
  "unknown",
  pages.filter((p) => p.ch === null).length,
);
for (let f of data.filter((f) => /样卷.及答案\.pdf/.test(f.name)))
  console.log(
    f.name,
    f.results.filter((r) => r.text.length).length,
    f.results[0].text.slice(0, 85),
  );
let pdf = data.find((f) => f.name === "期末习题2027.pdf");
if (pdf) {
  const tables = await getMedia(dir, pdf, 5, "tables");
  console.log("table", tables.length, tables[0]?.slice(0, 3));
  for (let f of [
    pdf,
    ppt[0],
    data.find((f) => f.kind === "pptx" && f.tables),
  ]) {
    let result = await getMedia(dir, f, f === pdf ? 5 : 1, "render");
    assert.ok(result.length > 1000);
    console.log(f.name, result.length);
  }
}
