import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
// Conservative peak, uncached CNY rates per million tokens, 2026-12-28.
// Local estimates, not a financial statement. Keep ambiguous requests reserved.
let file, ledger;
const today = () => new Date(Date.now() + 28800000).toISOString().slice(0, 10);
export function startMeter(dir) {
  file = join(dir, "meter.local");
  ledger = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
}
function save() {
  if (!file) return;
  writeFileSync(file + ".tmp", JSON.stringify(ledger));
  renameSync(file + ".tmp", file);
}
export function usage() {
  const day = today();
  return {
    ...(ledger?.[day] || {
      input: 0,
      output: 0,
      calls: 0,
      searches: 0,
      cost: 0,
      reserved: 0,
    }),
    day,
  };
}
export function reserve(model, body, cap) {
  const web = model === "search",
    pro = model === "deepseek-v4-pro";
  const price = (input, output) =>
    web ? 0.005 : (input * (pro ? 9 : 2) + output * (pro ? 27 : 8)) / 1e6;
  const max = price(
    Buffer.byteLength(JSON.stringify(body)) + 256,
    body.max_tokens || 0,
  );
  const state = usage();
  if (state.cost + state.reserved + max > cap)
    throw Error("今日云端预估预算不足，本次未请求。请调整模型设置或切换本地。");
  state.reserved += max;
  ledger ??= {};
  ledger[state.day] = state;
  save();
  let done = false;
  return (used, failed = false) => {
    if (done) return;
    done = true;
    const row = ledger[state.day];
    row.reserved = Math.max(0, row.reserved - max);
    if (!failed) {
      const input = used?.prompt_tokens,
        output = used?.completion_tokens;
      if (web) row.searches++;
      else row.calls++;
      if (
        web ||
        (Number.isSafeInteger(input) &&
          Number.isSafeInteger(output) &&
          input >= 0 &&
          output >= 0)
      ) {
        row.input += input || 0;
        row.output += output || 0;
        row.cost += price(input, output);
      } else row.cost += max;
    }
    save();
  };
}
