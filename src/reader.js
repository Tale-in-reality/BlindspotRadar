import { directSteps } from "./tutor.js";
import { verifiedTask } from "./verify-task.js";
import { chapterAliases, hash, roleOf, revision, topicInfo, labelOf } from "./topics.js";
import { methods } from "./methods.js";
import { matches } from "./questions.js";
import { ask } from "./model.js";

export function source(c, p, blocked, file) {
  if (!p?.on || p.unverified || !c.groups.length) return;
  const f = file ?? c.files.find((x) => !x.duplicate && x.id === p.file);
  if (
    !f ||
    f.failed ||
    f.hold ||
    f.overlap ||
    f.duplicate ||
    roleOf(f) === "答案" ||
    blocked(p.text)
  )
    return;
  if (
    p.text.trim().length < 8 ||
    /^(?:课件页|课堂习题).*见配图/.test(p.text.trim())
  )
    return;
  return p.text.slice(0, 1600);
}

const specialized = [
  [
    /消除.{0,20}左递归/,
    "消除左递归",
    "分出递归与非递归分支，检查递归是否消失。",
  ],
  [
    /(?:提取|消除).{0,10}左公共因子/,
    "提取左公共因子",
    "圈出相同开头，只把不同的尾部放入新分支。",
  ],
  [
    /构造SELECT/i,
    "构造 SELECT 集",
    "逐条检查候选式能否推出空串，再决定是否并入 FOLLOW。",
  ],
  [
    /给出输入串.*LL/i,
    "预测分析过程",
    "按输入符号查表，记录栈、剩余输入和使用的产生式。",
  ],
  [
    /^(?![\s\S]*分析表)(?=[\s\S]*LL\s*[(（]1[）)])(?=[\s\S]*(?:验证|证明|是否|判断|吗|说明))/i,
    "LL(1) 条件判定",
    "分别列出同一左部各候选式的 SELECT 集，检查是否两两不交。",
  ],
  [
    /^(?![\s\S]*FOLLOW)(?=[\s\S]*FIRST)(?=[\s\S]*(?:求|给出|构造))/i,
    "求 FIRST 集",
    "从左到右检查可空前缀；整串可空才加入空串。",
  ],
  [
    /^(?![\s\S]*FIRST)(?=[\s\S]*FOLLOW)(?=[\s\S]*(?:求|给出|构造))/i,
    "求 FOLLOW 集",
    "查看紧随其后的串，后缀可空时传递左部 FOLLOW，迭代至稳定。",
  ],
];
const cues = [
  [/比较|区别|异同|对比|区分|辨析/, "比较", "按同一维度分别列出条件与结论。"],
  [/证明|试证/, "证明", "写出前提和待证结论，逐步标注依据。"],
  [/计算|求出|求解|算出|求值/, "计算", "列已知量与单位，选公式，代入后反算。"],
  [/构造|设计|画出|绘制/, "构造", "明确输入输出，再用边界例子检验结果。"],
  [/判断|是否|正确的是|错误的是/, "判断", "找必要条件，再尝试构造反例。"],
  [/解释|简述|说明|为什么|什么是/, "解释", "先定义对象，再说明条件和因果。"],
];
const task =
  /[?？]|选择题|填空题|简答题|练习|习题|例题|单选|多选|试求|试写|试画|试述|请|求出|试证|判断|画出|简述|证明|求解|计算下列|计算题|如何|写出|试推导|构造下列|比较下列|计算.{0,16}[，。]|求值/;
