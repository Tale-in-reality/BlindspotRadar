// Run from the repository root with 4322 free. Only the disposable copy
// sees the simulated settings, credentials and courses used by this test.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const windows = process.platform === 'win32';
const base = 'http://127.0.0.1:4322';
fs.mkdirSync('work', {recursive:true});
const cwd = fs.mkdtempSync(path.resolve('work/dev-ui-'));
const local = name => path.join(cwd, name);
const env = { PATH:process.env.PATH, PORT:'4321', STUDY_DATA:'data', AI_ENDPOINT:'http://127.0.0.1:1/api/chat', AI_MODEL:'fixture', DEEPSEEK_API_KEY:'fixture', npm_config_offline:'true' };
for (const name of ['SystemRoot','ComSpec','PATHEXT','TEMP','TMP','USERPROFILE','HOME','APPDATA','LOCALAPPDATA'])
  if (process.env[name]) env[name] = process.env[name];
let child, browser, page;
const errors = [];
async function start(batch = false, conflict = false) {
  const command = batch ? 'start-dev.cmd' : 'npm run dev';
  child = spawn(windows ? 'cmd.exe' : 'npm', windows ? ['/d','/c',command] : ['run','dev'], {
    cwd, env, windowsHide:true, stdio:['ignore','pipe','pipe'],
  });
  let log = '';
  const done = once(child, 'exit');
  child.stderr.on('data', b => log += b);
  const started = new Promise(resolve => child.stdout.on('data', b => {
    log += b;
    if (log.includes('独立数据 ' + base)) resolve(true);
  }));
  let timer;
  try {
    const up = await Promise.race([started, done.then(() => false), new Promise((_, reject) => {
      timer = setTimeout(() => reject(Error(`启动超时：${log}`)), 20000);
    })]);
    assert.equal(up, !conflict, log);
    if (conflict) {
      assert.notEqual(child.exitCode, 0);
      assert.match(log, /4322 已被占用/);
    }
  } finally { clearTimeout(timer); }
}
async function stop() {
  if (child?.exitCode !== null || child.signalCode !== null) return;
  const done = once(child, 'exit');
  fs.writeFileSync(local('stop'), '');
  await done;
  fs.unlinkSync(local('stop'));
}
async function freshPage() {
  const context = await browser.newContext();
  await context.route('**/*', r => r.request().url().startsWith(base + '/') ? r.continue() : r.abort());
  page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(7000);
  await page.goto(base);
  await page.waitForSelector('#devBadge');
  assert.match(await page.title(), /开发版/);
}
async function widths(step) {
  for (const width of [320,375,390,1280]) {
    await page.setViewportSize({width,height:844});
    const actual = await page.evaluate(() => document.documentElement.scrollWidth);
    assert(actual <= width, `${step} ${width}px → ${actual}px`);
  }
}
const click = act => page.locator(`[data-act="${act}"]`).first().click();
const confirm = '#confirm button:not([type])';
async function upload(name, text) {
  await click('new');
  await page.setInputFiles('#files', {name:name+'.txt', mimeType:'text/plain', buffer:Buffer.from(text)});
  assert.equal(await page.inputValue('#upload [name=name]'), name);
  await page.click('#upload button');
  await page.waitForSelector('#confirm');
}
let requests = 0;
const occupied = createServer((_, reply) => { requests++; reply.end('other'); });
try {
  for (const folder of ['src','public','examples']) fs.mkdirSync(local(folder));
  for (const folder of ['src','public']) {
    for (const entry of fs.readdirSync(folder, {withFileTypes:true})) {
      if (!entry.isFile()) continue;
      const file = path.join(folder,entry.name);
      fs.copyFileSync(file, local(file));
    }
  }
  for (const file of ['package.json','start-dev.cmd','examples/计算机组成原理.txt'])
    fs.copyFileSync(file, local(file));
  // Module lookup continues up to the root. Avoid npm ci in the batch file.
  fs.mkdirSync(local('node_modules'));
  fs.writeFileSync(local('.env'), 'STUDY_TEST=1\n');
  fs.writeFileSync(local('deepseekapi.txt'), 'fixture');
  // Keep the real launcher and its listening checks. Capture the Windows
  // shell handoff instead of opening the user's default browser in a test.
  fs.writeFileSync(local('harness.cjs'), `
    const fs = require('node:fs');
    if (process.argv.includes('--dev')) {
      setInterval(() => { if (fs.existsSync('stop')) process.exit(0); }, 75).unref();
      const cp = require('node:child_process'), original = cp.spawn;
      cp.spawn = (exe, args, options) => {
        if (exe !== 'rundll32.exe') return original(exe, args, options);
        fs.writeFileSync('open.json', JSON.stringify(args));
        return {unref(){}};
      };
      require('node:module').syncBuiltinESMExports();
    }
  `);
  env.NODE_OPTIONS = '--require=./harness.cjs';
  occupied.listen(4322, '127.0.0.1');
  await once(occupied, 'listening');
  await start(false,true);
  assert.equal(requests,0);
  await new Promise(resolve => occupied.close(resolve));
  await start();
  const list = await (await fetch(base+'/api/list')).json();
  assert.equal(list.development, true);
  assert.equal(list.ai, false);
  assert.equal(list.provider.hasKey, false);
  assert.deepEqual(list.courses, []);
  browser = await chromium.launch(windows ? {channel:'msedge'} : {});
  await freshPage();
  await page.waitForSelector('#upload');
  await widths('建课');
  await page.click('#providerLabel');
  assert.equal(await page.locator('#provider option[value=environment]').textContent(), '开发版默认（不启用模型）');
  await page.click('#dismissProvider');
  await page.click('#lib');
  await page.waitForSelector('#devBadge');
  await page.getByText('学习通与雨课堂怎么导入？').click();
  await page.getByText(/开发版（4322）请手动导入采集包/).waitFor();
  assert.match(await page.title(), /开发版.*资料中心/);
  await page.click('#home');
  await click('demo');
  await page.waitForSelector('#selectionTotal');
  await click('none');
  assert(await page.isDisabled(confirm));
  await click('all');
  assert(await page.isEnabled(confirm));
  await click('none');
  await page.locator('#confirm .part').filter({hasText:/第\s*3\s*章/}).locator('[name=ids]').check();
  assert.equal(await page.locator('#selectionTotal').innerText(), '已选 1 段');
  await widths('范围');
  await page.click(confirm);
  await page.waitForSelector('.course-intro');
  await widths('首课');
  await click('plan');
  await page.fill('#schedule [name=budget]', '0');
  await page.click('#schedule button:not([type=button])');
  await page.locator('.course-intro').filter({hasText:'可用时间为零'}).waitFor();
  await widths('计划');
  for (const [name,value] of Object.entries({budget:'300',start:'00:00',end:'23:59',mockMinutes:'0'}))
    await page.fill(`#schedule [name=${name}]`,value);
  await page.click('#schedule button:not([type=button])');
  await page.click('.course-intro [data-act=startTask]');
  await page.getByRole('button',{name:'独立做一道新题 →'}).click();
  await page.waitForSelector('#answer');
  await widths('练习');
  const saved = page.waitForResponse(r => r.url()===base+'/api/action' && r.request().postDataJSON().action==='draft');
  await page.locator('[name=answers]').first().fill('12');
  await page.locator('[name=answers]').first().blur();
  assert.equal((await saved).status(),200);
  await page.context().close();
  await stop();
  await start(windows);
  await freshPage();
  if (windows) assert.deepEqual(JSON.parse(fs.readFileSync(local('open.json'))), ['url.dll,FileProtocolHandler',base]);
  assert.equal(await page.locator('[name=answers]').first().inputValue(), '12');
  for (const field of (await page.locator('[name=answers]').all()).slice(1)) await field.fill('8');
  await page.getByRole('button',{name:'提交答案 →'}).click();
  await page.click('.result-route button');
  await page.waitForSelector('#schedule');
  await upload('需核对','第2章 □□ 未校对串联电路电流');
  assert(await page.isDisabled(confirm));
  assert.match(await page.locator('#main').innerText(), /暂无可选资料/);
  await upload('阅读材料','第1章 园林观赏\n借景是利用园林外部景观丰富园内视野的造景手法。');
  await page.click(confirm);
  await click('startTask');
  await page.getByText(/本段仅有原文回忆|本段暂无可验证/).first().waitFor();
  assert.deepEqual(errors, []);
  assert(fs.existsSync(local('work/dev/study.sqlite')));
  assert(!fs.existsSync(local('data')));
  console.log('开发版：冲突拒绝、模型隔离、课堂与资料中心、示例和文件、范围、计划、跨会话重启续答、结果返回、待校对和阅读、四种宽度通过');
} finally {
  if (occupied.listening) occupied.close();
  await browser?.close();
  await stop();
  fs.rmSync(cwd, {recursive:true, force:true, maxRetries:3});
}
