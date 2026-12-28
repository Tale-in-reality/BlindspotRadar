import test from "node:test";
import assert from "node:assert/strict";
import {current, materialFor, readerPracticeKind, saveDraft, startQuestion, submit} from "../src/training.js";
import {rebuild} from "../src/intake.js";

const a="文法和语言的分类：1型文法和2型文法的区别。", b="识别活前缀的 DFA 和 LR 项目集之间的关系。";
function fixture(first,second){
 const results=[first,second].map((text,i)=>({text,loc:"段"+(i+1)}));
 const c={files:[{id:"f",name:"讲义.txt",results,warnings:[]}],scope:"",groups:[{}],history:[],lessons:{}};
 rebuild(c);
 return c;
}
test("教材方法升级切开同一旧段时，未选部分不能重新进入范围",()=>{
 const c=fixture(a,b);
 assert.equal(c.pages.length,2);
 c.pages=[{...c.pages[0],end:"段2",text:a+"\n"+b,on:false}];
 rebuild(c);
 assert.deepEqual(c.pages.map(p=>p.on),[false,false]);
 rebuild(c);
 assert.deepEqual(c.pages.map(p=>p.on),[false,false]);
 rebuild(c,true);
 assert.deepEqual(c.pages.map(p=>p.on),[true,true]);
});
test("新版合并相邻段时不能把排除的尾段并回已选讲义",()=>{
 const c=fixture(a,b);
 c.pages[1].on=false;
 c.files[0].results[1].text=c.pages[1].text="这里补充课程说明和阅读建议。";
 rebuild(c);
 assert.ok(c.pages.some(p=>p.on&&p.text===a));
 assert.ok(!c.pages.some(p=>p.on&&p.text.includes("阅读建议")));
});

for (const [text, count] of [
  ['编译程序把源程序翻译为语义等价的目标程序。',23],
  ['文法的最左推导和最右推导：按产生式替换非终结符。',19],
]) test(`升级旧课的 11 道变式到 ${count} 道，原题、草稿和排除范围不变`,()=>{
  const c=fixture(text,b);
  c.pages[1].on=false;
  c.active=0;
  const l=c.lessons[0]={...materialFor(c.pages[0],c),index:4,stage:'lesson'};
  l.questions=l.questions.slice(0,11);
  startQuestion(c,l);
  saveDraft(l,{draft:['迁移草稿','',''],confidence:3});
  const before=structuredClone(l.session);
  const original=structuredClone(current(l));
  rebuild(c,false,{refreshQuestions:true});
  const restored=c.lessons[c.active];
  assert.equal(restored.questions.length,count);
  assert.deepEqual(current(restored),original);
  assert.deepEqual(restored.session,before);
  assert.equal(c.pages[1].on,false);
  assert.equal(readerPracticeKind(c,c.pages[c.active],()=>false),'resume');
  submit(c,restored,{key:before.key,answers:original.answers,confidence:3});
  assert.equal(c.history.length,1);
  assert.deepEqual(restored.result.errors,[]);
});
