import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createHash, randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import fs from "node:fs";
import { createBackup, restoreBackup, listBackups } from "../src/backup.js";
import { mockPapers } from "../src/lab.js";

const digest = (b) => createHash("sha256").update(b).digest("hex");
function app(t) {
  const dir = fs.mkdtempSync(join(tmpdir(), "radar-backup-"));
  fs.mkdirSync(join(dir, "files"));
  const db = new DatabaseSync(join(dir, "study.sqlite"));
  db.exec(
    "PRAGMA journal_mode=WAL;CREATE TABLE courses(id TEXT PRIMARY KEY,updated INTEGER,content TEXT);CREATE TABLE settings(name TEXT PRIMARY KEY,value INTEGER)",
  );
  t.after(() => db.close());
  return { db, dir };
}
function seed({ db, dir }) {
  const id = randomUUID(),
    image = randomUUID(),
    bytes = Buffer.from("本地合成题面"),
    file = digest(bytes);
  fs.writeFileSync(join(dir, "files", file), bytes);
  fs.writeFileSync(join(dir, "files", image), "截图");
  fs.mkdirSync(join(dir, "media", file), { recursive: true });
  fs.writeFileSync(
    join(dir, "media", file, "meta.json"),
    JSON.stringify({ media: ["image0.png"] }),
  );
  fs.writeFileSync(join(dir, "media", file, "image0.png"), "插图");
  const c = {
    id,
    name: "课程甲",
    version: 2,
    studySchema: 8,
    scope: "",
    history: [{ correct: false }],
    pages: [],
    groups: [],
    lessons: {},
    clips: [{ file, image }],
    mockLog: [{ id: "已交卷" }],
    plan: { tasks: [{ at: 123 }] },
    files: [
      {
        id: file,
        name: "预留试卷.txt",
        hold: true,
        results: [{ loc: "第1页", text: bytes.toString() }],
      },
    ],
  };
  db.prepare("INSERT INTO courses VALUES(?,?,?)").run(
    id,
    123,
    JSON.stringify(c),
  );
  db.exec("INSERT INTO settings VALUES('sharedDaily',90)");
  return c;
}
const rows = (db) =>
  db
    .prepare("SELECT content FROM courses ORDER BY rowid")
    .all()
    .map((r) => JSON.parse(r.content));

test("WAL 一致快照、引用原件与题图、配置隔离、异机空库恢复及重启", (t) => {
  const { db, dir } = app(t),
    c = seed({ db, dir });
  for (const path of [
    "provider.local",
    "meter.local",
    "deepseekapi.txt",
    "files/" + randomUUID(),
  ])
    fs.writeFileSync(join(dir, path), "不可备份");
  db.exec(
    "CREATE TABLE account(secret TEXT); INSERT INTO account VALUES('不可备份')",
  );
  const b = createBackup(db, dir);
  assert.deepEqual(listBackups(dir), [b]);
  assert.equal(b.courses, 1);
  assert(b.files >= 2 && b.bytes > 0);
  const base = join(dir, "backups", b.id);
  for (const name of fs.readdirSync(base, { recursive: true })) {
    const path = join(base, name);
    if (fs.statSync(path).isFile())
      assert(!fs.readFileSync(path).includes("不可备份"));
  }
  const dest = app(t);
  fs.cpSync(join(dir, "backups"), join(dest.dir, "backups"), {
    recursive: true,
  });
  const r = restoreBackup(dest.db, dest.dir, b.id);
  assert.equal(r.restored, 1);
  assert.equal(r.ids.length, 1);
  assert.notEqual(r.ids[0], c.id);
  const reopened = new DatabaseSync(join(dest.dir, "study.sqlite"), {
    readOnly: true,
  });
  t.after(() => reopened.close());
  const [copy] = rows(reopened);
  assert.equal(r.ids[0], copy.id);
  assert.deepEqual(copy.history, c.history);
  assert.deepEqual(copy.mockLog, c.mockLog);
  assert(mockPapers(copy)[0].review);
  assert.equal(reopened.prepare("SELECT value FROM settings").get().value, 90);
  assert.equal(
    fs.readFileSync(join(dest.dir, "files", copy.clips[0].image), "utf8"),
    "截图",
  );
  assert.equal(
    fs.readFileSync(
      join(dest.dir, "media", copy.files[0].id, "image0.png"),
      "utf8",
    ),
    "插图",
  );
});

