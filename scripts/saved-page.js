import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { bspotBlocks } from "../src/intake.js";

// Replay a Chrome complete-page export without executing any saved page code.
const root = path.resolve(process.argv[2] || "");
if (!/\.html?$/i.test(root)) throw Error("请提供 Chrome 保存的完整网页 .html");
const dir = root.replace(/\.html?$/i, "_files");
const files = fs.readdirSync(dir);
const read = (f) => {
  if (!fs.lstatSync(f).isFile() || fs.statSync(f).size > 32e6)
    throw Error("网页资源无效或过大");
  return fs.readFileSync(f);
};
const inner = files
  .filter((n) => /\.html?$/i.test(n))
  .map((n) => path.join(dir, n))
  .filter((f) => read(f).includes("slides-list"));
if (inner.length > 1) throw Error("存在多个课件，请单独保存");
const html = read(inner[0] || root).toString("utf8");
const platform =
  inner.length || html.includes("slides-list") ? "雨课堂" : "学习通";
const browser = await chromium.launch({ channel: "msedge" });
try {
  const page = await browser.newPage({ serviceWorkers: "block" });
  await page.route("**/*", async (route) => {
    const req = route.request(),
      u = new URL(req.url());
    if (
      u.href === "https://snapshot.invalid/index.html" &&
      req.resourceType() === "document"
    )
      return route.fulfill({
        body: html,
        contentType: "text/html; charset=utf-8",
        headers: {
          "Content-Security-Policy":
            "default-src 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; base-uri 'none'; form-action 'none'",
        },
      });
    const name = decodeURIComponent(u.pathname.split("/").pop());
    if (
      u.origin !== "https://snapshot.invalid" ||
      !files.includes(name) ||
      !/\.(css|jpe?g|webp|png|gif)$/i.test(name)
    )
      return route.abort();
    return route.fulfill({
      body: read(path.join(dir, name)),
      contentType: /\.css$/i.test(name)
        ? "text/css"
        : "image/" + name.split(".").pop().replace(/^jpg$/, "jpeg"),
    });
  });

  await page.goto("https://snapshot.invalid/index.html");
  await page.evaluate(async () => {
    const imgs = [
      ...document.querySelectorAll(".questionLi img,.slide-item img"),
    ];
    for (const im of imgs) im.loading = "eager";
    await Promise.allSettled(imgs.map((im) => im.decode()));
  });
  const d = await page.evaluate(
    "(()=>{" +
      fs.readFileSync("extension/collect.js", "utf8") +
      "\nreturn visibleMaterial(" +
      JSON.stringify(platform) +
      ")})()",
  );
  const questions = bspotBlocks(d.text).length;
  console.log({
    platform,
    questions,
    images: d.images.length,
    missing: d.missing,
    linked: d.layout?.groups.length,
  });
  if (d.blocked || !questions || !d.layout || d.missing)
    throw Error(d.blocked || "题图不完整，滚动加载后重新保存完整网页");
  const packet = {
    format: "blindspotradar.bspot",
    version: 2,
    platform,
    title:
      platform === "雨课堂"
        ? d.text.includes("课堂习题")
          ? "雨课堂习题"
          : "雨课堂课件"
        : "学习通作业",
    seq: 1,
    collectedAt: new Date().toISOString(),
    url: "",
    questions,
    text: d.text,
    layout: d.layout,
    images: d.images,
    missing: d.missing,
    missingItems: d.missingItems,
  };
  fs.writeFileSync(root + ".bspot", JSON.stringify(packet), { flag: "wx" });
} finally {
  await browser.close();
}
