import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { createServer } from "node:net";

export async function startBrowserCourse() {
  const socket = createServer().listen(0, "127.0.0.1");
  await once(socket, "listening");
  const port = socket.address().port;
  await new Promise((done) => socket.close(done));
  const dir = fs.mkdtempSync(join(tmpdir(), "blindspot-e2-"));
  let server, browser;
  async function stop() {
    if (server && server.exitCode === null) {
      const done = once(server, "exit");
      server.kill();
      await done;
    }
  }
  async function restart() {
    await stop();
    server = spawn(process.execPath, ["src/server.js"], {
      windowsHide: true,
      stdio: ["ignore", "pipe", "inherit"],
      env: {
        ...process.env,
        PORT: String(port),
        STUDY_DATA: dir,
        AI_ENDPOINT: "",
        AI_MODEL: "",
      },
    });
    await Promise.race([
      once(server.stdout, "data"),
      once(server, "exit").then(() => {
        throw Error("测试服务器启动失败");
      }),
    ]);
  }
  async function close() {
    try {
      await browser?.close();
    } finally {
      await stop();
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    }
  }
  try {
    await restart();
    browser = await chromium.launch({ channel: "msedge" });
    const context = await browser.newContext({
      viewport: { width: 1320, height: 940 },
    });
    const p = await context.newPage();
    p.setDefaultTimeout(12000);
    return { p, base: "http://127.0.0.1:" + port, restart, close };
  } catch (e) {
    await close();
    throw e;
  }
}
