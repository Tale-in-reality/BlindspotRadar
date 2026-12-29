import { detect, lessonFor, unsupported } from "./methods.js";
import { structuredMethods, structuredLesson, gradeStructured } from "./structured-practice.js";
export const lines = (t) =>
  t
    .split(/[\n。！？；]+/)
    .map((s) => s.trim())
    .filter(Boolean);

// Only form recall questions from substantive sentences. Keep original
// text in the source viewer, including headings, credits and references.
const administration = /^(?:学习形式|课时安排|课程安排|学时安排|学习安排|教学日历|课程资料|课程说明|参考书目?|参考文献|推荐阅读|课程考核|考核方式|课程主要内容|教学目标|先修课程|前导课程|培养学生具备|泛雅平台|课程目录|课程简介|授课信息|主讲教师|课程大纲|联系方式|课程表|课程要求)/;
export function readingCaution(text) {
  const parts=lines(text);
  const first=(parts[0]||"").replace(/^[#*\s]+/,"");
  if(/重点|必考|例题|已知|求出|指的是|是指|定义为|(?:^|[。，：\s])(?:求解|证明)/.test(text))return;
  if(administration.test(first) || (text.length<180 && /(?:19|20)\d\d.{0,12}(?:学期|学年)/.test(text)))
    return "疑似课务或参考资料";
  if(text.length<95 && /^(?:第\s*[0-9一二三四五六七八九十百]+\s*[章讲节篇]|chapter\s*\d+|目录|内容提要)/i.test(first)
    && parts.slice(1).every(p=>p.length<=4) && !/[，；。？:=：]|是|用于|定义|包括/.test(text))
    return "疑似章节标题";
  if (parts.length>=5 && parts.filter(s=>/^(?:[12]\d{3}\s+)?[A-Z][a-z]+(?:\s[A-Z][a-z.]+){1,4}$/.test(s)).length>=parts.length*.65)
    return "疑似名单页";
}
export function teachingLines(text) {
  if(readingCaution(text))return [];
  return lines(text).filter(s=>!/@|https?:|www\.|(?:主讲|任课|授课)(?:人|老师|教师)|联系方式|电子邮件|邮箱|联系电话|ISBN|出版社|版权所有|copyright/i.test(s))
    .map(s=>s.replace(/^[#*\s]+/,"").replace(/^(?:第\s*[0-9一二三四五六七八九十百]+\s*[章讲节篇]|chapter\s*\d+|\d+(?:\.\d+)+\s+)\s*[:：、]?\s*/i,"").trim())
    .filter(s=>s.length>=6 && s.length<=400 &&
      !/^(?:课程)?(?:目录|参考书|参考文献|参考资料|教材信息|课程安排|教学日历|课程考核|内容提要|学时安排|主讲|作者[：:]|第\s*\d+\s*页)/.test(s) &&
      !/^(?:[\d.、\s]+|[a-z ]+\d+|[一二三四五六七八九十]+、.{1,10})$/i.test(s) &&
      (s.length>=12 || /是|指|定义|叫|称|用于|包括|需要|为|当|若|每|表示.{2,}|[:：=→]/.test(s)));
}
function topic(p) {
  let a = lines(p.text)
    .map((s) =>
      s.replace(/^[#\s*]+|^第\s*[\d一二三四五六七八九十]+\s*章\s*/g, "").trim(),
    )
    .filter(Boolean);
  return (a[0] || p.text).split(/[:：，,]/)[0].slice(0, 32);
}
export function guide(pages) {
  let groups = Map.groupBy(pages, (p) => p.ch);
  return [...groups]
    .sort(([a], [b]) => (a ?? 9999) - (b ?? 9999))
    .map(([ch, ps]) => {
      let byId = new Map(ps.map((p) => [p.id, p]));
      let cards = ps
        .map((p) => {
          let score = readingCaution(p.text) ? -1 : /必考|重点|掌握|关键|核心|考点/.test(p.text)
            ? 2
            : /例题|作业|练习|习题/.test(p.name + p.text)
              ? 1
              : 0;
          return {
            id: p.id,
            title: topic(p),
            reason: score<0 ? "仅供查阅" : ["按课件顺序", "包含练习", "原文强调"][score],
            score,
          };
        })
        .sort((a, b) => b.score - a.score);
      let notes = cards.filter(c=>c.score>=0).slice(0, 6).map((c) => ({
        id: c.id,
        body:
          teachingLines(byId.get(c.id).text)
            .find((s) => s.length >= 12)
            ?.slice(0, 210) || c.title,
      }));
      return {
        name: ch ? "第 " + ch + " 章" : "未标章号",
        cards,
        notes,
        summary:
          "先弄清「" +
          cards[0].title +
          "」讨论的对象，再看" +
          (cards[1]
            ? "「" + cards[1].title + "」与它有什么关系"
            : "它的定义和成立条件") +
          "。",
      };
    });
}
function cache() {
  function q(m, c, b) {
    let index = c + 10 - b,
      tag = m + 10 - c;
    return {
      prompt:
        "主存 " +
        2 ** m +
        " MB，Cache 数据容量 " +
        2 ** c +
        " KB，每块 " +
        2 ** b +
        " B，直接映射、按字节编址（1 KB = 1024 B）。请用数字填写三个字段的位数。",
      fields: ["标记位", "行索引位", "块内偏移位"],
      answers: [tag, index, b].map(String),
      steps: [
        "总地址共 " +
          (m + 20) +
          " 位。减掉行索引和块内偏移：" +
          (m + 20) +
          " − " +
          index +
          " − " +
          b +
          " = " +
          tag +
          " 位。",
        "行数 = 数据容量 ÷ 块大小。" +
          2 ** c +
          " KB = 2^" +
          (c + 10) +
          " B，除以 2^" +
          b +
          " 得 2^" +
          index +
          " 行，需要 " +
          index +
          " 位索引。",
        "偏移指明块内第几个字节。" +
          2 ** b +
          " B = 2^" +
          b +
          " B，所以需要 " +
          b +
          " 位。",
      ],
    };
  }
  return {
    concept: "直接映射：把地址拆成三段",
    intro:
      "想象一排有编号的抽屉。行索引决定打开哪个抽屉，标记用来核对里面是不是你要的那份数据，偏移指出具体取哪一个字节。",
    points: [
      "先认单位：按字节编址，2 的 n 次方个字节需要 n 位地址。1 KB = 2¹⁰ B，1 MB = 2²⁰ B。",
      "一个主存块只对应一行。块越大，块内位置越多；Cache 容量固定时，能放的行就越少。",
      "从右到左求偏移、行索引、标记。最后检查三段之和是否等于主存地址位数。",
    ],
    example: q(6, 4, 6),
    questions: [
      [7, 5, 5],
      [5, 3, 6],
      [8, 6, 7],
      [6, 5, 4],
      [9, 4, 5],
      [7, 3, 4],
    ].map((a) => q(...a)),
    source: "本地教学模板 · 按参数计算",
  };
}
function stack() {
  function q(seq, pops) {
    let a = [],
      trace = [],
      i = 0;
    for (let char of seq) {
      a.push(char);
      trace.push(char + " 入栈：" + a.join(" → "));
      if (pops.includes(++i))
        trace.push("弹出 " + a.pop() + "，剩下 " + (a.join(" → ") || "空栈"));
    }
    return {
      prompt:
        "空栈依次执行：" +
        [...seq]
          .flatMap((x, j) =>
            pops.includes(j + 1) ? [x + " 入栈", "弹出栈顶"] : [x + " 入栈"],
          )
          .join("、") +
        "。此时栈顶元素是什么？",
      fields: ["栈顶字母"],
      answers: [a.at(-1)],
      steps: [trace.join("；") + "。最后一个尚未弹出的元素在栈顶。"],
    };
  }
  return {
    concept: "栈：每一步只看当前栈顶",
    intro:
      "把栈看成一摞盘子。放盘子叫入栈，取走最上面一个叫出栈。每次操作只影响顶部。",
    points: [
      "后进先出针对当前还在栈里的元素，不等于整个输入一定倒序输出。",
      "从左到右模拟。入栈就在右端添加字母，弹出时删掉最右边的字母。",
    ],
    example: q("ABC", [3]),
    questions: [
      q("DEFG", [2, 4]),
      q("JKLM", [4]),
      q("RSTU", [2]),
      q("ABCD", [3, 4]),
      q("WXYZ", [2, 3]),
    ],
    source: "本地教学模板 · 逐步模拟",
  };
}
const seg = new Intl.Segmenter("zh", { granularity: "word" });
export function template(method) {
  const lesson =
    method === "cache"
      ? cache()
      : method === "stack"
        ? stack()
        : lessonFor(method);
  return { ...lesson, method };
}
export function local(p, method = detect(p.text)) {
  if (Object.hasOwn(structuredMethods, method)) return structuredLesson(p.text);
  if (method) return template(method);
  return recallLesson(p);
}

export function recallLesson(p) {
  if (
    unsupported(p.text.normalize("NFKC")) ||
    /cache|高速缓[冲存]/i.test(p.text)
  )
    return null;
  let sentences = teachingLines(p.text);
  let pairs = [],
    qs = [];
  for (let s of sentences) {
    let m = s.match(/^(.{2,20}?)(?:是指|指的是|称为|是|指|[:：])(.{4,})$/);
    if (m && !/^(重点|注|例题|题目|注意|要求|提示|例\s*\d*)$/.test(m[1]) && !m[2].includes(m[1])) {
      let [, t, d] = m;
      pairs.push([t, d]);
      qs.push({
        prompt: "根据原文，“" + d + "”对应哪个术语？",
        fields: ["原文术语"],
        answers: [t],
        steps: [
          "定位定义中的对象和特征。原文把「" +
            t +
            "」与「" +
            d +
            "」联系起来。",
        ],
      });
    }
  }
  for (let s of sentences) {
    let tokens = [
      ...new Set(
        [...seg.segment(s)]
          .filter(
            (x) =>
              x.isWordLike &&
              x.segment.length >= 2 &&
              !/^(可以|一个|我们|通过|进行|其中|需要|就是|或者|以及|主要|这些|不同|由于|如果|称为|使用|通常|时候|具有|对于|因为|所以|因此|表示|这种|根据)$/.test(
                x.segment,
              ),
          )
          .map((x) => x.segment),
      ),
    ].sort((a, b) => b.length - a.length);
    for (let word of tokens
      .filter(
        (t) =>
          !/^(重点|遇到|检查|本次|构造|产生|测试|章节|复习|说明|掌握|注意|计算|要求|以及)$/.test(
            t,
          ),
      )
      .slice(0, 3))
      qs.push({
        prompt: "按资料原词补全：" + s.replaceAll(word, "____"),
        fields: ["空缺原词"],
        answers: [word],
        steps: [
          "找出空格前后的限定词，再还原整句：「" +
            s +
            "」。此处原词为「" +
            word +
            "」。",
        ],
      });
  }
  const pool = qs.filter(
    (x, i) => qs.findIndex((y) => y.answers[0] === x.answers[0]) === i,
  );
  if (pool.length < 3) return null;
  const first = pairs[0];
  return {
    concept: topic(p),
    intro: first
      ? "先分清名称和含义。这里讨论的是「" +
        first[0] +
        "」。它的关键特征是：" +
        first[1] +
        "。"
      : "先读下面的原句，圈出对象、条件和结论。合上资料后，试着用原文的关键词复述。",
    points: [
      ...new Set([...pairs.map(([t, d]) => t + " → " + d), ...sentences]),
    ].slice(0, 5),
    example: pool[0],
    questions: pool.slice(1, 12),
    method: "recall",
    source: "本地原文提取 · 仅验证术语回忆，不代表掌握应用",
  };
}
function norm(x, kind) {
  let s = String(x).normalize("NFKC").trim().replace(/\s+/g, "");
  if (kind === "set") {
    const terms = s.replace(/^\{(.*)\}$/, "$1").split(/[,、]/);
    return [...new Set(terms)].sort().join(",");
  }
  if (kind === "statePath") return s.replace(/->/g,"→");
  if (kind === "grammar") return s;

  return /^-?\d{1,12}(?:\.\d{1,10})?$/.test(s) ? String(Number(s)) : s;
}
export function grade(q, answers) {
  if (q.structured) return gradeStructured(q, answers);
  if (q.fields?.includes("答案（数字不写单位，术语按原文）") || q.unverified)
    throw Error("这道题未经核验，请切换到本地练习");
  if (
    !Array.isArray(answers) ||
    answers.length !== q.answers.length ||
    answers.some((a) => typeof a !== "string" || !norm(a) || a.length > 300)
  )
    throw Error("请填写所有答案");
  return q.answers.flatMap((v, i) =>
    norm(v, q.kind) === norm(answers[i], q.kind)
      ? []
      : [{ name: q.fields[i], answer: v, given: answers[i], help: q.steps[i] }],
  );
}
