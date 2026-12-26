import { activeSlides } from "./legacy-slides.js";
import JSZip from "jszip";
import { XMLParser } from "fast-xml-parser";
import CFB from "cfb";
import WordExtractor from "word-extractor";
import { extname, posix } from "node:path";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

async function orderedSlides(zip, entries) {
  const xml = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "",
    processEntities: false,
  });
  const manifest = zip.file("ppt/presentation.xml"),
    rels = zip.file("ppt/_rels/presentation.xml.rels");
  if (!manifest || !rels) throw Error("缺少幻灯片目录，请检查原件");
  const read = async (f) => xml.parse(await f.async("string"));
  const ids = (await read(manifest))["p:presentation"]?.["p:sldIdLst"]?.[
    "p:sldId"
  ];
  const links = (await read(rels)).Relationships?.Relationship;
  const parts = new Map(
    [links]
      .flat()
      .filter((x) => x?.Type?.endsWith("/slide"))
      .map((x) => [
        x.Id,
        posix.normalize(
          x.Target.startsWith("/") ? x.Target.slice(1) : "ppt/" + x.Target,
        ),
      ]),
  );
  const indexes = new Map(entries.map((f, i) => [f.name, i + 1]));
  const order = [ids].flat().map((x) => indexes.get(parts.get(x?.["r:id"])));
  if (
    !order.length ||
    order.some((i) => !i) ||
    new Set(order).size !== order.length
  )
    throw Error("幻灯片目录顺序异常，请核对原件");
  return order;
}

