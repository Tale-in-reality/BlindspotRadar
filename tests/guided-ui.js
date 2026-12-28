import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
fs.mkdirSync('work',{recursive:true});
const cwd=fs.mkdtempSync(path.resolve('work/reader-'));
fs.mkdirSync(path.join(cwd,'public'));
for(const name of fs.readdirSync('public'))fs.copyFileSync('public/'+name,path.join(cwd,'public',name));
const socket=createServer().listen(0,'127.0.0.1'); await once(socket,'listening');
const port=String(socket.address().port), base='http://127.0.0.1:'+port;
await new Promise(resolve=>socket.close(resolve));
let server,browser;
async function start(){
 server=spawn(process.execPath,[path.resolve('src/server.js')],{cwd,windowsHide:true,env:{SystemRoot:process.env.SystemRoot,PATH:process.env.PATH,PORT:port,STUDY_TEST:"1",STUDY_DATA:cwd},stdio:['ignore','pipe','inherit']});
 await once(server.stdout,'data');
}
async function stop(){if(server?.exitCode===null){const done=once(server,'exit');server.kill();await done;}}
try {
 await start();browser=await chromium.launch({channel:'msedge'});
 const context=await browser.newContext();
 const p=await context.newPage();p.setDefaultTimeout(5000);
 await p.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
 const errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());
 const file=(name,text)=>({name,mimeType:'text/plain',buffer:Buffer.from(text)});
 const click=a=>p.locator(`[data-act="${a}"]`).first().click();
 const see=s=>p.getByText(s,{exact:false}).first().waitFor();
 await p.goto(base);await p.waitForSelector('#upload');

 await p.fill('#upload [name=name]','翻译验证');
 await p.setInputFiles('#files',file('语言讲义.txt','编译器将源语言翻译为等价的目标语言。'));
 await p.click('#upload button');await p.click('#confirm button:not([type=button])');
 await click('reader');await p.locator('#readerExercises [data-act=startTask]').first().click();
 await click('guided:start');
 const box=p.locator('#guidedPanel');
 await see('第 1/3 步');
 const prompt=await box.locator('h3').innerText();
 await p.fill('#guidedForm input','错');await p.click('#guidedForm button');
 await see('这一步还不对');await click("guided:show");await see('第 2/3 步');
 await stop();await start();await p.reload();await see('第 2/3 步');
 assert.equal(await box.locator('h3').innerText(),prompt);
 const [,x,k,b]=prompt.match(/取 x=(-?\d+).*目标：x×(\d+)([+-]\d+)/);
 await p.fill('#guidedForm input',String(Number(x)*Number(k)+Number(b)));await p.click('#guidedForm button');
 await see('第 3/3 步');
 await click("guided:show");await see("累计试错 1 次");
 await box.locator('[data-act=practice]').click();await p.waitForSelector('#answer');
 assert.notEqual(await p.locator('#main article h3').first().innerText(),prompt);
 assert.equal(await box.count(),0);
 assert.deepEqual(errors,[]);console.log('PASS 带做错步、单步提示、重启、手算下一步和独立换题');
}finally{await browser?.close();await stop();}