function features(text) {
  const words =
    text
      .normalize("NFKC")
      .toLowerCase()
      .replace(
        /(?:简答题|单选题|选择题|下列|以下|其中|正确|错误|的是|计算|比较|简述|什么是|请问|判断|是否|试求|答案|题目)/gu,
        " ",
      )
      .match(/[a-z]{2,}|[一-龥]{2,}/g) || [];
  return new Set(
    words
      .flatMap((w) =>
        /^[a-z]/.test(w)
          ? [w]
          : Array.from({ length: w.length - 1 }, (_, i) => w.slice(i, i + 2)),
      )
      .slice(0, 80),
  );
}
// Use a fixed representative and inverted index: avoid chaining unrelated
// tasks through a single broad question, and never merge on format alone.
function cluster(rows) {
  const index = new Map(),
    groups = [];
  for (const { p, topic } of rows) {
    const specific = specialized.find(([re]) => re.test(p.text));
    const cue = specific || cues.find(([re]) => re.test(p.text));
    const method = !specific && topic.method && methods[topic.method];
    const kind = specific ? cue[1] : method ? method[0] : cue?.[1] || "待辨析";
    const tokens = features(
        p.text
          .slice(0, 300)
          .replace(/(?:求出|算出|求解|计算出)/g, "计算")
          .replace(/(?:对比|区分|辨析)/g, "比较")
          .replace(/(?:高速缓冲存储器|快速缓存|高速缓存)/g, "Cache")
          .replace(/(?:先进先出|先入先出)/g, "FIFO")
          .replace(/(?:假脱机)/g, "SPOOLing"),
      ),
      counts = new Map();
    const keys =
      specific || method
        ? ["!" + kind]
        : [...tokens].map((w) => kind + ":" + w);
    for (const key of keys)
      for (const g of index.get(key) || [])
        counts.set(g, (counts.get(g) || 0) + 1);
    let group,
      best = 0;
    for (const [g, n] of counts) {
      const score = n / (g.size + keys.length - n);
      if (
        score > best &&
        (method ||
          specific ||
          (n >= 2 && score >= 0.22) ||
          (score === 1 && n > 0))
      ) {
        group = g;
        best = score;
      }
    }
    if (!group) {
      group = {
        name: method || specific ? kind : kind + " · " + topic.name,
        tip: method
          ? method[3]
          : cue?.[2] || "先标出题目要求和限制，再与原文对照。",
        ids: [],
        size: keys.length,
      };
      groups.push(group);
      for (const key of keys) {
        if (!index.has(key)) index.set(key, []);
        const list = index.get(key);
        if (list.length < 80) list.push(group);
      }
    }
    group.ids.push(p.id);
  }
  return groups.sort((a, b) => b.ids.length - a.ids.length);
}

