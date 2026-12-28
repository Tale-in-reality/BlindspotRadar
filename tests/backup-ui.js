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
 async function create(name) {
   await p.fill('#upload [name=name]',name);
   await p.setInputFiles('#files',Array.from({length:12},(_,i)=>file('第'+(i+1)+'章讲义.txt','第'+(i+1)+'章 电路原理：欧姆定律 U=IR，根据电阻与端电压求电流。')));
   await p.click('#upload button');await p.click('#confirm button:not([type=button])');
   await click('reader');await p.waitForSelector('#readerIndex');
   assert.equal(await p.locator('#readerIndex option').count(),12);
   return new URL(p.url()).searchParams.get('course');
 }

 const a=await create('本地备份测试');
 await p.setViewportSize({width:375,height:740});
 await click('backups');
 await see('还没有本机备份');
 await click('backupCreate');await see('备份已完成');
 assert.equal(await p.locator('#snapshots [data-act=backupRestore]').count(),1);
 assert.ok(await p.locator('#snapshots').evaluate(el=>el.scrollWidth<=el.clientWidth));
 await p.locator('#snapshots form button').click();await p.waitForSelector('#snapshots',{state:'detached'});await stop();await start();await p.reload();
 await click('backups');await click('backupRestore');
 await see('恢复完成');
 await click('backupOpen');await see('从第一节开始系统复习');
 const b=new URL(p.url()).searchParams.get('course');
 assert.ok(b&&b!==a);
 assert.equal(await p.locator('#switch option').count(),3);
 await click('reader');assert.equal(await p.locator('#readerIndex option').count(),12);
 await p.selectOption('#switch',a);await see('从第一节开始系统复习');
 const bad=await p.evaluate(async()=> (await fetch('/api/backups',{method:'POST',body:'{"op":"create"}'})).status);
 assert.equal(bad,400);
 await click('backups');

 await context.setOffline(true);await click('backupCreate');await see('请检查本机服务');
 await context.setOffline(false);
 await click('backupCreate');await see('备份已完成');
 assert.equal(await p.locator('#snapshots [data-act=backupRestore]').count(),2);
 assert.deepEqual(errors,[]);
 console.log('PASS 本地备份、离线重试、重启追加副本、原课保留、375px 与请求来源检查');
}finally{await browser?.close();await stop();}
