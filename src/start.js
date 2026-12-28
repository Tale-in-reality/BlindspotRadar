import { spawn } from "node:child_process";
import { initialize } from "./runtime.js";
import { setTimeout as sleep } from "node:timers/promises";
const { dev, test, port } = initialize();
const url = "http://127.0.0.1:" + port;
async function available(u) {
  try {
    return (await fetch(u, { signal: AbortSignal.timeout(1200) })).ok;
  } catch {
    return false;
  }
}
function open() {
  if (process.argv.includes("--open") && process.platform === "win32") {
    const child = spawn("rundll32.exe", ["url.dll,FileProtocolHandler", url], {
      windowsHide: true,
      stdio: "ignore",
    });
    child.unref();
  }
}
if (!dev && !test && await available(url + "/api/list")) {
  console.log("已有运行中的学习服务：" + url);
  open();
  process.exit(0);
}
if (
  !dev && !test && process.env.AI_ENDPOINT === "http://127.0.0.1:11485/api/chat" &&
  !(await available("http://127.0.0.1:11485/api/tags"))
) {
  const runner = spawn("ollama", ["serve"], {
    windowsHide: true,
    stdio: "ignore",
    env: { ...process.env, OLLAMA_HOST: "127.0.0.1:11485" },
  });
  runner.on("error", (e) => console.warn("本地模型未启动：", e.message));
  process.on("exit", () => {
    if (runner.pid && runner.exitCode === null) runner.kill();
  });
  runner.unref();
  for (
    let i = 0;
    i < 15 && !(await available("http://127.0.0.1:11485/api/tags"));
    i++
  )
    await sleep(500);
}
const { ready } = await import("./server.js");
await ready;
open();
