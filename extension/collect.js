async function visibleMaterial(platform) {
  const sel =
    platform === "学习通"
      ? ".mark_item,.questionLi,.question-item,.TiMu,.mark_question"
      : ".exercise-item,.problem-item,.question-item,.paper-question,.slides-list .slide-item";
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
  const SKIP_SEL =
    "nav,aside:not(.left-panel-wrap),footer,header,[role=navigation],[role=banner],[role=contentinfo],[hidden],[aria-hidden=true],script,style,noscript,template,.user-info,.userInfo,.student-info,.studentInfo,.personal-info,.personalInfo,.profile,.identity,.account-info,.accountInfo";
  const BLOCK_TAGS = new Set([
    "ADDRESS",
    "ARTICLE",
    "ASIDE",
    "BLOCKQUOTE",
    "DD",
    "DIV",
    "DL",
    "DT",
    "FIELDSET",
    "FIGCAPTION",
    "FIGURE",
    "FOOTER",
    "FORM",
    "H1",
    "H2",
    "H3",
    "H4",
    "H5",
    "H6",
    "HEADER",
    "HR",
    "LI",
    "MAIN",
    "NAV",
    "OL",
    "P",
    "PRE",
    "SECTION",
    "TABLE",
    "TBODY",
    "TD",
    "TFOOT",
    "TH",
    "THEAD",
    "TR",
    "UL",
  ]);
  function excludedEl(el, checkStyle) {
    if (!el || el.nodeType !== 1) return false;
    try {
      if (el.closest(SKIP_SEL)) return true;
      if (el.closest("aside.left-panel-wrap") &&
          !(platform === "雨课堂" && el.closest(".slides-list .slide-item"))) return true;
    } catch {}
    if (checkStyle) {
      for (let a = el; a && a.nodeType === 1; a = a.parentElement) {
        if (a.hasAttribute && a.hasAttribute("hidden")) return true;
        const cs = getComputedStyle(a);
        if (cs.display === "none" || cs.visibility === "hidden") return true;
      }
    } else if (el.style) {
      if (el.style.display === "none" || el.style.visibility === "hidden")
        return true;
    }
    return false;
  }
  const visible = (x) =>
    x.getClientRects().length > 0 && !excludedEl(x, true);
  function pushNewline(out) {
    if (out.length && !out[out.length - 1].endsWith("\n")) out.push("\n");
  }
  function pushText(out, value) {
    if (!value) return;
    if (!value.trim()) {
      if (value.includes("\n") || value.includes("\r")) return;
      if (out.length && !/\s$/.test(out[out.length - 1])) out.push(" ");
      return;
    }
    out.push(value);
  }
  function extractNode(node, out, checkStyle) {
    if (node.nodeType === 3) {
      pushText(out, node.nodeValue);
      return;
    }
    if (node.nodeType !== 1) return;
    if (excludedEl(node, checkStyle)) return;
    const tag = node.tagName;
    if (tag === "BR") {
      out.push("\n");
      return;
    }
    if (
      tag === "IMG" ||
      tag === "CANVAS" ||
      tag === "INPUT" ||
      tag === "TEXTAREA" ||
      tag === "SELECT" ||
      tag === "BUTTON"
    )
      return;
    const block = BLOCK_TAGS.has(tag);
    if (block) pushNewline(out);
    for (const child of node.childNodes) extractNode(child, out, checkStyle);
    if (block) pushNewline(out);
  }
  function extractRange(node, out, range) {
    if (node.nodeType === 3) {
      let inside = false;
      try {
        inside = range.intersectsNode(node);
      } catch {
        inside = false;
      }
      if (!inside) return;
      let start = 0,
        end = node.nodeValue.length;
      if (node === range.startContainer) start = range.startOffset;
      if (node === range.endContainer) end = range.endOffset;
      if (end > start) pushText(out, node.nodeValue.slice(start, end));
      return;
    }
    if (node.nodeType !== 1) return;
    let inside = false;
    try {
      inside = range.intersectsNode(node);
    } catch {
      inside = false;
    }
    if (!inside) return;
    if (excludedEl(node, true)) return;
    const tag = node.tagName;
    if (tag === "BR") {
      out.push("\n");
      return;
    }
    if (
      tag === "IMG" ||
      tag === "CANVAS" ||
      tag === "INPUT" ||
      tag === "TEXTAREA" ||
      tag === "SELECT" ||
      tag === "BUTTON"
    )
      return;
    const block = BLOCK_TAGS.has(tag);
    if (block) pushNewline(out);
    for (const child of node.childNodes) extractRange(child, out, range);
    if (block) pushNewline(out);
  }
  // Selection and automatic collection use the same body filter.
  const allRoots = [...document.querySelectorAll(sel)]
    .filter(visible)
    .filter((x) => ![...x.querySelectorAll(sel)].some(visible));
  const selObj = window.getSelection();
  const selection =
    selObj && selObj.rangeCount ? selObj.toString().trim() : "";
  const selRange =
    selection && selObj.rangeCount ? selObj.getRangeAt(0) : null;
  const url = cleanUrl(location.href);
  const titleClean = cleanTitle(document.title);
  const title = titleClean.text.slice(0, 180);
  let privacyRemoved = titleClean.removed;
  let roots = [];
  let imageEls = [];
  let text = "";
  let blocked = "";
  let bodyMixed = false;
  const selectionMode = !!selection;
  if (selectionMode) {
    const picked = new Set();
    for (const r of allRoots) {
      let hit = false;
      try {
        hit = selRange ? selRange.intersectsNode(r) : false;
      } catch {}
      if (!hit && selRange) {
        try {
          hit =
            r.contains(selRange.startContainer) ||
            r.contains(selRange.endContainer);
        } catch {}
      }
      if (hit) picked.add(r);
    }
    if (selRange) {
      for (const n of [selRange.startContainer, selRange.endContainer]) {
        const el = n && (n.nodeType === 1 ? n : n.parentElement);
        const root = el && el.closest ? el.closest(sel) : null;
        if (root && allRoots.includes(root)) picked.add(root);
      }
    }
    roots = [...picked];
    if (selRange) {
      let startNode = selRange.commonAncestorContainer;
      if (startNode && startNode.nodeType !== 1)
        startNode = startNode.parentElement;
      if (!startNode || startNode.nodeType !== 1)
        startNode = document.body || document.documentElement;
      const out = [];
      extractRange(startNode, out, selRange);
      const cleaned = sanitizeBody(out.join(""));
      text = cleaned.text;
      privacyRemoved += cleaned.removed;
      bodyMixed = bodyMixed || cleaned.mixed;
    }
    if (roots.length) {
      // A text selection can cover the complete question while stopping
      // immediately before its figure. For partial text respect the exact range.
      imageEls = roots.flatMap((r) => {
        const out = [];
        extractNode(r, out, true);
        const whole = sanitizeBody(out.join("")).text.trim();
        const complete = roots.length === 1 && !!whole && whole === text.trim();
        return [...r.querySelectorAll("img,canvas")].filter(
          (el) => !excludedEl(el,true) && (complete || selRange.intersectsNode(el)),
        );
      });
    } else if (selRange) {
      imageEls = [...document.querySelectorAll("img,canvas")].filter((el) => {
        if (excludedEl(el, true)) return false;
        try {
          return selRange.intersectsNode(el);
        } catch {
          return false;
        }
      });
    }
  } else if (allRoots.length) {
    roots = allRoots;
    const pieces = roots
      .map((r) => {
        const out = [];
        if (platform === "雨课堂" && r.matches(".slides-list .slide-item")) {
          const page = r.querySelector(".slide-stats .text")?.firstElementChild?.textContent.match(/P[0-9]+/i)?.[0];
          const feedback = r.querySelector(".slide-exercise");
          const exercise = feedback && visible(feedback);
          out.push((exercise ? "课堂习题 " : "课件页 ") + (page || "页号待核") + "（见配图）");
          if (exercise) {
            const mine = feedback.innerText.match(/提交答案\s*[:：]\s*([^\n]*?)(?=得分|用时|$)/m);
            if (mine) out.push("\n我的答案：" + mine[1].trim());
          }
        } else {
          extractNode(r, out, true);
        }
        const cleaned = sanitizeBody(out.join(""));
        privacyRemoved += cleaned.removed;
        bodyMixed = bodyMixed || cleaned.mixed;
        return cleaned.text.replace(/\n{2,}/g, "\n")
          .replace(/(我的答案[:：])\s*\d+(?:\.\d+)?\s*分(?=\n|$)/g,"$1");
      })
      .filter(Boolean);
    text = pieces.join("\n\n");
    imageEls = roots.flatMap((r) => [...r.querySelectorAll("img,canvas")]);
  } else {
    blocked = "未识别到可见题块，请手动选中正文后重试或使用截图/打印 PDF";
  }
  // Only link images when one visible block corresponds to one question.
  const groups = roots.map(() => ({ pictures: [], missing: [] }));
  let canLink =
    groups.length > 0 &&
    groups.length === text.split(/\n{2,}/).filter((s) => s.trim()).length &&
    (!selectionMode || roots.length === 1);
  const images = [];
  const missingItems = [];
  let totalChars = 0;
  const seen = new Set();
  const candidates = imageEls.filter(visible);
  for (const el of candidates) {
    if (seen.has(el)) continue;
    seen.add(el);
    const owner = groups[roots.findIndex((root) => root.contains(el))];
    if (!owner) canLink = false;
    const missing = (message) => {
      owner?.missing.push(missingItems.length);
      missingItems.push(message);
    };
    if (el.tagName === "IMG" && (!el.complete || !el.naturalWidth)) {
      missing("图片未加载完成，可能为懒加载");
      continue;
    }
    const w = el.naturalWidth || el.width,
      h = el.naturalHeight || el.height;
    if (w < 80 || h < 40) continue;
    if (images.length >= 50) {
      missing("超过 50 张图片上限，后续图片未采集");
      break;
    }
    try {
      const c = document.createElement("canvas"),
        s = Math.min(1, 1800 / Math.max(w, h));
      c.width = Math.max(1, Math.round(w * s));
      c.height = Math.max(1, Math.round(h * s));
      c.getContext("2d").drawImage(el, 0, 0, c.width, c.height);
      const pic = el.matches(".slides-list .slide-item img.img")
        ? c.toDataURL("image/jpeg", 0.92) : c.toDataURL("image/png");
      if (pic.length > 8e6 || totalChars + pic.length > 18e6) {
        missing("图片超过采集体积上限，已跳过");
        continue;
      }
      totalChars += pic.length;
      owner?.pictures.push(images.length);
      images.push(pic);
    } catch {
      missing("图片无法读取（可能跨域或受保护）");
    }
  }
  if (selectionMode && !images.length && !roots.length) {
    const anyVisible = [...document.querySelectorAll("img,canvas")].some(
      visible,
    );
    if (anyVisible) missingItems.push("选区未明确包含图片，未采集图片");
  }
  const privacyReview = bodyMixed || hasSensitive(title) || hasSensitive(text);
  if (privacyReview) {
    blocked = "含疑似个人信息或凭据，请缩小选区或改用截图并手动核对";
    text = "";
    images.length = 0;
  }
  return {
    platform,
    title,
    url,
    text,
    images,
    missing: missingItems.length,
    missingItems,
    selected: selectionMode,
    layout:
      canLink && !privacyReview
        ? { schema: 1, partial: selectionMode, groups }
        : null,
    privacyRemoved,
    privacyReview,
    blocked,
  };
}
function bspotBlocks(text) {
  return String(text || "")
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .map((s) => s.trim())
    .filter(Boolean);
}
