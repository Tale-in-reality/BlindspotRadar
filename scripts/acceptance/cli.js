import { readFileSync } from "node:fs";
import { RecordError } from "./record.js";
import { retrievalReport, retrievalTemplate } from "./retrieval.js";
import { studyReport, studyTemplate } from "./study.js";

// Stdin only. No automatic file discovery, application imports, logging or persistence.
const [mode, option, ...extra] = process.argv.slice(2);
const commands = new Map([["study", [studyTemplate, studyReport]], ["retrieval", [retrievalTemplate, retrievalReport]]]);
try {
  if (!commands.has(mode) || (option !== undefined && option !== "--template") || extra.length) {
    throw new RecordError("用法：node scripts/acceptance/cli.js study|retrieval [--template]；统计时从标准输入读 JSON");
  }
  const [template, summarize] = commands.get(mode);
  const result = option ? template() : summarize(JSON.parse(readFileSync(0, "utf8").replace(/^\uFEFF/, "")));
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  // Some JSON parser errors quote the input. Never echo those messages.
  console.error(error instanceof RecordError ? error.message : "无法处理记录，请检查 UTF-8 JSON 和模板格式");
  process.exitCode = 2;
}
