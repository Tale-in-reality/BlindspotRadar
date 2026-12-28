import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { rebuild } from '../src/intake.js';
import { searchCourse } from '../src/retrieval.js';
import { syllabus } from '../src/reader.js';
import { ask } from '../src/model.js';
import { initProvider, configure, searchWeb } from '../src/provider.js';

const sample=['第1章 词法分析','Email: privateDemo+abc@example.invalid','username: privateDemo','Pwd: privateDemo!42','密码：','','privateDemo! 42','访问口令：privateDemo','Authorization: Bearer privateDemo','Cookie: x=privateDemo; y=privateDemo','词法分析的输出是单词序列。','token: 表示单词的类别。','密码学研究加密算法。'];
const plain = () => ({id:'a',name:'讲义.txt',results:sample.map((text,i)=>({text,loc:'页'+i}))});
test('普通讲义显式登录字段不进入教材、检索、导读；原件和教学术语不变',()=>{
 const f=plain(), c={files:[f],groups:[{}],scope:'',history:[],lessons:{}};
 rebuild(c);
 const text=JSON.stringify([c.pages,c.groups,syllabus(c,()=>false)]);
 assert.doesNotMatch(text,/privateDemo/);assert.match(text,/密码学研究/);assert.match(text,/token: 表示/);
 assert.deepEqual(f.results,plain().results);
 assert.equal(searchCourse(c,'privateDemo',()=>false).hits.length,0);
 assert(searchCourse(c,'词法分析',()=>false).hits.some(x=>x.quote.includes('单词序列')));
 const page=c.pages.find(p=>p.text.includes('单词序列'));
 const original=f.results.findIndex(row=>row.text.includes('单词序列'));
 assert.equal(page.partIndex,original);
 assert.equal(page.loc,f.results[original].loc);
});

test('模型入口拒绝残留的显式登录字段，包括 JSON 转义的摘录，不发请求',async t=>{
 initProvider(mkdtempSync(join(tmpdir(),'privacy-')),'');
 configure({provider:'deepseek',model:'deepseek-flash',key:'sk-'+'x'.repeat(24)});
 const mock=t.mock.method(globalThis,'fetch',async()=>Response.json({choices:[{message:{content:'{}'}}]}));
 for(const value of [sample.join('\n'), JSON.stringify({材料:[[1,'正文\nPwd：privateDemo']]}),'密码：privateDemo','privateDemo@example.invalid',
   JSON.stringify({摘录:JSON.stringify({username:'privateDemo'})}),
   JSON.stringify({摘录:JSON.stringify(['正文\nPwd: privateDemo'])})])
   await assert.rejects(ask('测试',value,{}),/敏感信息/);
 await assert.rejects(searchWeb('问题：pwd=privateDemo'),/敏感信息/);
 await assert.rejects(ask('测试',JSON.stringify({password:'privateDemo'}),{}),/敏感信息/);
 assert.equal(mock.mock.callCount(),0);
 await ask('测试','token: 表示单词的类别。',{});assert.equal(mock.mock.callCount(),1);
});
