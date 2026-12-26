let captured = null;
function syncLayout() {
  const valid = captured && packet && packet.text === captured.text;
  $("layoutBox").hidden = !valid;
  if (!valid || !$("withLayout").checked) {
    if (packet) delete packet.layout;
    return;
  }
  packet.layout = captured.layout;
}

const $ = (id) => document.getElementById(id);
const BASE = "http://127.0.0.1:4321";
let packet = null,
  sending = false,
  privacyRemoved = 0,
  privacyBlocked = false;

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
function blockCount(text) {
  return bspotBlocks(text).length;
}
function safeName(s) {
  const t = cleanTitle(s)
    .text.replace(/[\\/:*?"<>|]+/g, "_")
    .slice(0, 60);
  return t || "采集资料";
}
function packetFileName(p) {
  return (p.platform || "采集") + "-" + safeName(p.title) + ".bspot";
}
function missingCount(p) {
  return Math.max(Number(p.missing) || 0, (p.missingItems || []).length);
}
function renderPreview() {
  if (!packet) return;
  $("qcount").textContent = String(blockCount($("draft").value));
  $("icount").textContent = String(packet.images.length);
  $("mcount").textContent = String(missingCount(packet));
  $("counts").hidden = false;
  const items = packet.missingItems || [];
  $("missing").hidden = !items.length;
  $("missing").replaceChildren(
    ...items.map((s) => {
      const li = document.createElement("li");
      li.textContent = s;
      return li;
    }),
  );
}
function syncPacket() {
  if (!packet) return null;
  packet.text = $("draft").value;
  packet.questions = blockCount(packet.text);
  syncLayout();
  return packet;
}
function updateButtons() {
  const has = !!packet;
  $("save").disabled = !has || privacyBlocked || sending;
  $("send").disabled = !has || privacyBlocked || sending;
  $("cancel").disabled = !has || sending;
}
function updatePrivacy() {
  if (!packet) {
    privacyBlocked = false;
    $("privacy").hidden = true;
    $("privacyConfirm").hidden = true;
    $("privacyOk").checked = false;
    $("privacyOk").disabled = true;
    updateButtons();
    return;
  }
  const residual = hasSensitive(packet.title + "\n" + $("draft").value) || sanitizeBody($("draft").value).mixed;
  privacyBlocked = residual;
  $("privacy").hidden = !(residual || privacyRemoved > 0);
  $("privacy").textContent = residual
    ? "检测到疑似个人信息或凭据，请修改内容后再保存或直送（勾选确认不能绕过）。"
    : privacyRemoved > 0
      ? "已自动清理疑似个人信息 " + privacyRemoved + " 处，请核对预览内容。"
      : "";
  $("privacyConfirm").hidden = !residual;
  $("privacyOk").disabled = residual;
  $("privacyOk").checked = false;
  updateButtons();
}
async function nextSeq() {
  try {
    const res = await chrome.runtime.sendMessage({ type: "nextSeq" });
    if (res && Number.isInteger(res.seq)) return res.seq;
  } catch {}
  try {
    const { bspotSeq = 0 } = await chrome.storage.local.get("bspotSeq");
    const seq = Number(bspotSeq) + 1;
    await chrome.storage.local.set({ bspotSeq: seq });
    return seq;
  } catch {
    return 1;
  }
}
async function targetTab() {
  const id = Number(new URLSearchParams(location.search).get("tabId"));
  if (Number.isInteger(id) && id > 0) return chrome.tabs.get(id);
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}
async function collect() {
  const tab = await targetTab();
  if (!tab || !tab.url) throw Error("请先切换到学习通或雨课堂页面。");
  let host;
  try {
    host = new URL(tab.url).hostname;
  } catch {
    throw Error("当前标签页地址无效。");
  }
  const platform = /(^|\.)chaoxing\.com$/.test(host)
    ? "学习通"
    : /(^|\.)(yuketang\.cn|ykt\.io)$/.test(host)
      ? "雨课堂"
      : null;
  if (!platform) throw Error("仅支持学习通和雨课堂的课程页面。");
  const frames = await chrome.scripting.executeScript({
    target: { tabId: tab.id, allFrames: true },
    func: visibleMaterial,
    args: [platform],
  });
  const data = frames
    .map((x) => x.result)
    .filter(Boolean)
    .sort(
      (a, b) =>
        Number(b.selected) - Number(a.selected) ||
        String(b.text || "").length - String(a.text || "").length,
    )[0];
  if (!data) throw Error("未找到可读内容，请使用截图或打印 PDF");
  if (data.blocked) throw Error(data.blocked);
  if (!String(data.text || "").trim())
    throw Error("未找到可读内容，请使用截图或打印 PDF");
  const titleClean = cleanTitle(data.title);
  const textClean = sanitizeBody(data.text);
  privacyRemoved =
    (Number(data.privacyRemoved) || 0) + titleClean.removed + textClean.removed;
  const missingItems = Array.isArray(data.missingItems)
    ? data.missingItems.filter((x) => typeof x === "string").slice(0, 100)
    : [];
  const seq = await nextSeq();
  packet = {
    format: "blindspotradar.bspot",
    version: 2,
    platform,
    title: titleClean.text.slice(0, 180),
    seq,
    collectedAt: new Date().toISOString(),
    url: cleanUrl(data.url),
    text: textClean.text,
    images: Array.isArray(data.images)
      ? data.images.filter((x) => typeof x === "string").slice(0, 50)
      : [],
    missing: Math.max(Number(data.missing) || 0, missingItems.length),
    missingItems,
    questions: blockCount(textClean.text),
  };
  $("info").textContent =
    platform +
    " · " +
    (packet.title || "未命名页面") +
    " · 仅当前可见内容，请检查后发送";
  $("draft").value = packet.text;
  captured =
    data.layout &&
    packet.missing === missingItems.length &&
    data.text === packet.text &&
    data.layout.groups.length === packet.questions
      ? { text: packet.text, layout: data.layout }
      : null;
  $("withLayout").checked = false;
  $("withLayout").onchange = syncLayout;
  $("layoutPreview").replaceChildren();
  if (captured) {
    const blocks = bspotBlocks(packet.text);
    for (const [i, link] of captured.layout.groups.entries()) {
      const line = document.createElement("p");
      line.textContent =
        (captured.layout.partial ? "部分选区 · " : "") +
        "第 " +
        (i + 1) +
        " 题 · " +
        blocks[i] +
        " · " +
        link.pictures.length +
        " 张图 · " +
        link.missing.length +
        " 张缺图";
      for (const j of link.pictures) {
        const img = document.createElement("img");
        img.src = packet.images[j];
        line.append(img);
      }
      $("layoutPreview").append(line);
    }
  }
  syncLayout();
  $("pics").replaceChildren();
  for (const url of packet.images) {
    const im = new Image();
    im.src = url;
    $("pics").append(im);
  }
  $("privacyOk").checked = false;
  renderPreview();
  updatePrivacy();
  $("status").textContent =
    privacyRemoved > 0
      ? "已自动清理疑似个人信息 " + privacyRemoved + " 处，请核对预览后再发送。"
      : "";
}
function waitComplete(tabId) {
  return new Promise((resolve) => {
    let tries = 0;
    const timer = setInterval(async () => {
      tries++;
      try {
        const tab = await chrome.tabs.get(tabId);
        if (tab && tab.status === "complete") {
          clearInterval(timer);
          resolve(tab);
          return;
        }
      } catch {
        clearInterval(timer);
        resolve(null);
        return;
      }
      if (tries >= 40) {
        clearInterval(timer);
        resolve(null);
      }
    }, 250);
  });
}
$("draft").oninput = () => {
  if (!packet) return;
  if (captured && $("draft").value !== captured.text) {
    captured = null;
    $("layoutNotice").hidden = false;
    $("layoutPreview").replaceChildren();
  }
  syncPacket();
  renderPreview();
  updatePrivacy();
};
$("privacyOk").onchange = updatePrivacy;
$("cancel").onclick = () => {
  if (sending) return;
  packet = null;
  captured = null;
  $("layoutPreview").replaceChildren();
  $("layoutBox").hidden = true;
  $("layoutNotice").hidden = true;
  privacyRemoved = 0;
  privacyBlocked = false;
  $("draft").value = "";
  $("pics").replaceChildren();
  $("counts").hidden = true;
  $("missing").hidden = true;
  $("missing").replaceChildren();
  $("privacy").hidden = true;
  $("privacyConfirm").hidden = true;
  $("privacyOk").checked = false;
  $("privacyOk").disabled = true;
  $("info").textContent = "已取消采集，未保存或发送任何内容。";
  $("status").textContent = "已取消";
  updateButtons();
};
function hasBlockedContent() {
  return (
    !!packet &&
    (privacyBlocked || hasSensitive(packet.title + "\n" + $("draft").value) ||
      sanitizeBody($("draft").value).mixed || packet.missingItems.some(hasSensitive) ||
      packet.url !== cleanUrl(packet.url))
  );
}
$("save").onclick = () => {
  if (!syncPacket()) return;
  if (hasBlockedContent()) {
    updatePrivacy();
    $("status").textContent =
      "内容含个人信息或凭据，请修改后再保存。";
    return;
  }
  const a = document.createElement("a");
  a.download = packetFileName(packet);
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(packet)], { type: "application/json" }),
  );
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  $("status").textContent = "已生成下载文件：" + a.download;
};
$("send").onclick = async () => {
  if (sending || !syncPacket()) return;
  if (hasBlockedContent()) {
    updatePrivacy();
    $("status").textContent =
      "内容含个人信息或凭据，请修改后再直送。";
    return;
  }
  sending = true;
  updateButtons();
  $("status").textContent = "正在传输到资料中心…";
  let dest = null;
  try {
    dest = await chrome.tabs.create({
      url: BASE + "/library",
      active: false,
    });
    const tab = await waitComplete(dest.id);
    if (!tab || !String(tab.url || "").startsWith(BASE))
      throw Error("资料中心未打开，请先启动本机应用");
    const res = await chrome.scripting.executeScript({
      target: { tabId: dest.id },
      world: "MAIN",
      func: (payload) => {
        if (
          location.origin + location.pathname !== payload.base + "/library" ||
          typeof window.bspotReceive !== "function"
        )
          return { ok: false, error: "资料中心页面未就绪" };
        return window.bspotReceive(payload.packet);
      },
      args: [{ base: BASE, packet }],
    });
    const result = res && res[0] && res[0].result;
    if (!result || !result.ok)
      throw Error((result && result.error) || "资料中心未接收采集包");
    $("status").textContent =
      "传输完成：已送达资料中心，请在打开的页面选择课程并导入。";
    chrome.tabs.update(dest.id, { active: true }).catch(() => {});
  } catch (e) {
    if (dest && dest.id) {
      try {
        await chrome.tabs.remove(dest.id);
      } catch {}
    }
    $("status").textContent =
      "直送失败：" +
      (e && e.message ? e.message : "未知错误") +
      "。可重试，或改用「保存采集包」后到资料中心导入。";
  } finally {
    sending = false;
    updateButtons();
  }
};
collect().catch((e) => {
  $("info").textContent = e.message;
  $("status").textContent = "采集失败：" + e.message;
});
