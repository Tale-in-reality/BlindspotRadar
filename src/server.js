import { region } from "./region.js";
import { diagram } from "./diagram.js";
import { ingest, rebuild, getMedia } from "./intake.js";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { mkdirSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { aiLesson, aiOverview } from "./model.js";
import { guide, local, grade } from "./learn.js";
if (existsSync(".env")) process.loadEnvFile(".env");
const port = Number(process.env.PORT || 4321),
  host = "127.0.0.1:" + port,
  dir = process.env.STUDY_DATA || "data";
mkdirSync(join(dir, "files"), { recursive: true });
const db = new DatabaseSync(join(dir, "study.sqlite"));
db.exec(
  "CREATE TABLE IF NOT EXISTS courses(id TEXT PRIMARY KEY, updated INTEGER, content TEXT)",
);
const save = db.prepare("INSERT OR REPLACE INTO courses VALUES(?,?,?)");
const read = (id) =>
  JSON.parse(
    db.prepare("SELECT content FROM courses WHERE id=?").get(id)?.content ||
      "null",
  );
function persist(c) {
  c.version++;
  save.run(c.id, Date.now(), JSON.stringify(c));
}
function view(c) {
  const lesson = c.lessons[c.active];
  const i = lesson?.index || 0;
  const q = lesson?.questions[i % lesson.questions.length];
  return {
    ...c,
    clips: c.clips?.filter(
      (x) => !c.files.some((f) => f.hold && f.id === x.file),
    ),
    files: c.files.map(({ results, ...meta }) => ({
      ...meta,
      parts: results.length,
    })),
    lessons: undefined,
    lesson: lesson
      ? {
          ...lesson,
          questions: undefined,
          question: q ? { prompt: q.prompt, fields: q.fields } : null,
          repeat: i >= lesson.questions.length,
        }
      : null,
  };
}
async function upload(r) {
  let start = Date.now();
  let form = await new Request("http://" + host, {
    method: "POST",
    headers: r.headers,
    body: r,
    duplex: "half",
  }).formData();
  const name = String(form.get("name") || "")
    .trim()
    .slice(0, 90);
  if (!name) throw Error("请填写课程名");
  let scope = String(form.get("scope") || "").slice(0, 500),
    items = form.getAll("files");
  if (form.has("demo"))
    items = [
      new File(
        [readFileSync("examples/计算机组成原理.txt")],
        "计算机组成原理.txt",
      ),
    ];
  if (!items.length || items.length > 40) throw Error("请选择 1～40 个文件");
  const append = form.get("course");
  let c = append
    ? read(append)
    : {
        id: randomUUID(),
        version: 0,
        name,
        scope,
        start,
        files: [],
        lessons: {},
        history: [],
        groups: [],
        active: null,
      };

  if (!c || (append && Number(form.get("version")) !== c.version))
    throw Error("资料已更新，请刷新");
  const paths = JSON.parse(form.get("paths") || "[]");
  await ingest(
    dir,
    c,
    items.map((f, i) => ({
      name: String(paths[i] || f.name).slice(0, 500),
      source: String(form.get("source") || "本地").slice(0, 40),
      arrayBuffer: () => f.arrayBuffer(),
    })),
  );
  if (append && read(c.id).version !== c.version)
    throw Error("资料已更新，请刷新");
  rebuild(c);
  persist(c);
  return view(c);
}
async function update(c, b) {
  const p = Number.isInteger(b.id) ? c.pages[b.id] : null,
    L = c.lessons[c.active];
  switch (b.action) {
    case "overview": {
      if (!c.groups.length) throw Error("请确认范围");
      try {
        c.overview = await aiOverview(c);
      } catch {
        throw Error(
          "模型生成导读失败，请确认本地 Ollama 可用，或先使用资料摘要。",
        );
      }
      break;
    }
    case "scope":
      c.overview = null;
      c.scope = String(b.scope).slice(0, 500);

      rebuild(c, true);
      break;
    case "region":
      return await region(b.image);
    case "vision":
      return await diagram(b.image, b.task);
    case "manage": {
      let f = c.files.find((f) => f.id === b.file && !f.duplicate);
      if (!f) throw Error("文件不存在");
      if (f.hold && b.op !== "hold") throw Error("请先恢复资料");
      if (b.op === "edit") {
        let line = f.results[b.index];
        if (!line || typeof b.text !== "string" || b.text.length > 20000)
          throw Error("文字过长或页不存在");
        line.text = b.text;
        line.checked = true;
      } else if (b.op === "hold") {
        f.hold = !f.hold;
      } else if (b.op === "main") {
        f.main = !f.main;
      } else if (b.op === "chapter" && /^\d{0,3}$/.test(String(b.value)))
        f.chapter = b.value;
      else if (b.op === "retry" && f.failed) {
        let bytes = readFileSync(join(dir, "files", f.id));
        c.files = c.files.filter((x) => x.id !== f.id);
        await ingest(dir, c, [
          {
            name: f.path || f.name,
            source: f.source,
            arrayBuffer: () => bytes,
          },
        ]);
      } else if (b.op === "card") {
        if (
          !f.results[b.index] ||
          typeof b.text !== "string" ||
          !b.text.trim() ||
          b.text.length > 12000
        )
          throw Error("请填写卡片内容");
        if (
          b.image &&
          !/^data:image\/png;base64,[a-zA-Z0-9+/=]+$/.test(b.image)
        )
          throw Error("图像不合法");
        c.clips ??= [];
        const image = b.image ? randomUUID() : null;
        if (image)
          writeFileSync(
            join(dir, "files", image),
            Buffer.from(b.image.split(",")[1], "base64"),
          );
        c.clips.push({
          id: randomUUID(),
          file: f.id,
          loc: f.results[b.index].loc,
          physical: Number(b.physical) || null,
          index: b.index,
          image,
          text: b.text,
          type: b.type === "题目" ? "题目" : "知识卡",
          answer: String(b.answer || "").slice(0, 3000),
          mine: String(b.mine || "").slice(0, 2000),
          comment: String(b.comment || "").slice(0, 3000),
          source: f.name,
        });
      } else throw Error("无效操作");
      if (b.op !== "card") rebuild(c, b.op === "chapter");
      break;
    }
    case "confirm":
      if (!Array.isArray(b.ids)) throw Error("请选择章节");
      {
        let ids = new Set(b.ids);
        c.overview = null;
        for (let p of c.pages) p.on = ids.has(p.id);
        c.groups = guide(c.pages.filter((p) => p.on));
        if (!c.groups.length) throw Error("至少纳入一段可读资料");
        c.active = null;
      }
      break;
    case "open":
    case "ai": {
      if (!c.groups.length || !p?.on) throw Error("请先确认范围");
      let l = c.lessons[p.id];
      if (!l || b.action === "ai") {
        let material;
        if (b.action === "ai") {
          try {
            material = await aiLesson(p);
          } catch (e) {
            throw Error(
              "AI 生成未成功，请检查模型设置或继续本地学习。" +
                (e.message.startsWith("AI 服务") ? e.message : ""),
            );
          }
        } else material = local(p);
        if (!material)
          material = {
            concept: "原文阅读",
            intro:
              "本段文字不足以生成可核对的练习。请换一段正文，或配置模型后使用 AI 精讲。",
            points: [p.text],
            questions: [],
            source: "仅阅读",
          };
        c.lessons[p.id] = { ...material, index: 0, stage: "lesson" };
      }
      c.active = p.id;
      if (c.lessons[p.id].questions.length) c.first ??= Date.now();
      break;
    }
    case "practice":
      if (!L?.questions.length || L.stage !== "lesson")
        throw Error("请从讲解进入练习");
      L.stage = "practice";
      break;
    case "answer": {
      if (L?.stage !== "practice") throw Error("请勿重复提交");
      let q = L.questions[L.index % L.questions.length],
        errors = grade(q, b.answers);
      L.result = { errors, answers: b.answers, correct: q.answers };
      c.history.push({
        ...L.result,
        id: c.active,
        title: L.concept,
        prompt: q.prompt,
        at: Date.now(),
        repeat: L.index >= L.questions.length,
      });
      L.stage = "result";
      break;
    }
    case "review":
      if (!L) throw Error("未选课程");
      if (L.stage === "result") L.index++;
      L.stage = "lesson";
      break;
    case "next":
      if (L?.stage !== "result") throw Error("请先提交答案");
      L.index++;
      L.stage = "practice";
      break;
    default:
      throw Error("未知操作");
  }
  if (read(c.id).version !== b.version) throw Error("进度已更新，请刷新页面");
  persist(c);
  return view(c);
}
const assets = {
  "/": ["index.html", "text/html"],
  "/library": ["library.html", "text/html"],
  "/library.js": ["library.js", "text/javascript"],
  "/library.css": ["library.css", "text/css"],
  "/app.js": ["app.js", "text/javascript"],
  "/style.css": ["style.css", "text/css"],
};
createServer(async (r, s) => {
  const json = (v, status = 200) => {
    s.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    });
    s.end(JSON.stringify(v));
  };
  try {
    if (
      r.headers.host !== host ||
      (r.headers.origin && r.headers.origin !== "http://" + host)
    )
      throw Error("请用本机启动地址打开");
    const url = new URL(r.url, "http://" + host),
      path = url.pathname;
    if (r.method === "GET") {
      if (Object.hasOwn(assets, path)) {
        let [name, type] = assets[path];
        s.writeHead(200, {
          "Content-Type": type + "; charset=utf-8",
          "Cache-Control": "no-cache",
        });
        return s.end(readFileSync("public/" + name));
      }
      if (path === "/api/list")
        return json({
          ai: !!(process.env.AI_ENDPOINT && process.env.AI_MODEL),
          courses: db
            .prepare(
              "SELECT id, json_extract(content,'$.name') name FROM courses ORDER BY updated DESC",
            )
            .all(),
        });
      if (path === "/api/course") {
        let c = read(url.searchParams.get("id"));
        if (c) return json(view(c));
      }
      if (path === "/api/media") {
        const params = url.searchParams,
          c = read(params.get("course")),
          id = params.get("id"),
          op = params.get("op"),
          i = Number(params.get("page") || 1);
        if (!c || !Number.isInteger(i) || i < 1 || i > 5000)
          throw Error("页码无效");
        const f = c.files.find((x) => x.id === id && !x.duplicate);
        if (!f || (f.hold && op !== "details"))
          throw Error("找不到文件或已隔离");
        if (op === "details")
          return json(
            f.hold ? { ...f, results: [], related: [], match: null } : f,
          );
        if (op === "clip") {
          let item = c.clips?.find(
            (a) => a.file === id && a.image && a.image === params.get("clip"),
          );
          if (!item) throw Error("找不到图片");
          s.writeHead(200, { "Content-Type": "image/png" });
          return s.end(readFileSync(join(dir, "files", item.image)));
        }
        const result = await getMedia(dir, f, i, op);
        if (Buffer.isBuffer(result)) {
          s.writeHead(200, {
            "Content-Type":
              "image/" +
              (result[0] === 255 ? "jpeg" : result[0] === 82 ? "webp" : "png"),
            "X-Content-Type-Options": "nosniff",
          });
          return s.end(result);
        }
        return json(result);
      }
      if (path === "/api/file") {
        let c = read(url.searchParams.get("course")),
          f = c?.files.find(
            (x) =>
              x.id === url.searchParams.get("id") &&
              x.results.length &&
              !x.hold,
          );
        if (f) {
          s.writeHead(200, {
            "Content-Disposition":
              "attachment; filename*=UTF-8''" + encodeURIComponent(f.name),
            "Content-Type": "application/octet-stream",
          });
          return s.end(readFileSync(join(dir, "files", f.id)));
        }
      }
    } else if (r.method === "POST") {
      if (
        !r.headers["content-length"] ||
        Number(r.headers["content-length"]) > 100e6
      )
        throw Error("单批最多 100 MB");
      if (path === "/api/upload") return json(await upload(r));
      if (
        path === "/api/action" &&
        Number(r.headers["content-length"]) < 12e6
      ) {
        let bytes = [];
        for await (let chunk of r) bytes.push(chunk);
        const b = JSON.parse(Buffer.concat(bytes)),
          c = read(b.course);
        if (!c || c.version !== b.version)
          throw Error("进度已变化，请刷新页面");
        return json(await update(c, b));
      }
    }
    json({ error: "未找到" }, 404);
  } catch (e) {
    json({ error: e.message }, 400);
  }
}).listen(port, "127.0.0.1", () => console.log("盲点雷达 http://" + host));
