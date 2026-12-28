// Run directly: node tests/sprint-ui.js. Static markup only; no server or course store.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { sprint } from '../src/sprint.js';

const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await chromium.launch({ executablePath: existsSync(chromium.executablePath()) ? chromium.executablePath() : edge,
  args:['--disable-background-networking'] });
try {
  const page = await browser.newPage({ offline: true, viewport:{width:1280,height:860} });
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', r => r.abort());
  await page.setContent('<header>无关工具</header><div id="nav">无关导航</div><main id="main"></main>');
  const asset = name => fileURLToPath(new URL('../public/' + name, import.meta.url));
  await page.addScriptTag({ path:asset('sprint.js') });
  const texts = ['欧姆定律', '求 FIRST 集和 FOLLOW 集', 'NFA 转 DFA', 'LL(1) 预测分析表', '出栈与入栈',
    ...Array.from({length:18}, (_,i) => `合成术语${i}是指仅用于排版的概念和同类描述。`)];
  const data = sprint({groups:[{}],files:[{id:'a',role:'课件',results:texts.map(text=>({text}))}],
    pages:texts.map((text,id)=>({file:'a',on:true,text,id,partIndex:id,loc:id})),history:[]});
  await page.evaluate(sprint => {
    window.c = {sprint};
    document.querySelector('#main').innerHTML = sprintHome();
    window.print = () => { window.printed = true; };
  }, data);
  for (const file of ['style.css','study.css','sprint.css']) await page.addStyleTag({ path:asset(file) });
  const click = action => page.click(`[data-sprint="${action}"]`);
  await page.click('[data-sprint-minutes="30"]');
  assert.match(await page.innerText('#sprint'), /冲刺卡/);
  assert.ok(await page.locator('#sprint article').count() <= 3);
  await page.fill('#sprintCustom', '90');
  await page.fill('#sprintBudget', '75');
  await page.fill('#sprintBusy', '10');
  await click('apply');
  assert.match(await page.innerText('#sprint'), /可用 65 分钟/);
  await page.fill('#sprintBudget', '0');
  await click('apply');
  assert.match(await page.innerText('#sprint'), /没有可用时间/);
  await page.fill('#sprintBudget', '900');
  await page.click('[data-sprint-minutes="4320"]');
  await page.locator('#sprint summary').first().click();
  assert.equal(await page.locator('#sprint details[open]').count(),1);
  const download = async action => {
    const [d] = await Promise.all([page.waitForEvent('download'), click(action)]);
    const parts = [];
    for await (const part of await d.createReadStream()) parts.push(part);
    return Buffer.concat(parts).toString('utf8');
  };
  assert.match(await download('markdown'), /U = IR/);
  const phone = await download('phone');
  await click('print');
  assert.equal(await page.evaluate(() => window.printed), true);
  await page.emulateMedia({media:'print'});
  assert.equal(await page.isVisible('header'),false);
  assert.equal(await page.isVisible('#sprintBudget'),false);
  const pdf = await page.pdf({format:'A4'});
  const count = pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length;
  assert.ok(count > 1);
  await page.emulateMedia({media:'screen'});
  for (const mode of ['app','phone']) {
    if (mode === 'phone') await page.setContent(phone);
    for (const width of [320,390]) {
      await page.setViewportSize({width,height:800});
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, mode + width);
      assert.match(await page.innerText('body'), /U = IR/);
    }
  }
  assert.deepEqual(errors, []);
  console.log(`离线冲刺：切档、自定义、零预算、折叠自测、两种下载、打印、A4 ${count} 页、320/390 宽度通过`);
} finally {
  await browser.close();
}
