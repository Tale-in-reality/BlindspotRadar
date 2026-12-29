import { studyRedactions } from "./study-privacy.js";
import { checkLayout, indexPacket, questionRecord, studyText } from "./assignment.js";
import { teachingLesson, matches, questionKey } from "./questions.js";
import fs from "node:fs";
import os from "node:os";
import { join, resolve, extname } from "node:path";
import { createHash } from "node:crypto";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { parse } from "./parse.js";
import { chapters } from "./scope.js";
import { guide } from "./learn.js";
import { practiceMethod } from "./questions.js";
import { roleOf, revision } from "./topics.js";
import { indexPapers } from "./papers.js";
import { applyHoldout } from "./holdout.js";
import { studyCopy } from "./homework.js";
import { extractLab } from "./labs.js";
const exec = promisify(execFile);
const ext = (name) => extname(name).slice(1).toLowerCase();
const digest = (b) => createHash("sha256").update(b).digest("hex");
// Node 24.3 on this Windows setup silently leaves files behind for rmSync(recursive),
// so delete entries explicitly.
function removeTree(target) {
  let st;
  try {
    st = fs.lstatSync(target);
  } catch {
    return;
  }
  if (st.isDirectory()) {
    for (const name of fs.readdirSync(target))
      removeTree(join(target, name));
    try {
      fs.rmdirSync(target);
    } catch {}
  } else {
    try {
      fs.unlinkSync(target);
    } catch {}
  }
}
const BSPOT = {
  bytes: 30 * 1024 * 1024,
  text: 500000,
  images: 50,
  imageBytes: 8 * 1024 * 1024,
  title: 180,
  maxMissingItems: 100,
  maxMissingItemLength: 300,
};
// Match explicit labels, not free-standing numbers or words such as “学号字段”.
const identityKey = "(?:姓名|学号|账号|帐号|用户名|用户ID|登录名|工号|手机号|手机|电话|邮箱|email|student[ _-]?id|user[ _-]?id|username|login)";
const secretKey = "(?:cookie|session(?:id)?|token|ticket|signature|authorization|password|passwd)";
const identity = new RegExp(identityKey + "(?:\\s*[:：]\\s*|\\s+)[A-Za-z0-9_\\-@.\\u4e00-\\u9fff·]{1,40}", "gi");
const credential = new RegExp(secretKey + "\\s*[:=：]\\s*(?:(?:Bearer|Basic|Digest|Token)\\s+)?[^\\s,;，；]+", "gi");
const isolatedLabel = new RegExp("^(" + identityKey + "|" + secretKey + ")\\s*[:=：]?\\s*$", "i");
const sensitive = new RegExp("(?:" + identityKey + "|"+ secretKey + ")\\s*[:=：]|" + identityKey + "\\s+[A-Za-z0-9_\\-@.\\u4e00-\\u9fff·]", "i");
function hasSensitive(value) {
  return sensitive.test(String(value || ""));
}
function cleanTitle(raw) {
  const source = String(raw || "").trim();
  const text = source.replace(credential, "").replace(identity, "")
    .replace(/^[\s\-–—|·:：]+|[\s\-–—|·:：]+$/g, "").trim();
  const safe = hasSensitive(text) ? "" : text;
  return { text: safe, removed: safe !== source ? 1 : 0 };
}
function sanitizeBody(raw) {
  const lines = String(raw || "").replace(/\r\n?/g, "\n").split("\n");
  const out = [];
  let removed = 0, mixed = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const label = isolatedLabel.exec(line);
    if (label) {
      const next = (lines[i + 1] || "").trim();
      const key = label[1];
      const valid = /^(?:姓名)$/i.test(key)
        ? /^[\u4e00-\u9fff·]{1,4}$/.test(next)
        : /^(?:学号|工号|student[ _-]?id)$/i.test(key)
          ? /^[A-Za-z0-9_-]{2,40}$/.test(next)
          : /^[A-Za-z0-9_@.+/-]{1,80}$/.test(next);
      // Never cross a blank line or consume an ambiguous following question.
      if (!valid) mixed = true;
      else { removed++; i++; }
      continue;
    }
    const stripped = line.replace(credential, "").replace(identity, "");
    if (stripped !== line || hasSensitive(line)) {
      if (stripped.replace(/[\s\-–—|·:：,，;；()（）\[\]【】]+/g, "")) mixed = true;
      else removed++;
      continue;
    }
    out.push(line);
  }
  return { text: out.join("\n").replace(/\n{3,}/g, "\n\n").trim(), removed, mixed };
}
function cleanUrl(value) {
  if (typeof value !== "string" || !value.trim() || value.length > 600) return "";
  try {
    const u = new URL(value);
    if (!/^https?:$/.test(u.protocol)) return "";
    if (u.pathname === "/") return u.origin;
    const path = u.pathname.replace(/;[^/]*/g, "");
    const decoded = decodeURIComponent(path);
    if (/(?:^|\/)(?:token|ticket|cookie|session(?:id)?|signature|sign|auth(?:orization)?|password|passwd|access_token|api_key)(?:[=:\/]|$)/i.test(decoded) || hasSensitive(decoded)) return u.origin;
    return (u.origin + path).slice(0, 500);
  } catch {
    return "";
  }
}
function sanitizeBspotNote(note) {
  return hasSensitive(note) ? "（已清理敏感信息）" : note.trim();
}
function normalizeCollectedAt(value) {
  if (typeof value !== "string") throw Error("采集包采集时间无效");
  const m =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|[+-]\d{2}:\d{2})$/.exec(
      value,
    );
  if (!m) throw Error("采集包采集时间无效");
  const y = Number(m[1]),
    mo = Number(m[2]),
    d = Number(m[3]);
  const h = Number(m[4]),
    mi = Number(m[5]),
    s = Number(m[6]);
  if (y < 1000 || y > 9999 || mo < 1 || mo > 12)
    throw Error("采集包采集时间无效");
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const days = [
    31,
    leap ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ];
  if (d < 1 || d > days[mo - 1] || h > 23 || mi > 59 || s > 59)
    throw Error("采集包采集时间无效");
  let offset = 0;
  if (m[8] !== "Z") {
    const oh = Number(m[8].slice(1, 3)),
      om = Number(m[8].slice(4, 6));
    if (oh > 14 || om > 59 || (oh === 14 && om !== 0))
      throw Error("采集包采集时间无效");
    offset = (m[8][0] === "+" ? 1 : -1) * (oh * 60 + om);
  }
  const ms = m[7] ? Number(m[7].padEnd(3, "0")) : 0;
  const date = new Date(Date.UTC(y, mo - 1, d, h, mi, s, ms) - offset * 60000);
  if (
    !Number.isFinite(date.getTime()) ||
    date.getUTCFullYear() < 1000 ||
    date.getUTCFullYear() > 9999
  )
    throw Error("采集包采集时间无效");
  return date.toISOString();
}
const BASE64_RE = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
export function bspotBlocks(text) {
  return String(text)
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .map((s) => s.trim())
    .filter(Boolean);
}
function decodeImageData(url, i) {
  if (typeof url !== "string")
    throw Error("第 " + (i + 1) + " 张图片字段无效");
  const m = /^data:image\/(png|jpeg|jpg|webp);base64,([\s\S]*)$/i.exec(url);
  if (!m)
    throw Error("第 " + (i + 1) + " 张图片不是受支持的 PNG/JPEG/WebP 数据");
  const data = m[2];
  if (
    !data ||
    data.length % 4 !== 0 ||
    !BASE64_RE.test(data) ||
    data.length > BSPOT.imageBytes * 2
  )
    throw Error("第 " + (i + 1) + " 张图片 Base64 编码无效");
  let buffer;
  try {
    buffer = Buffer.from(data, "base64");
  } catch {
    throw Error("第 " + (i + 1) + " 张图片 Base64 编码无效");
  }
  if (buffer.toString("base64") !== data)
    throw Error("第 " + (i + 1) + " 张图片 Base64 编码无效");
  if (!buffer.length || buffer.length > BSPOT.imageBytes)
    throw Error("第 " + (i + 1) + " 张图片为空或超过 8 MB");
  const type = m[1].toLowerCase() === "jpg" ? "jpeg" : m[1].toLowerCase();
  return {
    type,
    ext: type === "jpeg" ? "jpg" : type,
    buffer,
    url: "data:image/" + type + ";base64," + data,
  };
}
function validateImages(images) {
  if (!images.length) return;
  const tmp = fs.mkdtempSync(join(os.tmpdir(), "bspot-"));
  try {
    const manifest = images.map((img, i) => {
      const file = join(tmp, i + "." + img.ext);
      fs.writeFileSync(file, img.buffer);
      return { file, type: img.type, index: i };
    });
    const manifestFile = join(tmp, "manifest.json");
    fs.writeFileSync(manifestFile, JSON.stringify(manifest));
    let stdout;
    try {
      stdout = execFileSync(
        resolve(".venv/Scripts/python.exe"),
        ["-X", "utf8", "src/media.py", manifestFile, "manifest", "validate", tmp],
        { timeout: 180000, maxBuffer: 4e6, windowsHide: true },
      );
    } catch {
      throw Error("图片校验失败，无法解码图片");
    }
    let rows;
    try {
      rows = JSON.parse(String(stdout));
    } catch {
      throw Error("图片校验失败，无法解码图片");
    }
    if (!Array.isArray(rows) || rows.length !== images.length)
      throw Error("图片校验失败，无法解码图片");
    let total = 0;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r || !r.ok) {
        const reason = String(r?.error || "图片无法解码")
          .replace(/[A-Za-z]:[\\/][^\s'"]*/g, "")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 120);
        throw Error("第 " + (i + 1) + " 张图片：" + (reason || "图片无法解码"));
      }
      total += Number(r.pixels) || 0;
      if (total > 80_000_000) throw Error("采集包图片总像素超过上限");
    }
  } finally {
    removeTree(tmp);
  }
}
function cleanPacketUrl(value) {
  return cleanUrl(value);
}
export function parseBspot(b) {
  if (b.length > BSPOT.bytes) throw Error("采集包超过 30 MB");
  let raw;
  try {
    raw = JSON.parse(b.toString("utf8"));
  } catch {
    throw Error("采集包不是有效的 JSON");
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw Error("采集包格式错误");
  const legacy = !("version" in raw);
  if (legacy) {
    for (const k of ["format", "seq", "collectedAt", "questions", "missingItems"]) {
      if (k in raw) throw Error("采集包缺少版本号");
    }
  } else if (raw.version !== 2) {
    throw Error("不支持的采集包版本");
  }
  const isV2 = !legacy;
  let platform, title, seq, collectedAt, url, textRaw, rawImages, missing, missingItems;
  if (isV2) {
    if (raw.format !== "blindspotradar.bspot")
      throw Error("采集包格式标识错误");
    if (!["学习通", "雨课堂"].includes(raw.platform))
      throw Error("采集包平台无效");
    if (typeof raw.title !== "string") throw Error("采集包缺少有效标题");
    if (raw.title.length > BSPOT.title) throw Error("采集包标题过长");
    if (!Number.isSafeInteger(raw.seq) || raw.seq < 1)
      throw Error("采集包序号无效");
    if (typeof raw.collectedAt !== "string")
      throw Error("采集包采集时间无效");
    collectedAt = normalizeCollectedAt(raw.collectedAt);
    if (typeof raw.text !== "string") throw Error("采集包缺少可见文本");
    if (!Array.isArray(raw.images)) throw Error("采集包图片字段无效");
    if (!Number.isSafeInteger(raw.missing) || raw.missing < 0)
      throw Error("采集包缺失数无效");
    if (
      !Array.isArray(raw.missingItems) ||
      raw.missingItems.length > BSPOT.maxMissingItems ||
      raw.missingItems.some(
        (x) => typeof x !== "string" || x.length > BSPOT.maxMissingItemLength,
      )
    )
      throw Error("采集包缺失项无效");
    if (raw.missing !== raw.missingItems.length)
      throw Error("采集包缺失数与缺失项不一致");
    if (!Number.isSafeInteger(raw.questions) || raw.questions < 1)
      throw Error("采集包题数无效");
    if (raw.url !== undefined && typeof raw.url !== "string")
      throw Error("采集包地址字段无效");
    platform = raw.platform;
    title = cleanBspotTitle(raw.title);
    seq = raw.seq;
    url = cleanPacketUrl(raw.url);
    textRaw = raw.text;
    rawImages = raw.images;
    missing = raw.missing;
    missingItems = raw.missingItems.slice();
  } else {
    if (!["学习通", "雨课堂"].includes(raw.platform))
      throw Error("采集包平台无效");
    if (typeof raw.text !== "string") throw Error("采集包缺少可见文本");
    if (raw.title !== undefined && typeof raw.title !== "string")
      throw Error("采集包标题无效");
    if (raw.images !== undefined && !Array.isArray(raw.images))
      throw Error("采集包图片字段无效");
    if (
      raw.missing !== undefined &&
      !(Number.isSafeInteger(raw.missing) && raw.missing >= 0)
    )
      throw Error("采集包缺失数无效");
    if (
      raw.missingItems !== undefined &&
      (!Array.isArray(raw.missingItems) ||
        raw.missingItems.length > BSPOT.maxMissingItems ||
        raw.missingItems.some(
          (x) => typeof x !== "string" || x.length > BSPOT.maxMissingItemLength,
        ))
    )
      throw Error("采集包缺失项无效");
    platform = raw.platform;
    title = cleanBspotTitle(
      String(raw.title || "").slice(0, BSPOT.title),
    );
    seq = 0;
    collectedAt = "";
    url = undefined;
    textRaw = raw.text;
    rawImages = raw.images || [];
    missingItems = (raw.missingItems || [])
      .slice()
      .map((s) => s.slice(0, 200));
    missing = Math.max(Number(raw.missing) || 0, missingItems.length);
  }
  const rawText = textRaw.replace(/\r\n?/g, "\n").trim();
  if (!rawText) throw Error("采集包正文为空");
  if (rawText.length > BSPOT.text) throw Error("采集包正文超过 50 万字");
  if (rawImages.length > BSPOT.images) throw Error("采集包图片超过 50 张");
  const rawBlocks = bspotBlocks(rawText);
  if (!rawBlocks.length) throw Error("采集包正文为空");
  const body = sanitizeBody(rawText);
  if (body.mixed)
    throw Error("采集包正文含疑似个人信息或凭据，请修改后重试");
  const text = body.text;
  const blocks = bspotBlocks(text);
  if (!blocks.length)
    throw Error("采集包正文清理后为空，请修改后重试");
  if (blocks.length !== rawBlocks.length)
    throw Error("采集包正文含个人信息或凭据，清理后题数变化，请修改后重试");
  if (isV2 && raw.questions !== blocks.length)
    throw Error("采集包题数与正文分块不一致");
  missingItems = missingItems.map((s) => sanitizeBspotNote(s));
  const images = rawImages.map((u, i) => decodeImageData(u, i));
  validateImages(images);
  const imageUrls = images.map((img) => img.url);
  if (legacy && raw.layout !== undefined) throw Error("题图关联需要 v2 采集包");
  const layout =
    raw.layout === undefined
      ? null
      : checkLayout(
          raw.layout,
          blocks.length,
          images.length,
          missingItems.length,
        );
  const contentKey = digest(
    Buffer.from(
      JSON.stringify([
        platform,
        title,
        text,
        imageUrls,
        ...(layout ? [layout, missingItems, url] : []),
      ]),
    ),
  );
  const packet = isV2
    ? {
        ...(layout ? { layout } : {}),
        format: "blindspotradar.bspot",
        version: 2,
        platform,
        title,
        seq,
        collectedAt,
        url,
        text,
        images: imageUrls,
        missing,
        missingItems,
        questions: blocks.length,
      }
    : {
        version: 1,
        platform,
        title,
        text,
        images: imageUrls,
        missing,
        missingItems,
        questions: blocks.length,
      };
  const canonicalBytes = Buffer.from(
    JSON.stringify(
      isV2 ? packet : { platform, title, text, images: imageUrls, missing },
    ),
  );
  return {
    packet,
    canonicalBytes,
    blocks,
    images,
    contentKey,
    version: isV2 ? 2 : 1,
  };
}
function safeError(e) {
  let s = String(e?.stderr || e?.message || e || "").trim();
  s = s.split("\n").filter(Boolean).pop() || "读取失败";
  s = s
    .replace(/[A-Za-z]:[\\/][^\s'"]+/g, "")
    .replace(/(?:^|\s)\/[^\s'"]+/g, " ")
    .trim();
  return (s || "读取失败").slice(0, 200);
}
function cleanBspotTitle(title) {
  return cleanTitle(title).text;
}
function bspotSafeTitle(title) {
  return cleanBspotTitle(title) || "采集资料";
}
function canonicalBspotName(packet) {
  const safe = bspotSafeTitle(packet.title)
    .replace(/[\\/:*?"<>|]/g, "_")
    .slice(0, 60);
  return (packet.platform || "采集") + "-" + (safe || "采集资料") + ".bspot";
}
function safeUploadName(name) {
  return (
    bspotSafeTitle(String(name || "采集包.bspot").replace(/\.bspot$/i, ""))
      .replace(/[\\/:*?"<>|]/g, "_")
      .slice(0, 60) + ".bspot"
  );
}
const cache = (dir, id) => resolve(dir, "media", id);
const save = (dest, data) => fs.writeFileSync(dest, JSON.stringify(data));
const read = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const exists = fs.existsSync;
const py = resolve(".venv/Scripts/python.exe");
let chain = Promise.resolve();
// Limit model and PowerPoint work to one job at a time on a student laptop.
function serial(work) {
  const next = chain.then(work);
  chain = next.catch(() => {});
  return next;
}
async function media(file, kind, mode, folder, i = 1) {
  const edition = process.env.RADAR_PORTABLE;
  if (edition && kind === "pdf") {
    const { portablePDF } = await import("./portable-pdf.js");
    return portablePDF(file, mode, folder, i, edition === "full"
      ? img => media(img, "png", "parse", folder) : null);
  }
  if (edition === "lite") {
    if (mode === "office") return { media: [], tables: [] };
    throw Error("轻量版请上传文字版资料；图片识别或 ZIP 导入请使用完整版。");
  }
  const { stdout } = await exec(
    py,
    ["-X", "utf8", "src/media.py", file, kind, mode, folder, String(i)],
    { timeout: 600000, maxBuffer: 64e6, windowsHide: true },
  );
  return JSON.parse(stdout);
}
export async function ingest(dir, c, items) {
  let count = 0,
    bytes = 0;
  const known = new Map(
    c.files.filter((f) => !f.failed && !f.duplicate).map((f) => [f.id, f]),
  );
  const knownContent = new Map(
    c.files
      .filter((f) => !f.failed && !f.duplicate && f.contentKey)
      .map((f) => [f.contentKey, f.id]),
  );
  function ensureFile(tx, dest, data) {
    if (exists(dest)) return;
    fs.writeFileSync(dest, data);
    if (tx) tx.createdFiles.push(dest);
  }
  function ensureDir(tx, dest) {
    if (exists(dest)) return;
    fs.mkdirSync(dest, { recursive: true });
    if (tx) tx.createdDirs.push(dest);
  }
  function rollback(tx) {
    for (const f of tx.createdFiles) removeTree(f);
    for (const d of tx.createdDirs.slice().reverse()) removeTree(d);
  }
  async function stageImage(name, buffer, source, tx, stagedIds) {
    const file = name.split(/[\\/]/).pop();
    const kind = ext(name);
    const id = digest(buffer);
    const origin = resolve(dir, "files", id);
    const folder = cache(dir, id);
    const meta = {
      id,
      name: file,
      path: name,
      source,
      size: buffer.length,
      kind,
      warnings: [],
      results: [],
    };
    if (known.has(id) || stagedIds.has(id)) {
      stagedIds.add(id);
      return { ...meta, duplicate: true, warnings: ["重复文件，已忽略"] };
    }
    stagedIds.add(id);
    ensureFile(tx, origin, buffer);
    ensureDir(tx, folder);
    const index = join(folder, "meta.json");
    let info;
    if (exists(index)) info = read(index);
    else {
      info = await serial(() => media(origin, kind, "parse", folder));
      save(index, info);
      tx.createdFiles.push(index);
    }
    meta.results = info.results.map(({ boxes, ...row }, i) => ({
      ...row,
      page: i + 1,
    }));
    meta.count = info.count;
    meta.warnings = info.warnings || [];
    meta.ocr = meta.results.filter((x) => x.ocr).length;
    meta.low = meta.results.reduce((n, r) => n + (r.uncertain || 0), 0);
    if (meta.ocr)
      meta.warnings.push(
        "PP-OCRv4 识别 " +
          meta.ocr +
          " 页，低置信行 " +
          meta.low +
          "，请校对公式及图表。",
      );
    if (meta.results.reduce((n, v) => n + v.text.length, 0) > 3000000)
      throw Error("正文超长，请分章上传");
    if (meta.results.some((r) => /�|□{2,}/.test(r.text)))
      meta.warnings.push("疑似乱码，请对照原件");
    if (
      meta.ocr &&
      meta.results.some((r) => r.ocr && /[→∅ε{}]|[A-Z]\[/.test(r.text))
    )
      meta.warnings.push("含文法、集合或公式，请重点核对易混字符");
    if (!meta.results.some((r) => r.text.trim()))
      meta.warnings.push("缺少可读文本，请从资料中心手动校对");
    return meta;
  }
  function failedBspotMeta(name, b, source) {
    const safeName = safeUploadName(name.split(/[\\/]/).pop() || "采集包.bspot");
    return {
      id: digest(b),
      name: safeName,
      path: safeName,
      source: ["学习通", "雨课堂"].includes(source) ? source : "本地",
      size: b.length,
      kind: "bspot",
      warnings: [],
      results: [],
    };
  }
  async function addBspot(name, b, source) {
    const tx = { createdFiles: [], createdDirs: [] };
    try {
      const parsed = parseBspot(b);
      const canonicalName = canonicalBspotName(parsed.packet);
      const canonicalId = digest(parsed.canonicalBytes);
      const meta = {
        id: canonicalId,
        name: canonicalName,
        path: canonicalName,
        source: parsed.packet.platform,
        size: parsed.canonicalBytes.length,
        kind: "bspot",
        title: parsed.packet.title,
        packet: parsed.packet,
        warnings: [],
        results: [],
      };
      if (known.has(canonicalId) || knownContent.has(parsed.contentKey)) {
        c.files.push({
          ...meta,
          duplicate: true,
          duplicateOf: knownContent.get(parsed.contentKey) || canonicalId,
          warnings: ["重复采集包，已忽略"],
        });
        return;
      }
      const stagedImages = [];
      const stagedIds = new Set();
      for (let i = 0; i < parsed.images.length; i++) {
        const img = parsed.images[i];
        stagedImages.push(
          await stageImage(
            canonicalName + "-图" + (i + 1) + "." + img.ext,
            img.buffer,
            parsed.packet.platform,
            tx,
            stagedIds,
          ),
        );
      }
      ensureFile(tx, resolve(dir, "files", canonicalId), parsed.canonicalBytes);
      meta.contentKey = parsed.contentKey;
      for (const image of stagedImages) image.packetId = canonicalId;
      meta.results = parsed.blocks.map((text, i) => ({
        ...(parsed.packet.layout
          ? {
              question: {
                ...questionRecord(text, i + 1),
                id: parsed.contentKey + "-" + (i + 1),
                platform:parsed.packet.platform,
                title:parsed.packet.title,
                url:parsed.packet.url,
                partial: parsed.packet.layout.partial,
                images: parsed.packet.layout.groups[i].pictures.map(
                  (j) => stagedImages[j].id,
                ),
                missing: parsed.packet.layout.groups[i].missing.map(
                  (j) => parsed.packet.missingItems[j],
                ),
              },
            }
          : {}),
        text,
        loc: "可见内容 " + (i + 1),
      }));
      indexPacket(meta);
      if (parsed.packet.missing)
        meta.warnings.push(
          "采集时缺失 " +
            parsed.packet.missing +
            " 项" +
            (parsed.packet.missingItems.length
              ? "：" + parsed.packet.missingItems.join("；")
              : ""),
        );
      for (const m of stagedImages) {
        c.files.push(m);
        if (!m.failed && !m.duplicate) known.set(m.id, m);
      }
      c.files.push(meta);
      known.set(canonicalId, meta);
      knownContent.set(parsed.contentKey, canonicalId);
      tx.createdFiles = [];
      tx.createdDirs = [];
    } catch (e) {
      rollback(tx);
      const failed = failedBspotMeta(name, b, source);
      failed.failed = true;
      failed.warnings = ["读取失败：" + safeError(e)];
      c.files.push(failed);
    }
  }
  async function add(name, b, source) {
    const file = name.split(/[\\/]/).pop();
    if (!file || file.startsWith("~$") || file.startsWith(".")) {
      c.skipped = (c.skipped || 0) + 1;
      return;
    }
    if (++count > 2000 || (bytes += b.length) > 420e6)
      throw Error("本批展开内容过多，请拆分");
    const kind = ext(name);
    if (kind === "bspot") {
      await addBspot(name, b, source);
      return;
    }
    const id = digest(b),
      folder = cache(dir, id),
      origin = resolve(dir, "files", id);
    const meta = {
      id,
      name: file,
      path: name,
      source,
      size: b.length,
      kind,
      warnings: [],
      results: [],
    };
    if (known.has(id)) {
      c.files.push({
        ...meta,
        duplicate: true,
        warnings: ["重复文件，已忽略"],
      });
      return;
    }
    if (!/^(pptx?|docx?|pdf|md|txt|jpeg|jpg|png|webp|zip)$/.test(kind)) {
      c.files.push({ ...meta, failed: true, warnings: ["暂不支持此格式"] });
      return;
    }
    if (!b.length || b.length > 50e6) {
      c.files.push({ ...meta, failed: true, warnings: ["空文件或超过50 MB"] });
      return;
    }
    if (!exists(origin)) fs.writeFileSync(origin, b);
    fs.mkdirSync(folder, { recursive: true });
    try {
      if (kind === "zip") {
        if (source === "ZIP") throw Error("不展开嵌套压缩包");
        const files = await serial(() => media(origin, kind, "unzip", folder));
        for (let i = 0; i < files.length; i++)
          await add(
            name + "/" + files[i],
            fs.readFileSync(join(folder, String(i))),
            "ZIP",
          );
        c.archives = (c.archives || 0) + 1;
        return;
      }
      const index = join(folder, "meta.json");
      let info = {};
      if (["pdf", "jpg", "jpeg", "png", "webp"].includes(kind)) {
        info = exists(index)
          ? read(index)
          : await serial(() => media(origin, kind, "parse", folder));
        if (!exists(index)) save(index, info);
        meta.results = info.results.map(({ boxes, ...row }, i) => ({
          ...row,
          page: i + 1,
        }));
        meta.count = info.count;
        meta.warnings = info.warnings;
        meta.ocr = meta.results.filter((x) => x.ocr).length;
        meta.low = meta.results.reduce((n, r) => n + (r.uncertain || 0), 0);
        if (meta.ocr)
          meta.warnings.push(
            "PP-OCRv4 识别 " +
              meta.ocr +
              " 页，低置信行 " +
              meta.low +
              "，请校对公式及图表。",
          );
      } else {
        try {
          Object.assign(meta, await parse(file, b));
        } catch (e) {
          if (
            !["pptx", "docx"].includes(kind) ||
            !e.message.includes("无可读文字")
          )
            throw e;
          meta.results = [{ loc: "插图页", text: "" }];
          meta.warnings = [e.message];
        }
        if (kind === "pptx" || kind === "docx") {
          info = exists(index)
            ? read(index)
            : await serial(() => media(origin, kind, "office", folder));
          if (!exists(index)) save(index, info);
          meta.tables = info.tables.length;
          meta.images = info.media.length;
          if (kind === "pptx" && info.slideCount) {
            if (meta.slideOrder) info.slideCount = meta.slideOrder.length;
            const mapped = new Map(
              meta.results.map((x) => [Number(x.loc.split(" ").pop()), x]),
            );
            meta.results = Array.from(
              { length: info.slideCount },
              (_, i) =>
                mapped.get(i + 1) || {
                  loc: "幻灯片 " + (i + 1),
                  text: "",
                  page: i + 1,
                },
            );
          }
        }
      }
      if (meta.results.reduce((n, v) => n + v.text.length, 0) > 3000000)
        throw Error("正文超长，请分章上传");
      for (let x of meta.results)
        if (!x.page && kind === "pptx") x.page = Number(x.loc.split(" ").pop());
      if (meta.results.some((r) => /�|□{2,}/.test(r.text)))
        meta.warnings.push("疑似乱码，请对照原件");
      if (
        meta.ocr &&
        meta.results.some((r) => r.ocr && /[→∅ε{}]|[A-Z]\[/.test(r.text))
      )
        meta.warnings.push("含文法、集合或公式，请重点核对易混字符");
      if (!meta.results.some((r) => r.text.trim()))
        meta.warnings.push("缺少可读文本，请从资料中心手动校对");
      known.set(id, meta);
    } catch (e) {
      meta.failed = true;
      meta.warnings = ["读取失败：" + safeError(e)];
    }
    c.files.push(meta);
  }
  for (let f of items)
    await add(f.name, Buffer.from(await f.arrayBuffer()), f.source || "本地");
  return c;
}
const tokens = (f) =>
  new Set(
    f.results
      .flatMap(
        (r) =>
          studyText(r).toLowerCase().match(/[a-z]{3,}|[\u4e00-\u9fa5]{2,6}/g) || [],
      )
      .slice(0, 5000),
  );
export function rebuild(c, reset = false, { refreshQuestions = false } = {}) {
  for (const f of c.files) indexPacket(f);
  indexPapers(c.files);
  const priorKeys = c.reserved || [];
  const blocked = applyHoldout(c);
  const reserved = c.reserved;
  const poolChanged = refreshQuestions || reserved.join() !== priorKeys.join();
  const previous = new Map();
  for (const p of c.pages || []) {
    const k = JSON.stringify([p.file, p.loc, p.ch, p.offset || 0]);
    if (!p.on && !p.unverified) previous.set(k, false);
  }
  const old = new Map(
    c.pages?.map((p) => [
      [p.file, p.loc, p.text].join(":"),
      { l: c.lessons[p.id], on: p.on, reason: p.reason, pending:p.unverified },
    ]),
  );
  const prior = c.pages?.[c.active],
    sources = c.files.filter(
      (f) => !f.failed && !f.duplicate && !f.hold && !f.overlap && roleOf(f) !== "答案",
    );
  for (const f of c.files.filter((x) => x.hold || x.overlap || roleOf(x)==="答案")) {
    delete f.related;
    delete f.match;
    delete f.similar;
  }
  const teaching = sources.map(f => studyRedactions(
    roleOf(f) === "实验" ? { ...f, results: extractLab(f).copy } : studyCopy(f),
  ));
  const refs = sources.filter((f) => f.main);
  const sets = teaching.map(tokens);
  sources.forEach((f, i) => {
    f.related = [];
    delete f.similar;
    delete f.match;
    const t = sets[i];
    for (let j = 0; j < sources.length; j++) {
      if (i === j || t.size < 5 || !sets[j].size) continue;
      let common = t.intersection(sets[j]),
        score = common.size / (t.size + sets[j].size - common.size);
      if (score > 0.82 && j < i) f.similar = sources[j].name;
      if (score > 0.04 && common.size >= 4)
        f.related.push({
          name: sources[j].name,
          id: sources[j].id,
          score: Math.round(score * 100),
          terms: [...common].slice(0, 4),
        });
    }
    f.related.sort((a, b) => b.score - a.score);
    f.match = f.related.find((r) => refs.some((m) => m.id === r.id));
    f.related = f.related.slice(0, 3);
  });
  // A method upgrade can split a formerly merged paragraph or merge
  // neighbouring ones. Keep manual exclusions on *all* its source rows.
  const excludedRows = new Map();
  if (!reset) {
    const rows = new Map(teaching.map(f=>[f.id, f.results]));
    for (const p of c.pages || []) {
      if (p.on || p.unverified || !/^(段|非空段落)/.test(p.loc)) continue;
      const source = rows.get(p.file);
      if (!source) continue;
      if (!excludedRows.has(p.file)) excludedRows.set(p.file,new Set());
      const locs = excludedRows.get(p.file);
      locs.add(p.loc);
      if (!p.end || p.end === p.loc) continue;
      const start = source[p.partIndex]?.loc === p.loc ? p.partIndex : source.findIndex(r=>r.loc===p.loc);
      if (start < 0) continue;
      const end = source.findIndex((r,i)=>i>start && r.loc===p.end);
      for(let i=start+1;i<=end;i++) locs.add(source[i].loc);
    }
  }
  c.pages = chapters(teaching, c.scope, excludedRows);
  if (reserved.length) {
    c.pages = c.pages.filter((p) => !matches(p.text).some(({key}) => reserved.includes(key)));
    c.pages.forEach((p, i) => p.id = i);
  }
  if(c.methodComparison){
    const valid=new Set(c.pages.map(revision));
    if(c.methodComparison.sources.some(k=>!valid.has(k))||blocked(JSON.stringify(c.methodComparison)))delete c.methodComparison;
  }
  if (c.tutorials) {
    const keep=new Set(c.pages.map(revision));
    for(const [key,unit] of Object.entries(c.tutorials))
      if(!keep.has(key)||blocked(JSON.stringify(unit)))delete c.tutorials[key];
  }
  c.lessons = {};
  c.active = null;
  for (let p of c.pages) {
    let prev = old.get([p.file, p.loc, p.text].join(":"));
    if (prev && !prev.pending && !p.unverified && !reset && prev.reason === p.reason) p.on = prev.on;
    else if (
      !reset &&
      (previous.has(JSON.stringify([p.file, p.loc, p.ch, p.offset || 0])) ||
       excludedRows.get(p.file)?.has(p.loc))
    ) {
      p.on = false;
      p.reason = "之前未纳入，请复核";
    }
    if (prev?.l && !blocked(JSON.stringify(prev.l)) && !p.unverified && !(prev.l.questions.length === 0 && p.on)) {
      const l = prev.l;
      if (!poolChanged && (l.method || "recall") === (practiceMethod(c, p) || "recall")) c.lessons[p.id] = l;
      else {
        const replacement = teachingLesson(c, p, blocked);
        const q = l.questions[l.index % l.questions.length];
        const index = q && replacement?.questions.findIndex((x) => questionKey(x) === questionKey(q));
        if (index >= 0) {
          // Retain an unrelated in-flight answer even if the pool was reordered.
          c.lessons[p.id] = { ...l, ...replacement, index, explanation: undefined };
        }
      }
    }
    if (
      c.lessons[p.id] &&
      prior &&
      prior.loc === p.loc &&
      prior.file === p.file &&
      prior.text === p.text &&
      p.on
    )
      c.active = p.id;
  }
  c.overview = null;
  c.groups =
    !reset && c.groups?.length ? guide(c.pages.filter((p) => p.on)) : [];
}
export async function splitPdf(dir, f, params, preview) {
  if (f.kind !== "pdf" || f.failed || f.hold || f.layout)
    throw Error("请先选择未拆分、未隔离的 PDF");
  const { rows, cols, first, last, order, keep } = params;
  if (
    ![rows, cols, first, last].every(Number.isInteger) ||
    Math.min(rows, cols, first) < 1 ||
    Math.max(rows, cols) > 8 ||
    first > last ||
    last > f.count ||
    !["row", "column"].includes(order) ||
    (last - first + 1) * rows * cols > 240
  )
    throw Error("请检查页码和行列，单次最多 240 格");
  const config = { rows, cols, first, last, order };
  if (!preview) {
    const keys = new Set();
    for (let page = first; page <= last; page++) {
      for (let cell = 1; cell <= rows * cols; cell++)
        keys.add(page + "-" + cell);
    }
    if (
      !Array.isArray(keep) ||
      !keep.length ||
      keep.length > keys.size ||
      keep.some((k) => !keys.delete(k))
    )
      throw Error("请勾选要保留的格子，格号不能重复或越界");
    config.keep = keep;
  }
  const result = await serial(() =>
    media(
      resolve(dir, "files", f.id),
      "pdf",
      "layout",
      cache(dir, f.id),
      JSON.stringify(config),
    ),
  );
  if (result.error) throw Error(result.error);
  const results = result.results;
  if (preview) return results;
  if (
    results.length !== keep.length ||
    results.reduce((n, x) => n + x.text.length, 0) > 3000000
  )
    throw Error("结果不完整或正文超限，请缩小范围重试");
  f.originalResults = f.results;
  f.layout = config;
  f.results = [
    ...f.originalResults.filter((x) => x.page < first),
    ...results,
    ...f.originalResults.filter((x) => x.page > last),
  ];
}
export async function getMedia(dir, f, i, op) {
  const folder = cache(dir, f.id),
    raw = resolve(dir, "files", f.id),
    kind = f.kind || ext(f.name);
  fs.mkdirSync(folder, { recursive: true });
  const index = join(folder, "meta.json");
  const meta = exists(index) ? read(index) : {};
  if (op === "meta")
    return {
      tables: f.slideOrder
        ? (meta.tables || [])
            .map((t) => ({ ...t, page: f.slideOrder.indexOf(t.page) + 1 }))
            .filter((t) => t.page)
        : meta.tables || [],
      images: meta.media || [],
      boxes: meta.results?.[i - 1]?.boxes || [],
    };
  if (op === "embedded") {
    const n = meta.media?.[i - 1];
    if (!n || !/^image\d+\.(png|jpeg|jpg|webp)$/i.test(n))
      throw Error("图片不存在");
    return fs.readFileSync(join(folder, n));
  }
  return serial(async () => {
    let file = raw,
      type = kind;
    if (["ppt", "pptx"].includes(kind)) {
      file = join(folder, "slides.pdf");
      type = "pdf";
      if (!exists(file)) {
        let src = join(folder, "source." + kind);
        fs.copyFileSync(raw, src);
        await exec(
          "powershell.exe",
          [
            "-NoProfile",
            "-NonInteractive",
            "-File",
            resolve("src/office.ps1"),
            src,
            file,
          ],
          { windowsHide: true, timeout: 100000 },
        );
      }
    }
    if (!["jpg", "jpeg", "png", "webp", "pdf"].includes(type))
      throw Error("此类型请查看正文与内嵌图片");
    if (op === "tables" || op === "rescan")
      return media(file, type, op, folder, i);
    const img = join(folder, i + ".png");
    if (!exists(img)) await media(file, type, "render", folder, i);
    return fs.readFileSync(img);
  });
}
