import CFB from "cfb";

// Resolve the latest edit first: deleted slides remain in the underlying stream.
export function activeSlides(storage, b) {
  const user = CFB.find(storage, "Current User")?.content;
  if (!user || user.length < 20) return null;
  const offsets = new Map(),
    visited = new Set();
  let budget = 500000,
    doc;
  function record(i, end = b.length) {
    if (!Number.isInteger(i) || i < 0 || i + 8 > end || --budget < 0)
      throw Error("旧 PPT 记录位置无效或数量过多");
    const stop = i + 8 + b.readUInt32LE(i + 4);
    if (stop > end) throw Error("旧 PPT 记录截断");
    return {
      type: b.readUInt16LE(i + 2),
      flags: b.readUInt16LE(i),
      start: i + 8,
      stop,
    };
  }
  for (let at = Buffer.from(user).readUInt32LE(16); at;) {
    if (visited.has(at)) throw Error("旧 PPT 编辑链循环");
    visited.add(at);
    const e = record(at);
    if (e.type !== 4085 || e.stop - e.start < 20) return null;
    doc ??= b.readUInt32LE(e.start + 16);
    const d = record(b.readUInt32LE(e.start + 12));
    if (![6001, 6002].includes(d.type)) return null;
    for (let j = d.start; j < d.stop;) {
      const entry = b.readUInt32LE(j),
        count = entry >>> 20;
      j += 4;
      if (!count || j + 4 * count > d.stop || (budget -= count) < 0)
        throw Error("旧 PPT 索引无效");
      for (let k = 0; k < count; k++, j += 4) {
        const id = (entry & 0xfffff) + k;
        if (!offsets.has(id)) offsets.set(id, b.readUInt32LE(j));
      }
    }
    if (d.type === 6001) break;
    at = b.readUInt32LE(e.start + 8);
  }
  if (!offsets.has(doc)) return null;
  function* children(r) {
    for (let i = r.start; i < r.stop;) {
      const item = record(i, r.stop);
      yield item;
      i = item.stop;
    }
  }
  const root = record(offsets.get(doc));
  if (root.type !== 1000) return null;
  const list = [...children(root)].find(
    (r) => r.type === 4080 && r.flags >>> 4 === 0,
  );
  if (!list) return null;
  const slides = [];
  function text(r, lines, depth = 0) {
    if (depth > 70) throw Error("旧 PPT 嵌套过深");
    if (r.type === 4000 || r.type === 4008) {
      const value = b
        .toString(r.type === 4000 ? "utf16le" : "latin1", r.start, r.stop)
        .trim();
      if (value) lines.add(value);
    } else if ((r.flags & 15) === 15)
      for (const x of children(r)) text(x, lines, depth + 1);
  }
  for (const r of children(list)) {
    if (r.type === 1011) {
      if (r.stop - r.start < 16) return null;
      const target = offsets.get(b.readUInt32LE(r.start));
      if (target === undefined) return null;
      const slide = record(target);
      if (slide.type !== 1006) return null;
      slides.push({ slide, lines: new Set() });
    } else if (slides.length) text(r, slides.at(-1).lines);
  }
  if (!slides.length) return null;
  return slides.map(({ slide, lines }, i) => {
    text(slide, lines);
    return {
      loc: "幻灯片 " + (i + 1),
      page: i + 1,
      text: [...lines]
        .join("\n")
        .replace(/\r\n?/g, "\n")
        .replace(/[\x00-\x08\x0b-\x1f]/g, "")
        .trim(),
    };
  });
}