// Recheck cached model drafts too: an earlier bad derivation must not survive reload.
function groundedLesson(c, rows, lesson, blocked) {
  if (!lesson || blocked(JSON.stringify(lesson))) return;
  const texts = rows.map((r) => c.pages[r.id].text.slice(0, 350));
  const out = { ...lesson };
  if (texts.some((t) => directSteps(t))) {
    out.steps =
      "消除直接左递归：把能结束递归的分支放在原符号下，用新符号表示重复后缀。再检查公共前缀。";
    out.example =
      "本地演算（另举一例）：" +
      directSteps("消除左递归\nA→Aa|b") +
      "。从 b 出发，每重复一次就追加一个 a。";
    out.pitfall = "这一步不能消除间接左递归，也不能保证适用于预测分析。";
    if (texts.some((t) => /LL[（(]1|FOLLOW/.test(t))) {
      out.steps +=
        " FIRST 记录能出现在串首的终结符，可空时含 ε；FOLLOW 记录能紧跟非终结符的终结符或结束标记。每个候选式先取 FIRST 去掉 ε，可空时再并入左部 FOLLOW，得到 SELECT。";
      out.pitfall +=
        " 判断 LL(1) 要看同一左部不同候选式的 SELECT 是否两两不交。";
    }
  } else if (texts.length === 1) {
    const ordered = texts[0].match(
      /(?:^|\n)[（(]1[)）][\s\S]*?\n[（(]2[)）][^\n]*/,
    )?.[0];
    if (ordered && /请求打印/.test(ordered))
      out.steps = "原文步骤：" + ordered.trim();
  }
  if (
    !blocked(JSON.stringify(out)) &&
    !Object.values(out).some((x) => typeof x === "string" && matches(x).length)
  )
    return out;
}
// Preserve only citations that can be located again in the current chunk.
function citations(c, rows, notes, blocked) {
  if (!notes?.length) return [];
  const raw = rows.map((r) => c.pages[r.id].text).join("\n");
  const refs = [];
  for (const [i, note] of notes.entries()) {
    const start = Math.max(0, i * 2200 - 60);
    const offset = raw.indexOf(note.quote, start);
    if (
      offset < 0 ||
      offset + note.quote.length > (i + 1) * 2200 ||
      blocked(note.quote) ||
      matches(note.quote).length
    )
      continue;
    let pos = 0;
    const ids = [];
    for (const r of rows) {
      const end = pos + c.pages[r.id].text.length;
      if (end > offset && pos < offset + note.quote.length) ids.push(r.id);
      pos = end + 1;
    }
    if (ids.length) refs.push({ chunk: i + 1, ids, quote: note.quote });
  }
  return refs;
}

export function syllabus(c, blocked) {
  if (!c.groups.length) return;
  const files = new Map(
      c.files.filter((f) => !f.duplicate).map((f) => [f.id, f]),
    ),
    aliases=chapterAliases(c),
    items = [],
    seen = new Set(),
    questions = [];
  for (const p of c.pages) {
    const text = source(c, p, blocked, files.get(p.file));
    if (!text || matches(p.text).length) continue;
    const role = roleOf(files.get(p.file)),
      topic = topicInfo(c, p, aliases);
    const heading = text
      .slice(0, 160)
      .match(/^[ \t]*\d+(?:\.\d+){1,2}[ \t]*([\p{L}][^\n]{1,29})$/mu);
    if (heading && !topic.method && !labelOf(c, p))
      topic.name = heading[1].trim();
    if (topic.name.includes("简答题"))
      topic.name = text.split("\n")[1]?.slice(0, 26) || topic.name;
    const exercise =
      ["作业", "试卷"].includes(role) ||
      task.test(text.replace(/哪位同学来.*[？?]?/g, ""));

    const stamp = hash(p.ch, p.text.trim());
    if (seen.has(stamp)) continue;
    seen.add(stamp);
    if (exercise) questions.push({ p, topic });
    const lines = text
      .split(/[。\n]/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 8);
    const body =
      lines.find((s) =>
        /定义|称为|是指|作用是|包括|步骤|首先|原理|用于/.test(s),
      ) ||
      lines[0] ||
      text;
    const rank = exercise
      ? 3
      : /例\s*\d|例如|举例/.test(text)
        ? 2
        : /定义|基本概念|称为|是指|概述/.test(text)
          ? 0
          : 1;
    items.push({
      subheading: Boolean(heading && /\d+\.\d+\.\d+/.test(heading[0])),
      canVerify: Boolean(
        verifiedTask(text, c.tutorials?.[revision(p)]?.exercises),
      ),
      id: p.id,
      ch: p.ch ?? null,
      rank,
      title: topic.name,
      excerpt: body.slice(0, 180),
    });
  }
  const chapters = [],
    definitions = [];
  for (const [ch, parts] of [...Map.groupBy(items, (x) => x.ch)].sort(
    ([a], [b]) => (a ?? Infinity) - (b ?? Infinity),
  )) {
    // Retain lecture order: a later definition may depend on an earlier example.
    // Do not tear numbered lab instructions away from their explanations.
    if (!parts.some((r) => r.subheading))
      parts.sort((a, b) => Number(a.rank === 3) - Number(b.rank === 3));
    const sections = [];
    for (let i = 0; i < parts.length;) {
      const stop = parts.slice(i + 1, i + 8).findIndex((r) => r.subheading);
      const rows = parts.slice(i, i + (stop < 0 ? 8 : stop + 1)),
        prev = parts[i - 1];
      const earlier = sections.at(-1) ?? chapters.at(-1)?.sections.at(-1);
      const recap = earlier?.rows.filter((r) => r.rank !== 3).slice(0, 2) ?? [];
      const body = rows.map((r) => c.pages[r.id].text).join("\n");
      const background = [],
        ambiguous = [];
      const known = new Set();
      for (const def of definitions) {
        if (known.has(def.term) || !body.includes(def.term)) continue;
        known.add(def.term);
        if (
          definitions.some(
            (other) => other.term === def.term && other.quote !== def.quote,
          )
        ) {
          ambiguous.push(def.term);
          continue;
        }
        background.push(def);
        if (background.length >= 4) break;
      }
      const key = hash(
        ...(earlier
          ? [
              "reader2",
              earlier.rows.at(-1).title,
              recap.map((r) => revision(c.pages[r.id])),
              background.map((d) => [d.term, revision(c.pages[d.id])]),
            ]
          : ["reader1"]),
        prev && [revision(c.pages[prev.id]), prev.title],
        rows.map((r) => [revision(c.pages[r.id]), r.rank, r.title]),
      );
      const requirements = [];
      for (const r of rows) {
        for (const sentence of c.pages[r.id].text.split(/[。；！？\n]/u)) {
          const quote = sentence.trim();
          if (
            quote.length < 7 ||
            quote.length > 200 ||
            /无需|不必|不需要|不是前提|不依赖/.test(quote)
          )
            continue;
          const kind = /前提条件是|必要条件是|成立的前提|适用条件[:：]/.test(
            quote,
          )
            ? "适用条件"
            : /需先掌握|先学会|前置知识[:：]|需要先理解|先理解|必须掌握/.test(
                  quote,
                )
              ? "先修要求"
              : /在.{2,18}的基础上|以.{2,28}为基础/.test(quote)
                ? "方法基础"
                : null;
          if (kind && requirements.length < 6)
            requirements.push({ id: r.id, kind, quote });
        }
      }
      const lesson = c.reader?.[key];
      const chars = rows.reduce(
        (n, r) => n + c.pages[r.id].text.length,
        rows.length - 1,
      );
      const chunks = chars <= 2200 ? 0 : Math.ceil(chars / 2200);
      const notes = c.readNotes?.[key] || [];
      sections.push({
        key,
        chars,
        chunks,
        done: notes.length,
        citations: citations(
          c,
          rows,
          notes.length ? notes : lesson?.citations,
          blocked,
        ),
        rows,
        bridge: prev?.title || earlier?.rows.at(-1)?.title,
        recap: recap.map((r) => ({
          id: r.id,
          title: r.title,
          excerpt: r.excerpt.slice(0, 100),
        })),
        background,
        ambiguous,
        requirements,
        lesson: groundedLesson(c, rows, lesson, blocked),
      });
      for (const row of rows) {
        if (row.rank === 3) continue;
        for (const line of c.pages[row.id].text.split(/[。；\n]/u)) {
          const m = line
            .trim()
            .match(
              /^([\p{L}][\p{L}\d]{1,15})(?:是指|指的是|是由|是将|称为|定义为|简称为|表示|是一个|是一种|：)(.{5,})/u,
            );
          if (
            m &&
            !/^(?:方法|步骤|说明|注意|要求|定义|例如|总结|答案|原因|问题|特点|作用)$/.test(
              m[1],
            ) &&
            definitions.length < 1200
          )
            definitions.unshift({
              term: m[1],
              id: row.id,
              quote: line.trim().slice(0, 140),
            });
        }
      }
      i += rows.length;
    }
    chapters.push({ name: ch ? "第 " + ch + " 章" : "未标章号", sections });
  }
  const owners = new Map(),
    dependencies = [];
  for (const { sections } of chapters)
    for (const section of sections) {
      for (const d of section.background)
        dependencies.push({
          prerequisite: section.requirements.find(
            (r) =>
              r.kind === "先修要求" &&
              r.quote.includes(d.term) &&
              /(?:需先掌握|先学会|前置知识[:：]|需要先理解|先理解|必须掌握)\s*$/.test(
                r.quote.split(d.term)[0],
              ),
          )?.quote,
          from: owners.get(d.id),
          to: section.key,
          term: d.term,
          id: d.id,
        });
      for (const row of section.rows) owners.set(row.id, section.key);
    }
  return {
    chapters,
    dependencies,
    clusters: cluster(questions),
    count: items.length,
  };
}

export async function writeSection(c, key, blocked, deep = false) {
  const sections = syllabus(c, blocked).chapters.flatMap((x) => x.sections);
  const section = sections.find((s) => s.key === key);
  if (!section) throw Error("章节已变化，请刷新");
  if (section.lesson && (!deep || section.lesson.deep)) return;
  const notes = ((c.readNotes ??= {})[key] ??= []);
  if (deep && section.chunks) {
    if (section.chunks > 24)
      throw Error("本节过长，请先拆分资料（每节最多 52800 字符）");
    const raw = section.rows.map((r) => c.pages[r.id].text).join("\n");
    if (notes.length < section.chunks) {
      const fragment = raw.slice(
        Math.max(0, notes.length * 2200 - 60),
        (notes.length + 1) * 2200,
      );
      const note = await ask(
        "按顺序概括这一块教材，保留公式、条件、术语别名和操作，开头或结尾残缺不要补写。summary 限120字；quote 逐字摘录一处连续原文（6到50字，短片段可整体引用）。",
        fragment,
        {
          type: "object",
          properties: {
            summary: { type: "string" },
            quote: { type: "string" },
          },
          required: ["summary", "quote"],
        },
        480,
      );
      if (
        typeof note?.summary !== "string" ||
        !note.summary.trim() ||
        note.summary.length > 240 ||
        typeof note.quote !== "string" ||
        note.quote.length > 80 ||
        matches(note.quote).length ||
        note.quote.trim().length < Math.min(6, fragment.trim().length) ||
        !fragment.includes(note.quote) ||
        blocked(JSON.stringify(note)) ||
        matches(note.summary).length
      )
        throw Error("分块摘要或引文无法核实，请重试");
      notes.push({ summary: note.summary, quote: note.quote });
      return;
    }
    if (blocked(JSON.stringify(notes))) throw Error("资料隔离范围已变化");
  }
  const fields = ["goal", "basics", "steps", "example", "pitfall", "recall"];
  const schema = {
    type: "object",
    required: fields,
    properties: Object.fromEntries(fields.map((k) => [k, { type: "string" }])),
    additionalProperties: false,
  };
  const input = {
    上节末主题: section.bridge,
    上节原文: section.recap.map((r) => r.excerpt),
    已出现的术语: section.background.map((d) => d.quote),
    本节:
      deep && section.chunks
        ? notes
        : section.rows.map((r) => ({
            主题: r.title,
            正文: deep ? c.pages[r.id].text : c.pages[r.id].text.slice(0, 350),
          })),
  };
  const result = await ask(
    "把本节全部材料串成连贯速成教材，面向没听过课的人，不按页罗列。goal写要解决的实际问题，basics先用一句话衔接上节与本节，若无依赖就说明新起点，不得编造关系。再从零解释首次出现的术语、符号，保留老师记号，未提供上节时不得假设学过任何内容，steps从原因到操作逐步讲解，example用简单新例演示，不解作业原题，pitfall给反例与适用边界，recall给一道闭卷复述问题。若只有题干，明确缺少依据，不能编造老师答案。每项最多150字。",
    JSON.stringify(input),
    schema,
    1200,
  );
  if (
    !result ||
    fields.some(
      (k) =>
        typeof result[k] !== "string" ||
        !result[k].trim() ||
        result[k].length > 650,
    )
  )
    throw Error("本节讲解不完整，请重试");
  const lesson = Object.fromEntries(fields.map((k) => [k, result[k].trim()]));
  if (
    blocked(JSON.stringify(lesson)) ||
    fields.some((k) => matches(lesson[k]).length)
  )
    throw Error("与保留题或本地题库重叠");
  c.reader = Object.fromEntries(
    sections.filter((s) => s.lesson).map((s) => [s.key, s.lesson]),
  );
  const safe = groundedLesson(c, section.rows, lesson, blocked);
  if (!safe) throw Error("结果与保留题重叠");
  if (deep) {
    safe.deep = true;
    if (notes.length) safe.citations = notes.map(({ quote }) => ({ quote }));
    delete c.readNotes[key];
  }
  c.reader[key] = safe;
}
