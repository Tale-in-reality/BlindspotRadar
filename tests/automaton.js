import { createCanvas } from "@napi-rs/canvas";
import assert from "node:assert/strict";
import { diagram } from "../src/diagram.js";
import { sameVisual } from "../src/visual-check.js";

function sample(reverse) {
  const canvas = createCanvas(700, 220);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, 700, 220);
  ctx.fillStyle = "black";
  ctx.lineWidth = 2;
  ctx.font = "36px Times New Roman";
  ctx.textAlign = "center";
  for (const [x, id] of [
    [200, "0"],
    [500, "2"],
  ]) {
    for (const r of [40, ...(id === "2" ? [47] : [])]) {
      ctx.beginPath();
      ctx.arc(x, 120, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillText(id, x, 132);
  }
  function arrow(a, b) {
    ctx.beginPath();
    ctx.moveTo(a, 120);
    ctx.lineTo(b, 120);
    ctx.stroke();
    const base = b - 20 * Math.sign(b - a);
    ctx.beginPath();
    ctx.moveTo(b, 120);
    ctx.lineTo(base, 110);
    ctx.lineTo(base, 130);
    ctx.fill();
  }
  arrow(20, 160);
  if (reverse) arrow(453, 240);
  else arrow(240, 453);
  ctx.fillText(reverse ? "b" : "a", 350, 94);
  return canvas.toDataURL();
}
for (const reverse of [false, true]) {
  const result = await diagram(sample(reverse), "binaryGraph");
  const expected = {
    nodes: ["0", "2"],
    initial: "0",
    final: ["2"],
    edges: [
      reverse
        ? { from: "2", to: "0", label: "b" }
        : { from: "0", to: "2", label: "a" },
    ],
  };
  assert.ok(sameVisual("graph", result.data, expected), result.text);
  assert.equal(result.review, true);
}
await assert.rejects(
  diagram(createCanvas(256, 256).toDataURL(), "binaryGraph"),
  /无法分离/,
);
console.log("PASS 自动机正反箭头、双圈、标签及空白降级");