const decoder = new XMLParser({
  preserveOrder: true,
  trimValues: false,
  parseTagValue: false,
  processEntities: false,
});
function paragraphs(xml, tag) {
  if (/<!DOCTYPE/i.test(xml)) throw Error("不支持包含自定义实体的文档");
  let out = [],
    line = "";
  function visit(nodes, level = 0) {
    if (level > 120) throw Error("文档层级异常");
    for (let item of nodes) {
      const key = Object.keys(item)[0],
        data = item[key];
      if (key === tag + ":t")
        line += data.map((e) => e["#text"] ?? "").join("");
      else if (key.endsWith(":br")) line += "\n";
      else if (Array.isArray(data)) visit(data, level + 1);
      if (key === tag + ":p" && line.trim()) {
        out.push(
          line
            .trim()
            .replaceAll("&lt;", "<")
            .replaceAll("&gt;", ">")
            .replaceAll("&amp;", "&"),
        );
        line = "";
      }
    }
  }
  visit(decoder.parse(xml));
  return out;
}
// Binary PowerPoint records: SlideListWithText stores outline text separately from drawing shapes.
function legacyPpt(buf, warnings) {
  const storage = CFB.read(buf, {type:"buffer"});
  const stream = CFB.find(
    storage,
    "PowerPoint Document",
  );
  if (!stream) throw Error("未找到 PowerPoint 数据流");
  const b = Buffer.from(stream.content),
    slides = [],
    outline = [];
  try {
    const pages = activeSlides(storage, b);
    if (pages) {
      const empty = pages.filter(p => !p.text).length;
      if (empty) warnings.push(empty + " 张幻灯片无可读文字，请核对原件");
      warnings.push("按旧 PPT 当前放映列表定位，图形与公式请核对原件");
      return pages;
    }
  } catch (error) {
    warnings.push("无法核准旧 PPT 页序：" + error.message);
  }
  function walk(start, end, lines, depth = 0, main = false) {
    if (depth > 70) throw Error("PPT 容器过深");
    for (let i = start; i + 8 <= end;) {
      let flags = b.readUInt16LE(i),
        type = b.readUInt16LE(i + 2),
        p = i + 8,
        q = p + b.readUInt32LE(i + 4);
      if (q > end) break;
      if (type === 1011 && main) {
        lines = [];
        outline.push(lines);
      }
      if ((flags & 15) === 15) {
        let dest = lines;
        if (type === 1006) {
          dest = [];
          slides.push(dest);
        }
        walk(p, q, dest, depth + 1, type === 4080 && flags >> 4 === 0);
      } else if (lines && (type === 4000 || type === 4008))
        lines.push(b.toString(type === 4000 ? "utf16le" : "latin1", p, q));
      i = q;
    }
  }
  walk(0, b.length, null);
  let ordered = outline.some((a) => a.length) ? outline : slides;
  warnings.push("旧 PPT 页序未核准，仅显示文本段；建议另存 PPTX 核对");
  return ordered.map((a,i)=>({loc:"文本段 "+(i+1),text:a.join("\n").trim()})).filter(p=>p.text);
}
export async function parse(name, b) {
  const ext = extname(name).toLowerCase(),
    results = [],
    warnings = [];
  function add(loc, text) {
    text = text
      .replace(/\r\n?/g, "\n")
      .replace(/[\x00-\x08\x0b-\x1f]/g, "")
      .trim();
    if (!text) warnings.push(loc + " 无可读文字（可能为扫描页或图片）");
    else results.push({ loc, text });
  }
  let slideOrder;
  if (ext === ".pdf") {
    let pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    let root = pathToFileURL(resolve("node_modules/pdfjs-dist")).href;
    let task = pdfjs.getDocument({
      data: new Uint8Array(b),
      cMapUrl: root + "/cmaps/",
      cMapPacked: true,
      standardFontDataUrl: root + "/standard_fonts/",
      isEvalSupported: false,
      verbosity: 0,
    });
    try {
      let doc = await task.promise;
      if (doc.numPages > 1200) throw Error("请拆分超过 1200 页的 PDF");
      for (let i = 1; i <= doc.numPages; i++) {
        let loc = "第 " + i + " 页";
        try {
          let page = await doc.getPage(i),
            { items } = await page.getTextContent();
          add(
            loc,
            items.map((t) => (t.str || "") + (t.hasEOL ? "\n" : " ")).join(""),
          );
          page.cleanup();
        } catch {
          warnings.push(loc + " 解析失败");
        }
      }
    } finally {
      await task.destroy();
    }
  } else if (ext === ".pptx" || ext === ".docx") {
    const zip = await JSZip.loadAsync(b);
    let entries = Object.values(zip.files)
      .filter((f) =>
        ext === ".docx"
          ? f.name === "word/document.xml"
          : /^ppt\/slides\/slide\d+\.xml$/.test(f.name),
      )
      .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
    if (
      !entries.length ||
      entries.length > 2000 ||
      entries.reduce((n, f) => n + f._data.uncompressedSize, 0) > 60e6
    )
      throw Error("文档结构异常或解压内容过大");
    if (ext === ".pptx") {
      slideOrder = await orderedSlides(zip, entries);
      entries = slideOrder.map((i) => entries[i - 1]);
    }
    for (let [i, f] of entries.entries()) {
      const loc = ext === ".docx" ? "正文" : "幻灯片 " + (i + 1);
      try {
        let lines = paragraphs(
          await f.async("string"),
          ext === ".docx" ? "w" : "a",
        );
        if (ext === ".docx" && lines.length)
          lines.forEach((line, j) => add("非空段落 " + (j + 1), line));
        else add(loc, lines.join("\n"));
      } catch {
        warnings.push(loc + " 无法读取，请检查原文");
      }
    }
  } else if (ext === ".doc") {
    let doc = await new WordExtractor().extract(b);
    doc
      .getBody()
      .split(/\n+/)
      .forEach((s, i) => {
        if (s.trim()) add("段落 " + (i + 1), s);
      });
  } else if (ext === ".ppt") {
    results.push(...legacyPpt(b,warnings));
  } else if ([".txt", ".md"].includes(ext)) {
    let text = new TextDecoder("utf-8", { fatal: true }).decode(b);
    text.split(/\n\s*\n/).forEach((s, i) => add("段 " + (i + 1), s));
  } else throw Error("不支持此格式");
  if (!results.length)
    throw Error(warnings.slice(0, 3).join("；") || "未提取到正文");
  if (results.reduce((n, x) => n + x.text.length, 0) > 3000000)
    throw Error("文本过长，请分章上传");
  return { results, warnings, slideOrder };
}