test("恢复只追加副本；目标原件冲突拒绝，当前课程与共享时长不回滚", (t) => {
  const { db, dir } = app(t),
    c = seed({ db, dir }),
    b = createBackup(db, dir);
  db.exec("UPDATE settings SET value=40");
  const current = { ...c, version: 4, name: "新进度" };
  db.prepare("UPDATE courses SET content=?").run(JSON.stringify(current));
  const file = join(dir, "files", c.files[0].id);
  const raw = fs.readFileSync(file);
  fs.writeFileSync(file, "目标冲突");
  assert.throws(() => restoreBackup(db, dir, b.id), /冲突/);
  assert.equal(fs.readFileSync(file, "utf8"), "目标冲突");
  assert.deepEqual(rows(db), [current]);
  fs.writeFileSync(file, raw);
  const r = restoreBackup(db, dir, b.id);
  assert.equal(r.files, 0);
  const [first, second] = rows(db);
  assert.deepEqual(first, current);
  assert(!second.plan);
  assert(second.name.includes("恢复"));
  assert.equal(db.prepare("SELECT value FROM settings").get().value, 40);
});

test("未交卷、缺原件、损坏快照及越界路径均不允许恢复和发布", (t) => {
  const { db, dir } = app(t),
    c = seed({ db, dir }),
    b = createBackup(db, dir);
  const src = join(dir, "backups", b.id);
  const update = (x) =>
    db.prepare("UPDATE courses SET content=?").run(JSON.stringify(x));
  update({ ...c, lab: { phase: "exam" } });
  assert.throws(() => createBackup(db, dir), /交卷/);
  assert.throws(() => restoreBackup(db, dir, b.id), /交卷/);
  update({ ...c, files: [{ ...c.files[0], id: "../deepseekapi.txt" }] });
  assert.throws(() => createBackup(db, dir));
  update(c);
  fs.renameSync(join(dir, "files", c.files[0].id), join(dir, "files", "moved"));
  assert.throws(() => createBackup(db, dir), /原件/);
  assert.deepEqual(listBackups(dir), [b]);
  assert.throws(() => restoreBackup(db, dir, "../" + b.id));
  const raw = fs.readFileSync(join(src, "files", c.files[0].id));
  fs.writeFileSync(join(src, "files", c.files[0].id), "损坏");
  assert.throws(() => restoreBackup(db, dir, b.id), /校验/);
  fs.writeFileSync(join(src, "files", c.files[0].id), raw);
  fs.appendFileSync(join(src, "study.sqlite"), "截断");
  assert.throws(() => restoreBackup(db, dir, b.id), /校验/);
  assert.deepEqual(rows(db), [c]);
  assert(!fs.existsSync(join(dir, "files", c.files[0].id)));
});

test("链接目录拒绝写入；数据库中途拒绝时回滚新原件与课程，不碰已有文件", (t) => {
  const { db, dir } = app(t),
    c = seed({ db, dir }),
    b = createBackup(db, dir);
  const target = app(t);
  fs.cpSync(join(dir, "backups"), join(target.dir, "backups"), {
    recursive: true,
  });
  const media = join(target.dir, "media"),
    other = fs.mkdtempSync(join(tmpdir(), "external-"));
  fs.symlinkSync(other, media, "junction");
  assert.throws(() => restoreBackup(target.db, target.dir, b.id), /目录/);
  assert.deepEqual(fs.readdirSync(other), []);
  fs.unlinkSync(media);
  // The clip is copied last. Conflict here must undo earlier file copies
  // as well as the course insert, without deleting this pre-existing clip.
  fs.writeFileSync(join(target.dir, "files", c.clips[0].image), "本机已有截屏");
  assert.throws(() => restoreBackup(target.db, target.dir, b.id), /冲突/);
  assert.deepEqual(rows(target.db), []);
  assert.deepEqual(fs.readdirSync(join(target.dir, "files")), [
    c.clips[0].image,
  ]);
  assert.equal(
    fs.readFileSync(join(target.dir, "files", c.clips[0].image), "utf8"),
    "本机已有截屏",
  );
  assert(!fs.existsSync(join(media, c.files[0].id, "meta.json")));
  fs.writeFileSync(join(target.dir, "files", c.clips[0].image), "截图");
  target.db.exec(
    "CREATE TRIGGER prevent BEFORE INSERT ON courses BEGIN SELECT RAISE(ABORT,'stop'); END",
  );
  assert.throws(() => restoreBackup(target.db, target.dir, b.id));
  assert.deepEqual(rows(target.db), []);
  assert.deepEqual(fs.readdirSync(join(target.dir, "files")), [
    c.clips[0].image,
  ]);
});
