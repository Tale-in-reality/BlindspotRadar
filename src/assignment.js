// Text always comes from the sanitized packet. Optional layout contains indices only.
export function studyText(row) {
  const q = row.question;
  return q ? [q.stem, ...q.options].join("\n") : row.text;
}

// Ordinary packets have text blocks but no reliable image-to-question mapping.
export function indexPacket(file) {
  if (file.kind !== "bspot" || !file.packet || file.duplicate || file.failed)
    return;
  for (const [i, row] of file.results.entries()) {
    row.question ??= {
      ...questionRecord(row.text, i + 1),
      id: (file.contentKey || file.id) + "-" + (i + 1),
      platform: file.packet.platform,
      title: file.packet.title,
      url: file.packet.url,
      partial: false,
      images: [],
      missing: [],
    };
  }
}

export function checkLayout(value, count, pictures, missing) {
  if (
    !value ||
    value.schema !== 1 ||
    typeof value.partial !== "boolean" ||
    !Array.isArray(value.groups) ||
    value.groups.length !== count ||
    count > 2000
  )
    throw Error("采集包题图结构或题数无效");
  const used = { pictures: new Set(), missing: new Set() };
  const groups = value.groups.map((group) => {
    const out = {};
    for (const [key, max] of Object.entries({ pictures, missing })) {
      const a = group?.[key];
      if (!Array.isArray(a) || a.length > max) throw Error("题图索引无效");
      for (const i of a) {
        if (!Number.isSafeInteger(i) || i < 0 || i >= max || used[key].has(i))
          throw Error("题图索引越界或重复");
        used[key].add(i);
      }
      out[key] = a.slice();
    }
    return out;
  });
  if (used.pictures.size !== pictures || used.missing.size !== missing)
    throw Error("题图归属不完整");
  return { schema: 1, partial: value.partial, groups };
}

export function questionRecord(text, position) {
  const stem = [],
    options = [],
    mine = [],
    answer = [],
    comment = [];
  const labels =
    /^(我的答案|我的作答|学生答案|正确答案|参考答案|标准答案|答案|教师批语|教师批注|答案解析|解析)\s*[:：]\s*(.*)$/;
  let into = stem;
  for (const line of text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)) {
    const m = line.match(labels);
    if (m) {
      into = /^(我的|学生)/.test(m[1])
        ? mine
        : /批语|批注|解析/.test(m[1])
          ? comment
          : answer;
      if (m[2]) into.push(m[2]);
      continue;
    }
    if (into === stem && /^[A-H](?:[.、．)）:：]|\s)/.test(line))
      options.push(line);
    else into.push(line);
  }
  const body = stem.join("\n");
  const key = answer.join("\n").trim();
  return {
    position,
    number: body.match(/^\s*(\d+)\s*[.、．)）]/)?.[1] || null,
    type: body.match(/单选|多选|判断|简答|填空|计算/)?.[0] || "未知",
    stem: body,
    options,
    mine: mine.join("\n"),
    answer:
      !key ||
      /^(?:未公布|未提供|暂无|无|未显示|未公开|待公布|暂未公布)[。.!！]?$/.test(
        key,
      )
        ? null
        : key,
    comment: comment.join("\n"),
  };
}
