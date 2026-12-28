import fs from "node:fs";
import { join, resolve } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const digest = /^[a-f0-9]{64}$/;
const metaImage = /^image\d+\.(?:png|jpeg|jpg|webp)$/;
const maxManifest = 16 * 1024 * 1024;
const sourceSql = "SELECT id, updated, content FROM courses";
const insertSql = "INSERT INTO courses(id, updated, content) VALUES(?,?,?)";
const dailySql = "SELECT value FROM settings WHERE name='sharedDaily'";
const dailyInsert = "INSERT INTO settings(name,value) VALUES('sharedDaily',?)";
function requireValid(
  condition,
  message = "备份校验失败，请使用完整的本机备份",
) {
  if (!condition) throw Error(message);
}
function directory(root, create = false) {
  const stat = fs.lstatSync(root, { throwIfNoEntry: false });
  if (!stat && create) fs.mkdirSync(root, { mode: 0o700 });
  else if (!stat) return false;
  else
    requireValid(
      stat.isDirectory() && !stat.isSymbolicLink(),
      "备份或恢复目录不是普通文件夹，不能使用链接目录",
    );
  return true;
}
function regular(file) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return;
  requireValid(
    stat.isFile() && !stat.isSymbolicLink(),
    "校验失败，不能使用链接或特殊文件",
  );
  return stat;
}
function hashFile(file) {
  const stat = regular(file);
  requireValid(stat);
  const h = createHash("sha256"),
    chunk = Buffer.allocUnsafe(1024 * 256);
  const fd = fs.openSync(file, "r");
  try {
    let total = 0;
    while (total < stat.size) {
      const n = fs.readSync(
        fd,
        chunk,
        0,
        Math.min(chunk.length, stat.size - total),
      );
      requireValid(n > 0);
      total += n;
      h.update(chunk.subarray(0, n));
    }
    requireValid(fs.fstatSync(fd).size === total);
    return { bytes: total, sha256: h.digest("hex") };
  } finally {
    fs.closeSync(fd);
  }
}
function verifyFile(path, entry, message) {
  const f = hashFile(path);
  requireValid(f.bytes === entry.bytes && f.sha256 === entry.sha256, message);
}
function readJson(path, limit) {
  requireValid(regular(path)?.size <= limit);
  try {
    return JSON.parse(fs.readFileSync(path, "utf8"));
  } catch {
    throw Error("备份校验失败，清单或媒体索引损坏");
  }
}
function parseCourse(row) {
  const c = JSON.parse(row.content);
  requireValid(
    c?.id === row.id &&
      uuid.test(c.id) &&
      typeof c.name === "string" &&
      Array.isArray(c.files) &&
      Array.isArray(c.pages) &&
      Array.isArray(c.history) &&
      c.lessons &&
      typeof c.lessons === "object" &&
      Number.isSafeInteger(c.version),
    "课程记录异常，无法备份或恢复",
  );
  requireValid(
    !["exam", "solve"].includes(c.lab?.phase),
    "有考试或课堂作答进行中，请先交卷",
  );
  return c;
}
function assets(c, dir, refs) {
  for (const f of c.files) {
    requireValid(
      typeof f.id === "string" && digest.test(f.id) && Array.isArray(f.results),
      "原件标识无效，不能读写该路径",
    );
    if (f.duplicate) continue;
    const raw = "files/" + f.id;
    if (!regular(join(dir, raw))) {
      if (f.failed) continue;
      throw Error("课程原件缺失，无法生成或恢复完整备份");
    }
    refs.add(raw);
    const folder = "media/" + f.id;
    if (!directory(join(dir, folder))) continue;
    const meta = folder + "/meta.json";
    if (regular(join(dir, meta))) {
      refs.add(meta);
      const info = readJson(join(dir, meta), 256 * 1024 * 1024);
      for (const image of info.media || []) {
        requireValid(typeof image === "string" && metaImage.test(image));
        refs.add(folder + "/" + image);
      }
    }
    if (regular(join(dir, folder, "slides.pdf")))
      refs.add(folder + "/slides.pdf");
  }
  for (const clip of c.clips || []) {
    if (!clip.image) continue;
    requireValid(typeof clip.image === "string" && uuid.test(clip.image));
    refs.add("files/" + clip.image);
  }
}
function transaction(db, fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    if (db.isTransaction !== false) db.exec("ROLLBACK");
    throw error;
  }
}
function checkDir(dir) {
  requireValid(directory(dir), "找不到数据目录");
  for (const key of ["files", "media", "backups"]) directory(join(dir, key));
}
function shared(db) {
  const daily = db.prepare(dailySql).get()?.value;
  requireValid(
    daily == null || (Number.isInteger(daily) && daily >= 0 && daily <= 1440),
  );
  return daily;
}
// Project only live course rows and the shared budget into a fresh database.
// Never copy SQLite free pages, WAL, account tables, model preferences or logs.
function project(db, dir, target, refs) {
  const dest = new DatabaseSync(join(target, "study.sqlite"));
  try {
    dest.exec(
      "CREATE TABLE courses(id TEXT PRIMARY KEY,updated INTEGER,content TEXT);CREATE TABLE settings(name TEXT PRIMARY KEY,value INTEGER)",
    );
    return transaction(dest, () => {
      const insert = dest.prepare(insertSql);
      let count = 0;
      for (const row of db.prepare(sourceSql).iterate()) {
        assets(parseCourse(row), dir, refs);
        insert.run(row.id, row.updated, row.content);
        count++;
      }
      requireValid(count, "暂无课程，请先导入资料");
      const daily = shared(db);
      if (daily != null) dest.prepare(dailyInsert).run(daily);
      return count;
    });
  } finally {
    dest.close();
  }
}
function prepareParents(root, relative) {
  const parts = relative.split("/");
  let folder = root;
  for (const part of parts.slice(0, -1)) {
    folder = join(folder, part);
    directory(folder, true);
  }
}
function checkHashRef(name, hash) {
  const id = name.split("/")[1];
  if (name.startsWith("files/") && digest.test(id))
    requireValid(hash === id, "原件内容校验失败");
}
export function createBackup(db, dir) {
  dir = resolve(dir);
  checkDir(dir);
  const root = join(dir, "backups");
  directory(root, true);
  const id = randomUUID(),
    at = Date.now();
  const stage = fs.mkdtempSync(join(root, ".partial-"));
  try {
    const result = transaction(db, () => {
      const refs = new Set();
      const courses = project(db, dir, stage, refs);
      const entries = { "study.sqlite": hashFile(join(stage, "study.sqlite")) };
      for (const name of refs) {
        const from = join(dir, name),
          to = join(stage, name);
        requireValid(regular(from), "备份所需的原件、插图或截图缺失");
        prepareParents(stage, name);
        const hash = hashFile(from);
        checkHashRef(name, hash.sha256);
        fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL);
        verifyFile(to, hash);
        entries[name] = hash;
      }
      const bytes = Object.values(entries).reduce((s, e) => s + e.bytes, 0);
      const summary = { id, at, courses, files: refs.size, bytes };
      const body = JSON.stringify({ format: 1, ...summary, entries });
      requireValid(
        Buffer.byteLength(body) <= maxManifest,
        "原件数量超限，请分库备份",
      );
      fs.writeFileSync(join(stage, "manifest.json"), body, {
        flag: "wx",
        mode: 0o600,
      });
      return summary;
    });
    fs.renameSync(stage, join(root, id));
    return result;
  } catch (error) {
    // Only the private directory created by this call, never a published backup.
    fs.rmSync(stage, { recursive: true, force: true });
    throw error;
  }
}
function manifest(dir, id) {
  requireValid(typeof id === "string" && uuid.test(id), "备份编号无效");
  const base = join(dir, "backups", id);
  checkDir(base);
  const data = readJson(join(base, "manifest.json"), maxManifest);
  const { format, at, courses, files, bytes, entries } = data;
  requireValid(
    format === 1 &&
      data.id === id &&
      [at, courses, files, bytes].every(
        (n) => Number.isSafeInteger(n) && n >= 0,
      ) &&
      courses > 0 &&
      entries?.["study.sqlite"] &&
      Object.keys(entries).length === files + 1,
  );
  let total = 0;
  for (const entry of Object.values(entries)) {
    requireValid(
      Number.isSafeInteger(entry?.bytes) &&
        entry.bytes >= 0 &&
        digest.test(entry.sha256),
    );
    total += entry.bytes;
  }
  requireValid(total === bytes);
  return { base, entries, summary: { id, at, courses, files, bytes } };
}
export function listBackups(dir) {
  dir = resolve(dir);
  checkDir(dir);
  const root = join(dir, "backups");
  if (!directory(root)) return [];
  return fs
    .readdirSync(root)
    .filter((id) => uuid.test(id))
    .flatMap((id) => {
      try {
        return [manifest(dir, id).summary];
      } catch (error) {
        // A damaged snapshot must not make other, intact snapshots unreachable.
        console.warn("忽略不可用的备份 " + id + "：" + error.message);
        return [];
      }
    })
    .sort((a, b) => b.at - a.at);
}
function openSnapshot(base, entries) {
  const filename = join(base, "study.sqlite");
  for (const suffix of ["-shm", "-wal", "-journal"])
    requireValid(!regular(filename + suffix));
  verifyFile(filename, entries["study.sqlite"]);
  const source = new DatabaseSync(filename, { readOnly: true });
  try {
    source.exec("PRAGMA trusted_schema=OFF; PRAGMA query_only=ON");
    const names = source
      .prepare(
        "SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name",
      )
      .all()
      .map((x) => x.name);
    requireValid(names.join(",") === "courses,settings");
    requireValid(
      source.prepare("PRAGMA integrity_check(1)").get().integrity_check ===
        "ok",
    );
    return source;
  } catch (error) {
    source.close();
    throw error;
  }
}
export function restoreBackup(db, dir, id) {
  dir = resolve(dir);
  checkDir(dir);
  const { base, entries, summary } = manifest(dir, id);
  const source = openSnapshot(base, entries),
    created = [];
  try {
    return transaction(db, () => {
      const rows = db.prepare("SELECT count(*) AS n FROM courses").get().n;
      requireValid(
        !db
          .prepare(
            "SELECT 1 FROM courses WHERE json_extract(content,'$.lab.phase') IN ('exam','solve') LIMIT 1",
          )
          .get(),
        "有考试或课堂作答进行中，请先交卷",
      );
      const refs = new Set(),
        ids = [];
      const insert = db.prepare(insertSql);
      for (const row of source.prepare(sourceSql).iterate()) {
        const c = parseCourse(row);
        assets(c, base, refs);
        // Append, never roll back the live course or allow an old paper to
        // become blind again. Keep the historical report as originally scored.
        c.id = randomUUID();
        c.name = c.name.slice(0, 80) + "（恢复副本）";
        for (const f of c.files) if (f.hold) f.exposed = true;
        if (rows) delete c.plan;
        delete c.planOnlySince;
        insert.run(c.id, Date.now(), JSON.stringify(c));
        ids.push(c.id);
      }
      requireValid(
        ids.length === summary.courses && refs.size === summary.files,
      );
      const daily = shared(source);
      if (!rows && daily != null && shared(db) == null)
        db.prepare(dailyInsert).run(daily);
      // Resolve paths only from validated course references, never from the manifest.
      for (const name of refs) {
        requireValid(Object.hasOwn(entries, name));
        const from = join(base, name),
          to = join(dir, name);
        checkHashRef(name, entries[name].sha256);
        verifyFile(from, entries[name]);
        prepareParents(dir, name);
        if (regular(to)) {
          verifyFile(
            to,
            entries[name],
            "本地文件冲突，已保留原件。请改用空库恢复",
          );
          continue;
        }
        fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL);
        created.push(to);
        verifyFile(to, entries[name]);
      }
      return { restored: ids.length, ids, files: created.length };
    });
  } catch (error) {
    for (const file of created) fs.unlinkSync(file);
    throw error;
  } finally {
    source.close();
  }
}
