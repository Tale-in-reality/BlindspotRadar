import { spawn } from "node:child_process";
export function region(image) {
  return analyze(image, "src/region.py");
}
export function automaton(image) {
  return analyze(image, "src/automaton.py");
}
function analyze(image, script) {
  if (process.env.RADAR_PORTABLE === "lite") throw Error("图片选区识别请使用完整版。");
  if (
    typeof image !== "string" ||
    !/^data:image\/png;base64,[a-z0-9+/=]+$/i.test(image)
  )
    throw Error("选区无效");
  return new Promise((resolve, reject) => {
    const p = spawn(".venv/Scripts/python.exe", ["-X", "utf8", script], {
      windowsHide: true,
      timeout: 120000,
    });
    let content = "";
    p.stdout.setEncoding("utf8").on("data", (s) => (content += s));
    p.stderr.resume();
    p.on("error", reject);
    p.stdin.on("error", reject);
    p.on("close", (code) => {
      try {
        if (code !== 0) throw Error("识别失败，请缩小图片或安装 OCR 依赖");
        resolve(JSON.parse(content));
      } catch (e) {
        reject(e);
      }
    });
    p.stdin.end(image.split(",")[1]);
  });
}
