import { pendingReview } from "./scope.js";
const clean = (text) =>
  text.normalize("NFKC").replace(/[\s\u00ad\u200b]/gu, "");
const eligible = (f) =>
  !f.failed && !f.duplicate && !f.hold && !f.overlap && !f.layout;

export function pageLinks(files, file) {
  if (!eligible(file)) return;
  const pdf = file.kind === "pdf";
  if (
    pdf
      ? !/\.docx?\.pdf$/i.test(file.name)
      : !["doc", "docx"].includes(file.kind)
  )
    return;
  const name = (pdf ? file.name.slice(0, -4) : file.name).toLowerCase();
  const find = (n) =>
    files.filter((x) => eligible(x) && x.name.toLowerCase() === n);
  const words = find(name),
    copies = find(name + ".pdf");
  if (words.length !== 1 || copies.length !== 1) return;
  const word = words[0],
    copy = copies[0];
  const links = file.results.map(() => []);
  const parts = copy.results.map((r) =>
    pendingReview(r) ? "\0" : clean(r.text),
  );
  const ends = [];
  let total = 0;
  for (const part of parts) ends.push((total += part.length));
  const joined = parts.join("");
  // Only index prefixes requested by paragraphs; never guess repeated headers.
  const keys = word.results.map((r) => (pendingReview(r) ? "" : clean(r.text)));
  const seen = new Set(),
    repeated = new Set();
  for (const key of keys) {
    if (seen.has(key)) repeated.add(key);
    seen.add(key);
  }
  const buckets = new Map(
    keys.filter((s) => s.length >= 8).map((k) => [k.slice(0, 8), []]),
  );
  for (let i = 0; i <= joined.length - 8; i++) {
    const bucket = buckets.get(joined.slice(i, i + 8));
    if (bucket && bucket.length <= 64) bucket.push(i);
  }
  for (const [index, key] of keys.entries()) {
    const offsets = buckets.get(key.slice(0, 8));
    if (key.length < 8 || repeated.has(key) || !offsets || offsets.length > 64)
      continue;
    const hits = offsets.filter((i) => joined.startsWith(key, i));
    if (hits.length !== 1) continue;
    const start = hits[0],
      end = start + key.length;
    let lo = 0,
      hi = ends.length;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (ends[mid] <= start) lo = mid + 1;
      else hi = mid;
    }
    for (let j = lo; j < ends.length && (ends[j - 1] || 0) < end; j++) {
      if (ends[j] <= start || !parts[j]) continue;
      if (pdf)
        links[j].push({
          file: word.id,
          part: index,
          label: word.results[index].loc,
        });
      else
        links[index].push({
          file: copy.id,
          part: j,
          label: "物理页 " + (j + 1),
        });
    }
  }
  return links;
}
